import { Router } from 'express';
import type { Pool } from 'pg';
import { HistoryError, parseDMY, todayIst } from './historyCore.ts';
import { cancelJob, createSyncJob, diskFreeBytes, getCoverage, getIntegrity, getJob, getRangeSummary, getSeries, listJobs, listSites, retryJob, sweepInterruptedJobs, verifyRepeatRuns, type JobContext } from './history.ts';

/** Accepts ISO (YYYY-MM-DD) or the UI's DD/MM/YYYY. Anything else is rejected, never guessed. */
const dateParam = (v: unknown): string => { const s = String(v ?? '').trim(); return /^\d{2}\/\d{2}\/\d{4}$/.test(s) ? (parseDMY(s) ?? s) : s; };
const intParam = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw new HistoryError('BAD_ID', 'Invalid id.'); return n; };

/** Mounted under /api/solar/history (already behind requireSolarSession). All SQL is parameterized; no user text is interpolated. */
export function historyRouter(pool: Pool) {
  const r = Router();
  void sweepInterruptedJobs(pool).catch((e) => console.error('history sweep failed:', e.message));
  const ctxOf = (req: any): JobContext => ({
    user: String(req.solarUser?.uid ?? 'unknown'), role: String(req.solarUser?.role ?? 'viewer'),
    auth: String(req.headers.authorization ?? ''), baseUrl: `http://127.0.0.1:${req.socket.localPort}`,
  });
  const wrap = (fn: (req: any) => Promise<unknown>) => async (req: any, res: any) => {
    try { res.json(await fn(req)); } catch (e: any) {
      if (e instanceof HistoryError) return res.status(e.httpStatus).json({ error: e.message, code: e.code });
      console.error('history api error:', e?.message); res.status(500).json({ error: 'History request failed.' });
    }
  };
  r.get('/sites', wrap(async () => ({ today: todayIst(), diskFreeGiB: Math.round(diskFreeBytes() / 1024 ** 3 * 10) / 10, sites: await listSites(pool) })));
  r.get('/coverage', wrap(async (q) => getCoverage(pool, String(q.query.site ?? ''), dateParam(q.query.from), dateParam(q.query.to))));
  r.get('/series', wrap(async (q) => getSeries(pool, String(q.query.sites ?? '').split(',').map((s) => s.trim()).filter(Boolean), dateParam(q.query.from), dateParam(q.query.to), q.query.resolution ? String(q.query.resolution) : null, ['generation','consumption','external'].includes(String(q.query.metric)) ? ({ generation: 'solar_generation', consumption: 'consumption', external: 'external_energy' } as Record<string,string>)[String(q.query.metric)] : undefined)));
  r.get('/range', wrap(async (q) => getRangeSummary(pool, String(q.query.sites ?? '').split(',').map((x) => x.trim()).filter(Boolean), dateParam(q.query.from), dateParam(q.query.to))));
  r.get('/integrity', wrap(async () => getIntegrity(pool)));
  r.post('/verify-repeats', wrap(async (q) => verifyRepeatRuns(pool, String(q.body?.site ?? ''), ctxOf(q).role)));
  r.get('/jobs', wrap(async (q) => ({ jobs: await listJobs(pool, q.query.site ? String(q.query.site) : null) })));
  r.get('/jobs/:id', wrap(async (q) => { const j = await getJob(pool, intParam(q.params.id)); if (!j) throw new HistoryError('UNKNOWN_JOB', 'Unknown job.', 404); return j; }));
  r.post('/sync', wrap(async (q) => ({ job: await createSyncJob(pool, { site: String(q.body?.site ?? ''), from: dateParam(q.body?.from), to: dateParam(q.body?.to) }, ctxOf(q)) })));
  r.post('/discover', wrap(async (q) => ({ job: await createSyncJob(pool, { site: String(q.body?.site ?? ''), from: '2016-01-01', to: todayIst(), kind: 'discover' }, ctxOf(q)) })));
  r.post('/jobs/:id/cancel', wrap(async (q) => ({ job: await cancelJob(pool, intParam(q.params.id), ctxOf(q).role) })));
  r.post('/jobs/:id/retry', wrap(async (q) => ({ job: await retryJob(pool, intParam(q.params.id), ctxOf(q)) })));
  return r;
}
