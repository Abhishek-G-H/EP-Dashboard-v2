// Database-first historical retrieval: coverage -> gaps -> bounded, user-triggered vendor sync -> idempotent upsert.
// Vendor secrets (eSenz report keys, Studer logins) stay server-side and are never logged, returned or committed.
import fs from 'node:fs';
import path from 'node:path';
import type { Pool } from 'pg';
import { parseStuderResponse } from './adapters/studer.ts';
import { ingestBatch, sha256 } from './ingest.ts';
import { addDays } from './status.ts';
import {
  ESENZ_CHUNK_DAYS, HistoryError, MAX_CHUNKS_PER_JOB, STUDER_CHUNK_DAYS, bucketsBetween, daysInBucket, diffDays, missingRanges, nextBucket,
  normalizeEsenzDaily, resolveResolution, splitChunks, todayIst, toVendorDate, validateRange, type Bucket, type DayState,
} from './historyCore.ts';
import { corroborates, localizeBoundary, sampleDays, summarizePlantPeriod, summarizeStuderPeriod, combineStuder, type DailyRow } from './periodCore.ts';

export const ESENZ_METRIC = 'solar_generation';
const STUDER_METRICS = ['solar_generation', 'consumption', 'external_energy'] as const;
const MIN_FREE_BYTES = Number(process.env.HISTORY_MIN_FREE_BYTES ?? 1024 ** 3);
const BYTES_PER_ROW = 220; // measured row + index overhead estimate for daily_energy
const lastComplete = (now = new Date()) => addDays(todayIst(now), -1);

