// Integration tests against a THROWAWAY database (solardashboard_test), never the live one.
import { describe, test, expect, beforeAll, afterAll } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import express from 'express';
import { loadLocalEnv } from '../../src/solar/db.ts';
import { ingestBatch, sha256 } from '../../src/solar/ingest.ts';
import { solarRouter } from '../../src/solar/api.ts';
import { haveFixtures, studerBatches, esenzBatch, esenzRaw } from './fixtures.ts';

loadLocalEnv(path.resolve(import.meta.dir, '../..'));
const TEST_DB = 'solardashboard_test';
const conn = (database: string) => new pg.Pool({ host: process.env.SQL_HOST || '127.0.0.1', port: Number(process.env.SQL_PORT || 5432), user: process.env.SQL_ADMIN_USER || process.env.SQL_USER, password: process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD, database, max: 4 });

const TABLES = ['organizations', 'sites', 'systems', 'devices', 'collection_runs', 'daily_energy', 'period_summaries', 'plant_telemetry', 'system_telemetry', 'inverter_telemetry', 'string_telemetry', 'weather_telemetry', 'data_quality_records', 'fault_events'];
let pool: pg.Pool; let server: import('node:http').Server; let base = '';
const counts = async () => Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, (await pool.query(`SELECT count(*)::int n FROM solar.${t}`)).rows[0].n])));
const importAll = async (opts: { force?: boolean; salt?: string } = {}) => {
  for (const s of studerBatches()) await ingestBatch(pool, s.batch, sha256(s.raw, opts.salt ?? ''), opts);
  await ingestBatch(pool, esenzBatch(), sha256(...esenzRaw(), opts.salt ?? ''), opts);
};

