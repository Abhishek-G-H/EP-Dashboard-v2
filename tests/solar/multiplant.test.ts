// Multi-plant isolation, idempotency and combine rules. Throwaway database; the Devangonthi pair is re-used as a second "plant" under another config.
import { describe, test, expect, beforeAll, afterAll } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { loadLocalEnv } from '../../src/solar/db.ts';
import { ingestBatch, sha256 } from '../../src/solar/ingest.ts';
import { combine, qualityCategory } from '../../src/solar/api.ts';
import { parseEsenz } from '../../src/solar/adapters/esenz.ts';
import { readEsenzHar } from '../../src/solar/har.ts';
import { classifyInverter } from '../../src/solar/status.ts';
import { esenzDir, haveFixtures, CAPTURED } from './fixtures.ts';

loadLocalEnv(path.resolve(import.meta.dir, '../..'));
const DB = 'solardashboard_test_mp';
const conn = (database: string) => new pg.Pool({ host: process.env.SQL_HOST || '127.0.0.1', port: Number(process.env.SQL_PORT || 5432), user: process.env.SQL_ADMIN_USER || process.env.SQL_USER, password: process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD, database });
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(esenzDir, f), 'utf8'));
const plantA = { code: 'DEVANGONTHI', name: 'Devangonthi', systemPrefix: 'DEV' };
const plantB = { code: 'CLONE', name: 'Clone plant', systemPrefix: 'CLN' };
// A distinct vendor site id per plant: the database refuses one vendor site under two plant codes (covered below).
const mk = (plant: typeof plantA, siteRef?: string) => { const b = parseEsenz(read('megawatt-dashboard-live.json'), read('megawatt-graph-live.json'), plant, 'fixture', CAPTURED, 'test'); if (siteRef) b.sites.forEach((x) => { x.vendorSiteRef = siteRef; }); return b; };
const hars = ['mangalore', 'hassan'].map((d) => path.join(esenzDir, d, 'network.har')).filter((f) => fs.existsSync(f));

describe('combine(): same period, non-suspect, fresh only', () => {
  test('excludes suspect, stale, missing and other-period values; never double counts', () => {
    const r = combine([
      { code: 'A', kwh: 100, key: '2026-12-08', quality: 'good' }, { code: 'B', kwh: 50, key: '2026-12-08', quality: 'good' },
      { code: 'C', kwh: 999, key: '2026-12-08', quality: 'suspect' }, { code: 'D', kwh: 0, key: '2026-12-08', quality: 'stale' },
      { code: 'E', kwh: 70, key: '2026-12-07', quality: 'good' }, { code: 'F', kwh: null, key: null, quality: 'missing', note: 'none' },
    ] as any);
    expect(r.kwh).toBe(150); expect(r.included.map((i) => i.code)).toEqual(['A', 'B']);
    expect(r.excluded.map((e) => e.code).sort()).toEqual(['C', 'D', 'E', 'F']);
  });
  test('qualityCategory groups rules for operators', () => {
    expect(qualityCategory('system_stale_at_capture')).toBe('stale_telemetry'); expect(qualityCategory('system_non_communicating')).toBe('communication');
    expect(qualityCategory('negative_energy_counter')).toBe('energy_reconciliation');
  });
  test('stale inverters classify as stale, not zero output', () => {
    expect(classifyInverter({ powerQuality: 'stale', powerKw: null, statusText: '', events: [] } as any)).toBe('stale');
  });
});