// ---------- eSenz report keys (server-side only)
const KEYS_FILE = process.env.ESENZ_KEYS_FILE || path.join(process.cwd(), '.local', 'esenz-keys.json');
function esenzKey(ref: string): string | null {
  try { const k = JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8'))?.[ref]?.key; return typeof k === 'string' && k.length >= 10 ? k : null; } catch { return null; }
}

// ---------- sites / systems
export interface SiteRow { id: number; code: string; name: string; vendor: 'studer' | 'esenz'; kind: string }
export interface SystemRow { id: number; code: string; ref: string }
export async function getSite(pool: Pool, code: string): Promise<{ site: SiteRow; systems: SystemRow[] }> {
  const s = (await pool.query('SELECT id, code, name, vendor, kind FROM solar.sites WHERE code=$1', [code])).rows[0];
  if (!s) throw new HistoryError('UNKNOWN_SITE', `Unknown location ${JSON.stringify(code)}.`, 404);
  const systems = (await pool.query('SELECT id, code, vendor_system_ref AS ref FROM solar.systems WHERE site_id=$1 ORDER BY code', [s.id])).rows;
  return { site: s, systems };
}
export async function listSites(pool: Pool) {
  const rows = (await pool.query(`
    SELECT s.code, s.name, s.vendor, s.kind,
           (SELECT array_agg(y.vendor_system_ref ORDER BY y.code) FROM solar.systems y WHERE y.site_id=s.id) AS refs,
           (SELECT min(e.energy_date) FROM solar.daily_energy e JOIN solar.systems y ON y.id=e.system_id WHERE y.site_id=s.id AND e.metric=$1 AND e.value IS NOT NULL AND e.quality IN ('good','suspect')) AS first_stored,
           (SELECT max(e.energy_date) FROM solar.daily_energy e JOIN solar.systems y ON y.id=e.system_id WHERE y.site_id=s.id AND e.metric=$1 AND e.value IS NOT NULL AND e.quality IN ('good','suspect')) AS last_stored,
           (SELECT min(b.earliest_date) FROM solar.vendor_history_bounds b JOIN solar.systems y ON y.id=b.system_id WHERE y.site_id=s.id) AS vendor_earliest
      FROM solar.sites s ORDER BY s.kind DESC, s.code`, [ESENZ_METRIC])).rows;
  return rows.map((r) => ({
    code: r.code, name: r.name, vendor: r.vendor, kind: r.kind,
    firstStored: r.first_stored ? dstr(r.first_stored) : null,
    lastStored: r.last_stored ? dstr(r.last_stored) : null,
    vendorEarliest: r.vendor_earliest ? dstr(r.vendor_earliest) : null,
    // eSenz history needs a per-system report key held server-side; Studer uses the stored portal login.
    syncAvailable: r.vendor === 'studer' ? true : (r.refs ?? []).length > 0 && (r.refs as string[]).every((ref) => !!esenzKey(ref)),
    syncBlockedReason: r.vendor === 'esenz' && !((r.refs ?? []) as string[]).every((ref) => !!esenzKey(ref)) ? 'No eSenz report key is configured for every system of this plant yet.' : null,
  }));
}

// ---------- coverage
// node-pg returns a DATE as a Date at LOCAL midnight; toISOString() would shift it a day back east of UTC, so read the local calendar parts.
const dstr = (d: any) => (d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : String(d).slice(0, 10));
export async function getCoverage(pool: Pool, siteCode: string, from: string, to: string, metric = ESENZ_METRIC, now = new Date()) {
  const today = todayIst(now); validateRange(from, to, today);
  const { site, systems } = await getSite(pool, siteCode);
  const lc = lastComplete(now); const effTo = to > lc ? lc : to;
  const days = effTo >= from ? (await pool.query(`
    WITH d AS (SELECT y.id AS sid, y.code, y.vendor_system_ref AS ref, g::date AS day FROM solar.systems y, generate_series($2::date, $3::date, '1 day') g WHERE y.site_id=$1)
    SELECT d.sid, d.day::text AS day,
      EXISTS (SELECT 1 FROM solar.daily_energy e WHERE e.system_id=d.sid AND e.energy_date=d.day AND e.metric=$4 AND e.value IS NOT NULL AND e.quality IN ('good','suspect')) AS stored,
      EXISTS (SELECT 1 FROM solar.coverage_intervals c WHERE c.system_id=d.sid AND c.metric=$4 AND d.day BETWEEN c.range_start AND c.range_end) AS attempted
    FROM d ORDER BY d.sid, d.day`, [site.id, from, effTo, metric])).rows : [];
  const bounds = new Map((await pool.query('SELECT system_id, earliest_date FROM solar.vendor_history_bounds WHERE system_id = ANY($1)', [systems.map((s) => s.id)])).rows.map((r) => [r.system_id, r.earliest_date ? dstr(r.earliest_date) : null]));
  const out = systems.map((sys) => {
    const ds: DayState[] = days.filter((x) => x.sid === sys.id).map((x) => ({ day: x.day, stored: x.stored, attempted: x.attempted }));
    const stored = ds.filter((x) => x.stored).length;
    const confirmedAbsent = ds.filter((x) => !x.stored && x.attempted).length;
    const missing = ds.length - stored - confirmedAbsent;
    const expected = stored + missing;
    const storedDays = ds.filter((x) => x.stored).map((x) => x.day);
    return {
      system: sys.code, ref: sys.ref, requestedDays: diffDays(from, to) + 1, evaluatedDays: ds.length,
      stored, confirmedAbsent, missing, expected,
      coveragePct: expected > 0 ? Math.round((stored / expected) * 1000) / 10 : null, // null (not 100) when nothing was expected
      firstStored: storedDays[0] ?? null, lastStored: storedDays.at(-1) ?? null,
      vendorEarliest: bounds.get(sys.id) ?? null,
      missingRanges: missingRanges(ds),
    };
  });
  const sum = (k: 'stored' | 'missing' | 'confirmedAbsent' | 'expected') => out.reduce((a, s) => a + s[k], 0);
  return {
    site: site.code, vendor: site.vendor, metric, from, to, evaluatedThrough: effTo,
    note: to > lc ? `Days after ${lc} are still in progress and are not evaluated.` : null,
    systems: out,
    totals: { stored: sum('stored'), missing: sum('missing'), confirmedAbsent: sum('confirmedAbsent'), expected: sum('expected'), coveragePct: sum('expected') > 0 ? Math.round((sum('stored') / sum('expected')) * 1000) / 10 : null },
    syncable: sum('missing') > 0,
  };
}

// ---------- series (server-side aggregation; the browser never receives raw daily rows for long ranges)
export async function getSeries(pool: Pool, siteCodes: string[], from: string, to: string, resolution: string | null, metric = ESENZ_METRIC, now = new Date()) {
  const today = todayIst(now); const { days } = validateRange(from, to, today);
  if (!siteCodes.length || siteCodes.length > 20) throw new HistoryError('BAD_SITES', 'Select between 1 and 20 locations.');
  const plan = resolveResolution(days, resolution);
  const bucket: Bucket = plan.effective; // whitelisted literal, safe to interpolate
  const series = [];
  for (const code of siteCodes) {
    const { site, systems } = await getSite(pool, code);
    const rows = (await pool.query(`
      SELECT date_trunc('${bucket}', e.energy_date)::date::text AS b,
             sum(e.value) FILTER (WHERE e.quality IN ('good','suspect')) AS kwh,
             count(*) FILTER (WHERE e.value IS NOT NULL AND e.quality IN ('good','suspect')) AS n_values,
             count(*) FILTER (WHERE e.value IS NOT NULL AND e.quality <> 'good') AS n_flagged
        FROM solar.daily_energy e JOIN solar.systems y ON y.id=e.system_id
       WHERE y.site_id=$1 AND e.metric=$2 AND e.energy_date BETWEEN $3 AND $4 GROUP BY 1`, [site.id, metric, from, to])).rows;
    const by = new Map(rows.map((r) => [r.b as string, r]));
    const points = bucketsBetween(from, to, bucket).map((start) => {
      const r = by.get(start); const expected = daysInBucket(start, bucket, from, to) * systems.length;
      const got = r ? Number(r.n_values) : 0;
      return { start, kwh: r && r.kwh !== null ? Math.round(Number(r.kwh) * 1000) / 1000 : null, // null = gap, never 0
        samples: got, expected, partial: got > 0 && got < expected, flagged: r ? Number(r.n_flagged) : 0,
        // calendar bucket (week/month/year) reaches beyond the selected window or beyond the last complete day -> an incomplete period, drawn hollow
        calendarPartial: bucket !== 'day' && (start < from || addDays(nextBucket(start, bucket), -1) > (to > lastComplete(now) ? lastComplete(now) : to)) };
    });
    series.push({ site: site.code, name: site.name, vendor: site.vendor, points });
  }
  return { metric, unit: 'kWh', from, to, days, resolution: plan, series };
}

// ---------- vendor adapters
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function withRetry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e: any) {
      last = e; if (e instanceof HistoryError && !e.code.startsWith('VENDOR_NET') && e.code !== 'VENDOR_HTTP_5XX') throw e;
      await sleep(1000 * 3 ** i);
    }
  }
  throw last;
}

