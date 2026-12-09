import crypto from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { syncRegistry, deviceKey, type RegistryIds } from './registry.ts';
import type { NormalizedBatch } from './types.ts';

export const sha256 = (...parts: (string | Buffer)[]) => { const h = crypto.createHash('sha256'); parts.forEach((p) => h.update(p)); return h.digest('hex'); };

type Row = unknown[];
/** Multi-row upsert. Rows repeating the same conflict key inside one statement are collapsed (last wins), because Postgres rejects them. */
async function bulk(c: PoolClient, table: string, cols: string[], keyIdx: number[], rows: Row[], conflict: string, update: string[]) {
  const dedup = new Map<string, Row>();
  for (const r of rows) dedup.set(keyIdx.map((i) => (r[i] instanceof Date ? (r[i] as Date).toISOString() : String(r[i]))).join('|'), r);
  const uniq = [...dedup.values()];
  const per = Math.floor(30000 / cols.length);
  for (let i = 0; i < uniq.length; i += per) {
    const chunk = uniq.slice(i, i + per), params: unknown[] = [];
    const values = chunk.map((r, k) => { params.push(...r); return `(${cols.map((_, j) => `$${k * cols.length + j + 1}`).join(',')})`; });
    await c.query(`INSERT INTO ${table}(${cols.join(',')}) VALUES ${values.join(',')} ON CONFLICT (${conflict}) DO UPDATE SET ${update.map((u) => `${u}=EXCLUDED.${u}`).join(',')}`, params);
  }
  return { seen: rows.length, unique: uniq.length };
}

const telemetry = (ids: Map<string, number>, getId: (r: any) => number | undefined) => (r: any): Row => [getId(r), r.metric, r.measuredAt, r.value, r.valueText ?? null, r.unit, r.quality];

export interface IngestResult { runId: number; skipped: boolean; counts: Record<string, { seen: number; unique: number }> }