describe.skipIf(!haveFixtures)('plant isolation (throwaway database)', () => {
  let pool: pg.Pool;
  beforeAll(async () => {
    const a = conn('postgres'); await a.query(`DROP DATABASE IF EXISTS ${DB}`); await a.query(`CREATE DATABASE ${DB}`); await a.end();
    pool = conn(DB);
    for (const f of fs.readdirSync(path.resolve(import.meta.dir, '../../migrations/solar')).sort()) await pool.query(fs.readFileSync(path.resolve(import.meta.dir, '../../migrations/solar', f), 'utf8'));
  });
  afterAll(async () => { await pool?.end(); const a = conn('postgres'); await a.query(`DROP DATABASE IF EXISTS ${DB}`); await a.end(); });
  const n = async (t: string) => (await pool.query(`SELECT count(*)::int n FROM solar.${t}`)).rows[0].n;

  test('the same vendor payload under two plant configs yields disjoint plants; re-ingest adds nothing', async () => {
    await ingestBatch(pool, mk(plantA), sha256(Buffer.from('a')));
    const one = { sites: await n('sites'), systems: await n('systems'), devices: await n('devices') };
    await ingestBatch(pool, mk(plantB, 'clone-1'), sha256(Buffer.from('b')));
    expect(await n('sites')).toBe(one.sites * 2); expect(await n('systems')).toBe(one.systems * 2); expect(await n('devices')).toBe(one.devices * 2);
    expect((await pool.query(`SELECT count(*)::int n FROM solar.systems y JOIN solar.sites s ON s.id=y.site_id WHERE s.code='CLONE' AND y.code NOT LIKE 'CLN-%'`)).rows[0].n).toBe(0);
    expect((await pool.query(`SELECT count(*)::int n FROM solar.systems y JOIN solar.sites s ON s.id=y.site_id WHERE s.code='DEVANGONTHI' AND y.code NOT LIKE 'DEV-%'`)).rows[0].n).toBe(0);
    const before = { inv: await n('inverter_telemetry'), str: await n('string_telemetry'), dev: await n('devices') };
    await ingestBatch(pool, mk(plantA), sha256(Buffer.from('a')), { force: true }); await ingestBatch(pool, mk(plantB, 'clone-1'), sha256(Buffer.from('b')), { force: true });
    expect({ inv: await n('inverter_telemetry'), str: await n('string_telemetry'), dev: await n('devices') }).toEqual(before);
  });
  test('one vendor site cannot be registered under a second plant code', async () => {
    await expect(ingestBatch(pool, mk({ ...plantB, code: 'DUP', systemPrefix: 'DUP' }), sha256(Buffer.from('d')))).rejects.toThrow();
  });
  test('a system code claimed by another plant is refused, not silently moved', async () => {
    const stolen = mk({ ...plantB, code: 'THIRD', systemPrefix: 'CLN' }, 'third-1');
    await expect(ingestBatch(pool, stolen, sha256(Buffer.from('c')))).rejects.toThrow();
    expect((await pool.query(`SELECT count(*)::int n FROM solar.systems y JOIN solar.sites s ON s.id=y.site_id WHERE y.code LIKE 'CLN-%' AND s.code<>'CLONE'`)).rows[0].n).toBe(0);
  });
  test.skipIf(hars.length === 0)('real HAR plants import with unique string identities and no headers retained', async () => {
    for (const [i, f] of hars.entries()) {
      const cap = readEsenzHar(f); expect(JSON.stringify(cap)).not.toMatch(/cookie|authorization|set-cookie/i);
      const code = f.includes('hassan') ? 'HAS' : 'MNG';
      await ingestBatch(pool, parseEsenz(cap.dashboard, cap.graph, { code: code === 'HAS' ? 'HASSAN' : 'MANGALORE', name: code, systemPrefix: code }, 'har', cap.capturedAt, cap.basis), cap.digest);
      expect(i).toBeGreaterThanOrEqual(0);
    }
    expect((await pool.query(`SELECT count(*)::int n FROM (SELECT system_id, vendor_device_ref FROM solar.devices WHERE device_type='string' GROUP BY 1,2 HAVING count(*)>1) x`)).rows[0].n).toBe(0);
    expect((await pool.query(`SELECT count(*)::int n FROM solar.inverter_telemetry t JOIN solar.devices d ON d.id=t.device_id JOIN solar.systems y ON y.id=d.system_id WHERE y.code LIKE 'HAS-%' AND t.quality='comm_error' AND t.value IS NOT NULL`)).rows[0].n).toBe(0);
  });
});