export async function fetchEsenzReport(ref: string, from: string, to: string): Promise<any[]> {
  const key = esenzKey(ref);
  if (!key) throw new HistoryError('NO_KEY', `No eSenz report key is configured for system ${ref}.`, 409);
  return withRetry(async () => {
    const u = new URL('https://esenz.live/api/reports-single');
    u.searchParams.set('KEY', key); u.searchParams.set('PERIOD', 'DAILY');
    u.searchParams.set('FROM_DATA', toVendorDate(from)); u.searchParams.set('TO_DATA', toVendorDate(to)); u.searchParams.set('DOWNLOAD', 'NO');
    let res: Response;
    try { res = await fetch(u, { signal: AbortSignal.timeout(25000) }); } catch { throw new HistoryError('VENDOR_NET', 'eSenz did not respond (network error or timeout).', 502); }
    if (!res.ok) throw new HistoryError(res.status >= 500 ? 'VENDOR_HTTP_5XX' : 'VENDOR_HTTP', `eSenz returned HTTP ${res.status}.`, 502);
    const j: any = await res.json().catch(() => null);
    // Verified 2026-12-09: a range with no data at all answers STATUS "ERROR: 2" + "NO REPORT FOUND FOR THE SELECTED DATES". That is an empty result, not a failure.
    if (j && typeof j.STATUS === 'string' && j.STATUS.startsWith('ERROR') && /NO REPORT FOUND/i.test(String(j.STATUS_MESSAGE ?? ''))) return [];
    if (!j || j.STATUS !== 'SUCCESS') throw new HistoryError('VENDOR_STATUS', `eSenz report was not successful (${j?.STATUS ?? 'unparseable response'}).`, 502);
    try { const rows = JSON.parse(j.JSON_DATA || '[]'); return Array.isArray(rows) ? rows : []; } catch { throw new HistoryError('VENDOR_SHAPE', 'eSenz report JSON_DATA could not be parsed.', 502); }
  });
}

async function fetchStuderChunk(baseUrl: string, auth: string, station: string, from: string, to: string): Promise<any> {
  return withRetry(async () => {
    let res: Response;
    try {
      res = await fetch(`${baseUrl}/api/studer/solar`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: auth },
        body: JSON.stringify({ station, startDate: from, endDate: to }), signal: AbortSignal.timeout(180000) });
    } catch { throw new HistoryError('VENDOR_NET', 'The Studer portal did not respond (network error or timeout).', 502); }
    const body: any = await res.json().catch(() => null);
    if (!res.ok) throw new HistoryError(res.status >= 500 ? 'VENDOR_HTTP_5XX' : 'VENDOR_HTTP', `Studer portal request failed (HTTP ${res.status}): ${String(body?.error ?? 'no detail').slice(0, 160)}`, 502);
    return body;
  }, 2);
}

// ---------- persistence (idempotent)
async function addCoverage(pool: Pool, systemId: number, metric: string, from: string, to: string, rows: number, jobId: number) {
  const end = to > lastComplete() ? lastComplete() : to; if (end < from) return;
  await pool.query(`INSERT INTO solar.coverage_intervals(system_id, metric, range_start, range_end, rows_returned, job_id) VALUES ($1,$2,$3,$4,$5,$6)
    ON CONFLICT (system_id, metric, range_start, range_end) DO UPDATE SET rows_returned=EXCLUDED.rows_returned, job_id=EXCLUDED.job_id, attempted_at=now()`, [systemId, metric, from, end, rows, jobId]);
}

async function persistEsenz(pool: Pool, sys: SystemRow, from: string, to: string, rows: any[], jobId: number): Promise<number> {
  const { values } = normalizeEsenzDaily(rows, lastComplete());
  const digest = sha256('esenz-history', sys.ref, from, to, JSON.stringify(rows));
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const run = (await c.query(`INSERT INTO solar.collection_runs(source, mode, source_label, source_sha256, source_captured_at, capture_time_basis, status, finished_at, records_seen)
      VALUES ('esenz','live',$1,$2,now(),'eSenz reports-single (DAILY), fetched server-side','succeeded',now(),$3)
      ON CONFLICT (source, source_sha256) DO UPDATE SET import_count = solar.collection_runs.import_count + 1, last_imported_at = now() RETURNING id`,
      [`eSenz report system ${sys.ref} ${from}..${to}`, digest, JSON.stringify({ report_rows: rows.length, kept: values.length })])).rows[0].id;
    if (values.length) {
      await c.query(`INSERT INTO solar.daily_energy(system_id, energy_date, metric, value, unit, quality, run_id)
        SELECT $1, t.d, $2, t.v, 'kWh', t.q, $3 FROM unnest($4::date[], $5::numeric[], $6::text[]) AS t(d, v, q)
        ON CONFLICT (system_id, energy_date, metric) DO UPDATE SET value=EXCLUDED.value, quality=EXCLUDED.quality, run_id=EXCLUDED.run_id, ingested_at=now()`,
        [sys.id, ESENZ_METRIC, run, values.map((v) => v.date), values.map((v) => v.value), values.map((v) => v.quality)]);
    }
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  await addCoverage(pool, sys.id, ESENZ_METRIC, from, to, values.length, jobId);
  return values.length;
}