/** force: reprocess an already-imported source through the same upsert path (e.g. after an adapter change). */
export async function ingestBatch(pool: Pool, b: NormalizedBatch, digest: string, opts: { force?: boolean } = {}): Promise<IngestResult> {
  const c = await pool.connect();
  let runId = 0;
  try {
    await c.query('BEGIN');
    const ex = (await c.query('SELECT id, status FROM solar.collection_runs WHERE source=$1 AND source_sha256=$2 FOR UPDATE', [b.source, digest])).rows[0];
    if (ex?.status === 'succeeded' && !opts.force) {
      await c.query('UPDATE solar.collection_runs SET import_count = import_count + 1, last_imported_at = now() WHERE id=$1', [ex.id]);
      await c.query('COMMIT');
      return { runId: ex.id, skipped: true, counts: {} };
    }
    runId = ex ? ex.id : (await c.query(
      `INSERT INTO solar.collection_runs(source, mode, source_label, source_sha256, source_captured_at, capture_time_basis) VALUES ($1,'import',$2,$3,$4,$5) RETURNING id`,
      [b.source, b.sourceLabel, digest, b.capturedAt, b.captureTimeBasis])).rows[0].id;
    const ids: RegistryIds = await syncRegistry(c, b);
    const sid = (code: string) => ids.systems.get(code), site = (code: string) => ids.sites.get(code);
    const dev = (r: any, t: 'inverter' | 'string') => ids.devices.get(deviceKey(r.systemCode, t, r.ref));
    const counts: IngestResult['counts'] = {};
    const tcols = ['metric', 'measured_at', 'value', 'value_text', 'unit', 'quality', 'run_id'];
    const tupd = ['value', 'value_text', 'unit', 'quality', 'run_id'];
    const withRun = (r: Row) => [...r, runId];

    counts.daily_energy = await bulk(c, 'solar.daily_energy', ['system_id', 'energy_date', 'metric', 'value', 'unit', 'quality', 'run_id'], [0, 1, 2],
      b.daily.map((r) => [sid(r.systemCode), r.date, r.metric, r.value, r.unit, r.quality, runId]), 'system_id, energy_date, metric', ['value', 'unit', 'quality', 'run_id']);
    counts.period_summaries = await bulk(c, 'solar.period_summaries', ['system_id', 'period_start', 'period_end', 'metric', 'value', 'unit', 'quality', 'run_id'], [0, 1, 2, 3],
      b.periods.map((r) => [sid(r.systemCode), r.start, r.end, r.metric, r.value, r.unit, r.quality, runId]), 'system_id, period_start, period_end, metric', ['value', 'unit', 'quality', 'run_id']);
    counts.plant_telemetry = await bulk(c, 'solar.plant_telemetry', ['site_id', ...tcols], [0, 1, 2], b.plant.map((r) => withRun(telemetry(ids.sites, (x) => site(x.siteCode))(r))), 'site_id, metric, measured_at', tupd);
    counts.system_telemetry = await bulk(c, 'solar.system_telemetry', ['system_id', ...tcols], [0, 1, 2], b.system.map((r) => withRun(telemetry(ids.systems, (x) => sid(x.systemCode))(r))), 'system_id, metric, measured_at', tupd);
    counts.inverter_telemetry = await bulk(c, 'solar.inverter_telemetry', ['device_id', ...tcols], [0, 1, 2], b.inverter.map((r) => withRun(telemetry(ids.devices, (x) => dev(x, 'inverter'))(r))), 'device_id, metric, measured_at', tupd);
    counts.string_telemetry = await bulk(c, 'solar.string_telemetry', ['device_id', ...tcols], [0, 1, 2], b.string.map((r) => withRun(telemetry(ids.devices, (x) => dev(x, 'string'))(r))), 'device_id, metric, measured_at', tupd);
    counts.weather_telemetry = await bulk(c, 'solar.weather_telemetry', ['site_id', 'system_id', 'metric', 'measured_at', 'value', 'unit', 'quality', 'run_id'], [0, 1, 2, 3],
      b.weather.map((r) => [site(r.siteCode), r.systemCode ? sid(r.systemCode) : null, r.metric, r.measuredAt, r.value, r.unit, r.quality, runId]), 'site_id, COALESCE(system_id, 0), metric, measured_at', ['value', 'unit', 'quality', 'run_id']);
    counts.data_quality_records = await bulk(c, 'solar.data_quality_records', ['run_id', 'site_id', 'system_id', 'device_id', 'rule_code', 'severity', 'subject_key', 'message', 'details'], [0, 4, 6],
      b.quality.map((q) => [runId, q.siteCode ? site(q.siteCode) : null, q.systemCode ? sid(q.systemCode) : null, q.deviceRef && q.systemCode ? ids.devices.get(deviceKey(q.systemCode, q.deviceRef.type, q.deviceRef.ref)) ?? null : null, q.rule, q.severity, q.subject, q.message, q.details]),
      'run_id, rule_code, subject_key', ['site_id', 'system_id', 'device_id', 'severity', 'message', 'details']);
    counts.fault_events = await bulk(c, 'solar.fault_events', ['site_id', 'system_id', 'device_id', 'event_type', 'vendor_code', 'message', 'first_observed_at', 'last_observed_at', 'run_id'], [1, 2, 3, 4, 6],
      b.faults.map((f) => [site(f.siteCode), f.systemCode ? sid(f.systemCode) : null, f.deviceRef && f.systemCode ? ids.devices.get(deviceKey(f.systemCode, 'inverter', f.deviceRef)) ?? null : null, f.type, f.code, f.message, f.observedAt, f.observedAt, runId]),
      'COALESCE(device_id, 0), COALESCE(system_id, 0), event_type, vendor_code, first_observed_at', ['message', 'last_observed_at', 'run_id']);
    counts.registry = { seen: b.sites.length + b.systems.length + b.devices.length, unique: b.sites.length + b.systems.length + b.devices.length };

    await c.query(`UPDATE solar.collection_runs SET status='succeeded', error=NULL, finished_at=now(), records_seen=$2 WHERE id=$1`, [runId, JSON.stringify(counts)]);
    await c.query('COMMIT');
    return { runId, skipped: false, counts };
  } catch (e: any) {
    await c.query('ROLLBACK').catch(() => {});
    await pool.query(
      `INSERT INTO solar.collection_runs(source, mode, source_label, source_sha256, source_captured_at, capture_time_basis, status, finished_at, error)
       VALUES ($1,'import',$2,$3,$4,$5,'failed',now(),$6) ON CONFLICT (source, source_sha256) DO UPDATE SET status='failed', finished_at=now(), error=EXCLUDED.error`,
      [b.source, b.sourceLabel, digest, b.capturedAt, b.captureTimeBasis, String(e?.message ?? e).slice(0, 500)]).catch(() => {});
    throw e;
  } finally { c.release(); }
}