describe.skipIf(!haveFixtures)('solar schema, ingestion and API (throwaway database)', () => {
  beforeAll(async () => {
    const admin = conn('postgres');
    await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB}`); await admin.query(`CREATE DATABASE ${TEST_DB}`); await admin.end();
    pool = conn(TEST_DB);
    for (const f of fs.readdirSync(path.resolve(import.meta.dir, '../../migrations/solar')).sort()) await pool.query(fs.readFileSync(path.resolve(import.meta.dir, '../../migrations/solar', f), 'utf8'));
    await importAll();
    const app = express(); app.use('/api/solar', solarRouter(pool));
    await new Promise<void>((r) => { server = app.listen(0, '127.0.0.1', () => r()); });
    base = `http://127.0.0.1:${(server.address() as any).port}/api/solar`;
  });
  afterAll(async () => { server?.close(); await pool?.end(); const admin = conn('postgres'); await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB}`); await admin.end(); });

  test('expected record counts: 11 sites, 16 systems, 255 devices, 228 daily rows', async () => {
    const c = await counts();
    expect(c).toMatchObject({ organizations: 1, sites: 11, systems: 16, devices: 255, collection_runs: 11, daily_energy: 228, period_summaries: 40, plant_telemetry: 11, fault_events: 6, inverter_telemetry: 1608, string_telemetry: 466 });
  });
  test('re-importing the same files adds nothing and only bumps the import counter', async () => {
    const before = await counts(); await importAll(); expect(await counts()).toEqual(before);
    expect((await pool.query('SELECT min(import_count)::int m FROM solar.collection_runs')).rows[0].m).toBe(2);
  });
  test('forced reprocess and a re-fetch with different bytes (new run) are row-idempotent', async () => {
    const before = await counts(); await importAll({ force: true }); expect(await counts()).toEqual(before);
    await importAll({ salt: 'refetch' });
    // Quality findings are run-scoped (one assessment per collection run), so they grow with runs; every measurement/registry table must not.
    const after = await counts(); const { collection_runs: r1, data_quality_records: q1, ...rest1 } = before as any; const { collection_runs: r2, data_quality_records: q2, ...rest2 } = after as any;
    expect(rest2).toEqual(rest1); expect(r2).toBe(r1 + 11); expect(q2).toBe(q1 * 2);
  });
  test('measurement and quality invariants hold in the database', async () => {
    for (const t of ['plant_telemetry', 'system_telemetry', 'inverter_telemetry', 'string_telemetry', 'weather_telemetry', 'daily_energy'])
      expect((await pool.query(`SELECT count(*)::int n FROM solar.${t} WHERE quality IN ('missing','comm_error') AND value IS NOT NULL`)).rows[0].n).toBe(0);
    expect((await pool.query(`SELECT count(*)::int n FROM solar.sites WHERE installed_capacity_wp = 0`)).rows[0].n).toBe(0);
    expect((await pool.query(`SELECT count(*)::int n FROM solar.sites WHERE vendor='studer' AND installed_capacity_wp IS NOT NULL`)).rows[0].n).toBe(0);
    expect((await pool.query(`SELECT value::float8 v FROM solar.daily_energy d JOIN solar.systems y ON y.id=d.system_id WHERE y.code='SV-05-SYS' AND metric='external_energy' AND value < 0`)).rowCount).toBeGreaterThan(0);
  });
  test('schema enforces foreign keys and natural-key uniqueness', async () => {
    await expect(pool.query(`INSERT INTO solar.systems(site_id, code, name, vendor_system_ref) VALUES (999999,'X','X','x')`)).rejects.toThrow();
    await expect(pool.query(`INSERT INTO solar.sites(org_id, code, name, vendor, kind, vendor_site_ref) VALUES (1,'SV-01','dup','studer','distributed_station','z')`)).rejects.toThrow();
  });

  const get = async (p: string) => { const r = await fetch(base + p); expect(r.status).toBe(200); return { json: await r.json() as any, text: JSON.stringify(await (await fetch(base + p)).json()) }; };
  test('API: overview is database-backed and never merges incompatible periods', async () => {
    const { json: o } = await get('/overview');
    expect(o.capacity.knownKwp).toBe(1515.2); expect(o.monitoredLocations).toBe(11); expect(o.equipment).toMatchObject({ inverters: 22, strings: 233 });
    expect(o.studer).toMatchObject({ latestDataDate: '2026-12-08', stationsReporting: 10 }); expect(o.studer.monthToDate.partialStations).toEqual([{ site: 'SV-04', days: 4 }]);
    const dg = o.plants.find((p: any) => p.code === 'DEVANGONTHI'); expect(o.generation.yesterday.period).toBe('2026-12-08'); expect(o.generation.yesterday.included.map((i: any) => i.code).sort()).toEqual(['DEVANGONTHI', 'STUDER']); expect(o.generation.yesterday.kwh).toBeCloseTo(dg.yesterday.kwh + o.studer.latestDay.kwh, 1);
    expect(dg.month.quality).toBe('suspect'); expect(o.generation.month.excluded.find((e: any) => e.code === 'DEVANGONTHI').reason).toMatch(/suspect/); expect(o.studer.yearToDate).toBeNull();
    expect(o.communication).toMatchObject({ inverters: 22, commFailure: 2, reporting: 20 });
  });
  test('API: ten Studer stations and Devangonthi with six systems', async () => {
    const { json: sites } = await get('/sites'); expect(sites).toHaveLength(11);
    expect(sites.filter((s: any) => s.vendor === 'studer').map((s: any) => s.code)).toEqual(['SV-01', 'SV-02', 'SV-03', 'SV-04', 'SV-05', 'SV-06', 'SV-07', 'SV-08', 'SV-09', 'SV-10']);
    expect(sites.find((s: any) => s.code === 'SV-04')).toMatchObject({ status: 'partial', period: { presentDays: 4, expectedDays: 8, missingDays: 4 } });
    const { json: d } = await get('/plants/devangonthi'); expect(d.systems).toHaveLength(6);
    expect(d.systems.reduce((a: number, s: any) => a + s.capacityKw, 0)).toBeCloseTo(1495.4, 1);
  });
  test('API: inverter states, strings, and quality', async () => {
    const { json: i } = await get('/inverters'); expect(i.inverters).toHaveLength(22);
    expect(i.summary).toMatchObject({ comm_failure: 2, vendor_alarm: 2, unrecognized_status: 2, producing: 16, confirmedFaults: 0 });
    for (const x of i.inverters.filter((v: any) => v.state === 'comm_failure')) { expect(x.powerKw).toBeNull(); expect(x.todayKwh).toBeNull(); }
    const { json: s } = await get('/strings'); expect(s.strings).toHaveLength(233); expect(s.groups).toHaveLength(6);
    const { json: q } = await get('/quality'); expect(q.faults.every((f: any) => f.confirmation === 'unconfirmed')).toBe(true);
  });
  test('API: no credential, cookie or vendor key can appear in any response', async () => {
    for (const p of ['/overview', '/sites', '/plants', '/plants/devangonthi', '/inverters', '/strings', '/quality', '/health']) {
      const { text } = await get(p); expect(text).not.toMatch(/cookie|ASPXAUTH|ARRAffinity|SessionId|IDENTIFIER|M_KEY|122piesdevanagunthi|password|secret|token/i);
    }
  });
});