async function persistStuder(pool: Pool, site: SiteRow, sys: SystemRow, from: string, to: string, body: any, jobId: number): Promise<number> {
  const batch = parseStuderResponse(body, site.code, `Studer history ${site.code} ${from}..${to}`);
  const digest = sha256('studer-history', site.code, from, to, JSON.stringify(body?.dailySeries ?? null));
  await ingestBatch(pool, batch, digest); // existing idempotent pipeline: unique (source, sha) + upsert on (system, date, metric)
  for (const m of STUDER_METRICS) await addCoverage(pool, sys.id, m, from, to, batch.daily.filter((d) => d.metric === m && d.value !== null).length, jobId);
  return batch.daily.length;
}

/**
 * Vendor carry-forward detection. A real plant never produces the identical daily total (to 0.01 kWh) three or more days in a row;
 * eSenz fills outage periods with a repeated value (verified: 2019 and 2025 runs of 215-309 identical days, and single-day requests
 * for those dates answer "NO REPORT FOUND"). Such days are kept raw but flagged `stale`, so they never enter sums or coverage.
 */
// ---------- repeated-value integrity (raw values are preserved; only a quality flag + an evidence row change)
export interface RepeatRun { system_id: number; value: number; start: string; end: string; n: number }
export async function findRepeatRuns(pool: Pool, systemIds: number[], metric = ESENZ_METRIC): Promise<RepeatRun[]> {
  const r = await pool.query(`SELECT system_id, value::float8 AS value, min(energy_date)::text AS start, max(energy_date)::text AS "end", count(*)::int AS n
      FROM (SELECT system_id, value, energy_date, energy_date - (row_number() OVER (PARTITION BY system_id, value ORDER BY energy_date))::int AS grp
              FROM solar.daily_energy WHERE system_id = ANY($1) AND metric=$2 AND value > 0 AND quality IN ('good','suspect','stale')) t
     GROUP BY system_id, value, grp HAVING count(*) >= 3 ORDER BY 1, 3`, [systemIds, metric]);
  return r.rows.map((x) => ({ ...x, system_id: Number(x.system_id) }));
}
/** Days of a run already covered by a final (corroborated or refuted) finding. A run is skipped once fully covered. */
async function coveredDays(pool: Pool, run: RepeatRun): Promise<number> {
  const r = await pool.query(`SELECT COALESCE(sum(range_end - range_start + 1),0)::int AS n FROM solar.quality_findings
      WHERE system_id=$1 AND kind='repeat_run' AND classification IN ('carried_forward','genuine_repeat') AND range_start >= $2 AND range_end <= $3`, [run.system_id, run.start, run.end]);
  return r.rows[0].n;
}
/** Candidate marking without vendor calls: a run of 3+ identical positive days becomes SUSPECT (kept in totals, flagged) until corroborated. Never rejects on identity alone. */
export async function markRepeatCandidates(pool: Pool, systemIds: number[], metric = ESENZ_METRIC) {
  const runs = await findRepeatRuns(pool, systemIds, metric); let marked = 0;
  for (const run of runs) {
    if ((await coveredDays(pool, run)) >= run.n) continue; // already settled by vendor evidence
    await pool.query(`INSERT INTO solar.quality_findings (system_id, kind, range_start, range_end, classification, summary, evidence)
        VALUES ($1,'repeat_run',$2,$3,'unverified',$4,$5) ON CONFLICT (system_id, kind, range_start, range_end) DO NOTHING`,
      [run.system_id, run.start, run.end, `${run.n} consecutive days report exactly ${run.value} kWh. Suspect until the vendor corroborates.`, JSON.stringify({ value: run.value, days: run.n })]);
    const u = await pool.query(`UPDATE solar.daily_energy SET quality='suspect' WHERE system_id=$1 AND metric=$2 AND energy_date BETWEEN $3 AND $4 AND value=$5 AND quality='good'`, [run.system_id, metric, run.start, run.end, run.value]);
    marked += u.rowCount ?? 0;
  }
  return marked;
}
/** User-triggered, bounded: asks the vendor for single-day reports on sampled days of each unsettled run (<= maxRuns runs). A day is corroborated only when the
 *  vendor's own single-day report returns the same value. A run that changes state part-way (the vendor fills backwards up to its first real day) is split at the
 *  boundary by bisection, so the filled part and the genuine part are classified separately. */
export async function verifyRepeatRuns(pool: Pool, siteCode: string, role: string, maxRuns = 40) {
  if (role === 'viewer') throw new HistoryError('FORBIDDEN', 'Viewer accounts cannot trigger vendor verification.', 403);
  const { site, systems } = await getSite(pool, siteCode);
  if (site.vendor !== 'esenz') throw new HistoryError('UNSUPPORTED', 'Repeated-value verification applies to eSenz plants.', 400);
  await markRepeatCandidates(pool, systems.map((s) => s.id));
  const runs = await findRepeatRuns(pool, systems.map((s) => s.id));
  const refOf = new Map(systems.map((s) => [Number(s.id), s.ref]));
  const out = { checked: 0, carriedForward: 0, genuineRepeat: 0, unverified: 0, remaining: 0, requests: 0 };
  const save = async (run: RepeatRun, from: string, to: string, cls: 'carried_forward' | 'genuine_repeat' | 'unverified', samples: unknown) => {
    const days = diffDays(from, to) + 1;
    await pool.query(`INSERT INTO solar.quality_findings (system_id, kind, range_start, range_end, classification, summary, evidence) VALUES ($1,'repeat_run',$2,$3,$4,$5,$6)
        ON CONFLICT (system_id, kind, range_start, range_end) DO UPDATE SET classification=EXCLUDED.classification, summary=EXCLUDED.summary, evidence=EXCLUDED.evidence, checked_at=now()`,
      [run.system_id, from, to, cls, cls === 'carried_forward' ? `${days} days repeat ${run.value} kWh and the vendor's own single-day reports do not confirm that value: carried-forward fill, excluded from totals.` : cls === 'genuine_repeat' ? `${days} days repeat ${run.value} kWh and the vendor's single-day reports confirm the value: kept.` : `${days} days repeat ${run.value} kWh; vendor evidence is mixed. Kept but flagged.`, JSON.stringify({ value: run.value, runDays: run.n, samples })]);
    await pool.query(`UPDATE solar.daily_energy SET quality=$5 WHERE system_id=$1 AND metric=$6 AND energy_date BETWEEN $2 AND $3 AND value=$4 AND quality IN ('good','suspect','stale')`,
      [run.system_id, from, to, run.value, cls === 'carried_forward' ? 'stale' : cls === 'genuine_repeat' ? 'good' : 'suspect', ESENZ_METRIC]);
    if (cls === 'carried_forward') out.carriedForward++; else if (cls === 'genuine_repeat') out.genuineRepeat++; else out.unverified++;
  };
  for (const run of runs) {
    if ((await coveredDays(pool, run)) >= run.n) continue;
    if (out.checked >= maxRuns) { out.remaining++; continue; }
    const ref = refOf.get(run.system_id) as string; const log: { date: string; reported: boolean; kwh: number | null }[] = [];
    const probe = async (d: string) => {
      const rows = await fetchEsenzReport(ref, d, d); out.requests++; await sleep(150);
      const hit = rows.map((r) => normalizeEsenzDaily([r], '9999-12-31').values[0]).find((v) => v && v.date === d);
      const s = { date: d, reported: !!hit && hit.value !== null, kwh: hit?.value ?? null }; log.push(s); return corroborates(s, run.value);
    };
    const days = sampleDays(run.start, run.end); const ok: boolean[] = []; for (const d of days) ok.push(await probe(d));
    out.checked++;
    // the run is replaced by its settled parts; the old whole-run "unverified" row is removed
    await pool.query(`DELETE FROM solar.quality_findings WHERE system_id=$1 AND kind='repeat_run' AND classification='unverified' AND range_start >= $2 AND range_end <= $3`, [run.system_id, run.start, run.end]);
    const flips = ok.slice(1).filter((v, i) => v !== ok[i]).length;
    if (ok.every(Boolean)) await save(run, run.start, run.end, 'genuine_repeat', log);
    else if (!ok.some(Boolean)) await save(run, run.start, run.end, 'carried_forward', log);
    else if (flips === 1) {
      const i = ok.findIndex((v, k) => k > 0 && v !== ok[k - 1]);
      const { boundary } = await localizeBoundary(probe, days[i - 1], days[i]);
      await save(run, run.start, addDays(boundary, -1), ok[0] ? 'genuine_repeat' : 'carried_forward', log);
      await save(run, boundary, run.end, ok[ok.length - 1] ? 'genuine_repeat' : 'carried_forward', log);
    } else await save(run, run.start, run.end, 'unverified', log);
  }
  return out;
}

// ---------- jobs
export interface JobContext { user: string; role: string; auth: string; baseUrl: string }
const cancelFlags = new Set<number>();
const jobView = (r: any) => r && ({
  id: Number(r.id), site: r.site_code, kind: r.kind, from: dstr(r.range_start), to: dstr(r.range_end), status: r.status, requestedBy: r.requested_by,
  chunksTotal: r.chunks_total, chunksDone: r.chunks_done, rowsUpserted: r.rows_upserted, cancelRequested: r.cancel_requested, error: r.error,
  plan: r.plan, createdAt: r.created_at, startedAt: r.started_at, finishedAt: r.finished_at,
});
const JOB_SQL = 'SELECT j.*, s.code AS site_code FROM solar.sync_jobs j JOIN solar.sites s ON s.id=j.site_id';

/** On startup, any job left running by a previous process cannot be resumed in-memory: fail it visibly instead of leaving it "running". */
export async function sweepInterruptedJobs(pool: Pool) {
  await pool.query(`UPDATE solar.sync_jobs SET status='failed', error='Interrupted by a server restart. Start the sync again; stored data is kept and only missing periods are fetched.', finished_at=now() WHERE status IN ('queued','running')`);
}

export function diskFreeBytes(): number { const s = fs.statfsSync(process.cwd()); return Number(s.bavail) * Number(s.bsize); }

export async function createSyncJob(pool: Pool, p: { site: string; from: string; to: string; kind?: 'sync' | 'discover' }, ctx: JobContext) {
  if (ctx.role === 'viewer') throw new HistoryError('FORBIDDEN', 'Viewer accounts cannot trigger vendor synchronization.', 403);
  const kind = p.kind ?? 'sync';
  const { site, systems } = await getSite(pool, p.site);
  if (kind === 'discover' && site.vendor !== 'esenz') throw new HistoryError('DISCOVER_UNSUPPORTED', 'Earliest-history discovery is only supported for eSenz plants. For Studer stations, sync a custom range instead.', 400);
  const today = todayIst(); const { from, to } = validateRange(p.from, p.to, today);
  const free = diskFreeBytes();
  if (free < MIN_FREE_BYTES) throw new HistoryError('DISK_LOW', `Only ${(free / 1024 ** 3).toFixed(1)} GiB of disk is free; historical import needs at least ${(MIN_FREE_BYTES / 1024 ** 3).toFixed(1)} GiB.`, 507);
  if (site.vendor === 'studer' && diffDays(from, to) + 1 > 366) throw new HistoryError('RANGE_TOO_LARGE', 'Studer synchronization is limited to 366 days per job (each month is a separate portal request).');

  // DB-first: only periods with no stored value and no completed vendor attempt are planned.
  const cov = await getCoverage(pool, site.code, from, to);
  const chunks: { systemId: number; ref: string; from: string; to: string }[] = [];
  const sysByCode = new Map(systems.map((s) => [s.code, s]));
  const stride = site.vendor === 'esenz' ? ESENZ_CHUNK_DAYS : STUDER_CHUNK_DAYS;
  for (const sc of cov.systems) for (const r of sc.missingRanges) for (const c of splitChunks(r.from, r.to, stride)) chunks.push({ systemId: sysByCode.get(sc.system)!.id, ref: sc.ref, ...c });
  if (chunks.length > MAX_CHUNKS_PER_JOB) throw new HistoryError('RANGE_TOO_LARGE', `This range needs ${chunks.length} vendor requests; one job is limited to ${MAX_CHUNKS_PER_JOB}. Sync a shorter range.`);
  if (site.vendor === 'esenz') for (const sys of systems) if (!esenzKey(sys.ref)) throw new HistoryError('NO_KEY', `Cannot sync ${site.name}: no eSenz report key is configured for system ${sys.ref} (a key is obtained from that plant's eSenz Reports page).`, 409);

  const missingDays = cov.totals.missing;
  const plan = { missingDays, requests: chunks.length, estimatedRows: missingDays, estimatedBytes: missingDays * BYTES_PER_ROW, freeBytes: free, alreadyStored: cov.totals.stored };
  let row;
  try {
    row = (await pool.query(`INSERT INTO solar.sync_jobs(site_id, kind, range_start, range_end, status, requested_by, chunks_total, plan, finished_at, started_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8, CASE WHEN $7=0 THEN now() END, CASE WHEN $7=0 THEN now() END) RETURNING id`,
      [site.id, kind, from, to, chunks.length ? 'queued' : 'succeeded', ctx.user, chunks.length, plan])).rows[0];
  } catch (e: any) {
    if (e?.code === '23505') throw new HistoryError('JOB_ACTIVE', `A synchronization job is already running for ${site.name}. Wait for it to finish or cancel it.`, 409);
    throw e;
  }
  const id = Number(row.id);
  if (chunks.length) void runJob(pool, id, site, systems, chunks, kind, ctx).catch(() => undefined);
  return jobView((await pool.query(`${JOB_SQL} WHERE j.id=$1`, [id])).rows[0]);
}

async function runJob(pool: Pool, id: number, site: SiteRow, systems: SystemRow[], chunks: { systemId: number; ref: string; from: string; to: string }[], kind: string, ctx: JobContext) {
  await pool.query(`UPDATE solar.sync_jobs SET status='running', started_at=now() WHERE id=$1`, [id]);
  let rows = 0, done = 0;
  try {
    for (const c of chunks) {
      const cancelled = cancelFlags.has(id) || (await pool.query('SELECT cancel_requested FROM solar.sync_jobs WHERE id=$1', [id])).rows[0]?.cancel_requested;
      if (cancelled) { await pool.query(`UPDATE solar.sync_jobs SET status='cancelled', finished_at=now(), error=NULL WHERE id=$1`, [id]); cancelFlags.delete(id); return; }
      const sys = systems.find((s) => s.id === c.systemId)!;
      if (site.vendor === 'esenz') { rows += await persistEsenz(pool, sys, c.from, c.to, await fetchEsenzReport(c.ref, c.from, c.to), id); await sleep(400); }
      else { rows += await persistStuder(pool, site, sys, c.from, c.to, await fetchStuderChunk(ctx.baseUrl, ctx.auth, site.code, c.from, c.to), id); await sleep(1000); }
      done++;
      await pool.query('UPDATE solar.sync_jobs SET chunks_done=$2, rows_upserted=$3 WHERE id=$1', [id, done, rows]);
    }
    if (site.vendor === 'esenz') await markRepeatCandidates(pool, systems.map((x) => x.id));
    if (kind === 'discover') {
      await pool.query(`INSERT INTO solar.vendor_history_bounds(system_id, earliest_date, method, job_id)
        SELECT y.id, (SELECT min(e.energy_date) FROM solar.daily_energy e WHERE e.system_id=y.id AND e.metric=$2 AND e.value IS NOT NULL AND e.quality IN ('good','suspect')), 'eSenz reports-single probe', $3
          FROM solar.systems y WHERE y.site_id=$1
        ON CONFLICT (system_id) DO UPDATE SET earliest_date=EXCLUDED.earliest_date, discovered_at=now(), method=EXCLUDED.method, job_id=EXCLUDED.job_id`, [site.id, ESENZ_METRIC, id]);
    }
    await pool.query(`UPDATE solar.sync_jobs SET status='succeeded', finished_at=now() WHERE id=$1`, [id]);
  } catch (e: any) {
    const msg = (e instanceof HistoryError ? e.message : 'Unexpected error while synchronizing.').slice(0, 400); // never include URLs/keys
    await pool.query(`UPDATE solar.sync_jobs SET status='failed', error=$2, finished_at=now() WHERE id=$1`, [id, msg]);
  }
}

export async function getJob(pool: Pool, id: number) { return jobView((await pool.query(`${JOB_SQL} WHERE j.id=$1`, [id])).rows[0]); }
export async function listJobs(pool: Pool, siteCode: string | null, limit = 20) {
  return (await pool.query(`${JOB_SQL} WHERE ($1::text IS NULL OR s.code=$1) ORDER BY j.id DESC LIMIT $2`, [siteCode, Math.min(Math.max(limit, 1), 100)])).rows.map(jobView);
}
export async function cancelJob(pool: Pool, id: number, role: string) {
  if (role === 'viewer') throw new HistoryError('FORBIDDEN', 'Viewer accounts cannot cancel synchronization jobs.', 403);
  const r = await pool.query(`UPDATE solar.sync_jobs SET cancel_requested=true WHERE id=$1 AND status IN ('queued','running') RETURNING id`, [id]);
  if (!r.rowCount) throw new HistoryError('NOT_CANCELLABLE', 'That job is not active.', 409);
  cancelFlags.add(id); return getJob(pool, id);
}
export async function retryJob(pool: Pool, id: number, ctx: JobContext) {
  const j = await getJob(pool, id);
  if (!j) throw new HistoryError('UNKNOWN_JOB', 'Unknown job.', 404);
  if (j.status === 'running' || j.status === 'queued') throw new HistoryError('JOB_ACTIVE', 'That job is still active.', 409);
  return createSyncJob(pool, { site: j.site, from: j.from, to: j.to, kind: j.kind }, ctx); // DB-first: only what is still missing is fetched
}

// ---------- period summaries (one date window for every numerator and denominator)
export async function getRangeSummary(pool: Pool, siteCodes: string[], from: string, to: string, now = new Date()) {
  const today = todayIst(now); const { days } = validateRange(from, to, today);
  if (!siteCodes.length || siteCodes.length > 20) throw new HistoryError('BAD_SITES', 'Select between 1 and 20 locations.');
  const lc = lastComplete(now); const evalTo = to > lc ? lc : to;
  const sites = [];
  for (const code of siteCodes) {
    const { site, systems } = await getSite(pool, code);
    const meta = (await pool.query('SELECT id, installed_capacity_wp::float8 AS wp FROM solar.systems WHERE site_id=$1', [site.id])).rows; const siteCap = (await pool.query('SELECT installed_capacity_wp::float8 AS wp FROM solar.sites WHERE id=$1', [site.id])).rows[0]?.wp ?? null;
    const raw = evalTo >= from ? (await pool.query(`SELECT e.system_id, e.energy_date::text AS date, e.metric, e.value::float8 AS value, e.quality FROM solar.daily_energy e JOIN solar.systems y ON y.id=e.system_id
        WHERE y.site_id=$1 AND e.energy_date BETWEEN $2 AND $3`, [site.id, from, evalTo])).rows : [];
    const cov = await getCoverage(pool, site.code, from, to, ESENZ_METRIC, now);
    if (site.vendor === 'studer') {
      const s = summarizeStuderPeriod(raw as DailyRow[], from, to, lc);
      sites.push({ code: site.code, name: site.name, vendor: site.vendor, kind: site.kind, summary: s, coverage: cov.totals, studerCapacity: 'not captured' });
    } else {
      const open = (await pool.query(`SELECT count(*)::int n FROM solar.quality_findings f JOIN solar.systems y ON y.id=f.system_id WHERE y.site_id=$1 AND f.kind='capacity_mismatch' AND f.classification='open'`, [site.id])).rows[0].n;
      const capKwp = siteCap ? siteCap / 1000 : null;
      const p = summarizePlantPeriod(systems.map((y) => ({ code: y.code, capacityKw: meta.find((m) => Number(m.id) === Number(y.id))?.wp ? meta.find((m) => Number(m.id) === Number(y.id)).wp / 1000 : null, rows: (raw as any[]).filter((r) => Number(r.system_id) === Number(y.id)) })), capKwp, open === 0, from, to, lc);
      sites.push({ code: site.code, name: site.name, vendor: site.vendor, kind: site.kind, summary: p, coverage: cov.totals, capacityKwp: capKwp, openCapacityFindings: open });
    }
  }
  const studer = sites.filter((s: any) => s.vendor === 'studer');
  return {
    from, to, days, evaluatedThrough: evalTo, reportingTimezone: 'Asia/Kolkata', note: to > lc ? `Days after ${lc} are still in progress and are not evaluated.` : null, sites,
    bess: studer.length ? combineStuder(studer.map((s: any) => s.summary)) : null,
    plants: (() => { const ps = sites.filter((s: any) => s.vendor === 'esenz'); if (!ps.length) return null; const t = ps.map((s: any) => s.summary.totalKwh).filter((v: any) => v !== null); return { plants: ps.length, totalKwh: t.length ? Math.round(t.reduce((a: number, b: number) => a + b, 0) * 100) / 100 : null }; })(),
  };
}

// ---------- integrity findings (unresolved items stay visible; nothing is silently "fixed")
export async function getIntegrity(pool: Pool) {
  const f = (await pool.query(`SELECT f.kind, f.classification, f.range_start::text AS "from", f.range_end::text AS "to", f.summary, f.evidence, f.checked_at, s.code AS site, y.code AS system
      FROM solar.quality_findings f JOIN solar.systems y ON y.id=f.system_id JOIN solar.sites s ON s.id=y.site_id ORDER BY f.kind, s.code, f.range_start`)).rows;
  const counts: Record<string, Record<string, number>> = {};
  for (const x of f) { counts[x.kind] ??= {}; counts[x.kind][x.classification] = (counts[x.kind][x.classification] ?? 0) + 1; }
  const staleDays = (await pool.query(`SELECT s.code AS site, count(*)::int n FROM solar.daily_energy e JOIN solar.systems y ON y.id=e.system_id JOIN solar.sites s ON s.id=y.site_id WHERE e.quality='stale' GROUP BY 1 ORDER BY 1`)).rows;
  const suspectDays = (await pool.query(`SELECT s.code AS site, count(*)::int n FROM solar.daily_energy e JOIN solar.systems y ON y.id=e.system_id JOIN solar.sites s ON s.id=y.site_id WHERE e.quality='suspect' AND e.value > 0 GROUP BY 1 ORDER BY 1`)).rows;
  // Live reconciliation of the vendor's own year-to-date counter against the stored daily rows for the same year.
  const ytd = (await pool.query(`SELECT DISTINCT ON (p.site_id) s.code AS site, p.value::float8 AS snapshot_kwh, p.measured_at FROM solar.plant_telemetry p JOIN solar.sites s ON s.id=p.site_id WHERE p.metric='energy_year' AND p.value IS NOT NULL ORDER BY p.site_id, p.measured_at DESC`)).rows;
  const recon = [];
  for (const y of ytd) {
    const yr = new Date(y.measured_at).toISOString().slice(0, 4); const thru = new Date(new Date(y.measured_at).getTime() + 330 * 60000).toISOString().slice(0, 10);
    const st = (await pool.query(`SELECT COALESCE(sum(e.value) FILTER (WHERE e.quality IN ('good','suspect')),0)::float8 AS kwh, count(DISTINCT e.energy_date) FILTER (WHERE e.quality IN ('good','suspect'))::int AS days FROM solar.daily_energy e JOIN solar.systems sy ON sy.id=e.system_id JOIN solar.sites si ON si.id=sy.site_id WHERE si.code=$1 AND e.metric=$2 AND e.energy_date BETWEEN $3 AND $4`, [y.site, ESENZ_METRIC, `${yr}-01-01`, addDays(thru, -1)])).rows[0];
    recon.push({ site: y.site, year: yr, snapshotYtdKwh: Math.round(y.snapshot_kwh), storedDailySumKwh: Math.round(st.kwh), storedDays: st.days, differenceKwh: Math.round(st.kwh - y.snapshot_kwh), capturedThrough: thru, status: 'unreconciled', note: 'Vendor year counter and the sum of stored daily reports are shown side by side; neither is modified.' });
  }
  return { findings: f, counts, staleDays, suspectDays, ytdReconciliation: recon };
}
