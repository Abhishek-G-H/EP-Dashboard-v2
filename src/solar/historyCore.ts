// Pure historical-analytics logic: dates, adaptive resolution, gap detection, vendor-report normalisation.
// No I/O here so every rule is unit-testable. Reporting dates are Asia/Kolkata calendar days; storage is UTC.
import { addDays, istDate } from './status.ts';

export const MAX_SPAN_DAYS = 5000;          // hard bound for any single request (~13.7 years)
export const ESENZ_CHUNK_DAYS = 366;        // verified: the vendor accepted 2,869 days in one call; we stay far below that
export const STUDER_CHUNK_DAYS = 31;        // the existing Studer portal flow is month-bounded
export const MAX_CHUNKS_PER_JOB = 120;      // bounds one synchronization job

export class HistoryError extends Error {
  constructor(public code: string, message: string, public httpStatus = 400) { super(message); }
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const isRealDate = (s: unknown): s is string => typeof s === 'string' && ISO.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
export const diffDays = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
export const todayIst = (now = new Date()) => istDate(now);

/** DD/MM/YYYY (the UI format) -> ISO. Returns null when it is not a real calendar date. */
export function parseDMY(s: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s.trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  return isRealDate(iso) ? iso : null;
}
export const toDMY = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
/** eSenz reports use DD-MM-YYYY */
export const toVendorDate = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
export function fromVendorDate(s: string): string | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(s).trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  return isRealDate(iso) ? iso : null;
}

/** Validates inclusive user dates. Never silently alters the range: it rejects instead. */
export function validateRange(from: unknown, to: unknown, today: string): { from: string; to: string; days: number } {
  if (!isRealDate(from)) throw new HistoryError('BAD_FROM', 'From date is not a valid calendar date (expected YYYY-MM-DD).');
  if (!isRealDate(to)) throw new HistoryError('BAD_TO', 'To date is not a valid calendar date (expected YYYY-MM-DD).');
  if (from > to) throw new HistoryError('RANGE_ORDER', 'From date must not be after To date.');
  if (to > today) throw new HistoryError('FUTURE_RANGE', `To date ${to} is in the future (today in IST is ${today}).`);
  const days = diffDays(from, to) + 1;
  if (days > MAX_SPAN_DAYS) throw new HistoryError('RANGE_TOO_LARGE', `Range is ${days} days; the maximum for one request is ${MAX_SPAN_DAYS}.`);
  return { from, to, days };
}

/** Half-open UTC bounds for an inclusive IST date range: [from 00:00 IST, to+1d 00:00 IST). Used for timestamped tables. */
export function istRangeToUtc(from: string, to: string) {
  const start = new Date(Date.parse(`${from}T00:00:00Z`) - 330 * 60000);
  const endExclusive = new Date(Date.parse(`${addDays(to, 1)}T00:00:00Z`) - 330 * 60000);
  return { start: start.toISOString(), endExclusive: endExclusive.toISOString() };
}

// ---------- adaptive resolution
export type Bucket = 'day' | 'week' | 'month' | 'year';
type Level = 'native' | 'hour' | Bucket;
const RANK: Record<Level, number> = { native: 0, hour: 1, day: 2, week: 3, month: 4, year: 5 };

export interface ResolutionPlan { requested: Level; effective: Bucket; auto: boolean; coarsened: boolean; note: string | null }

/**
 * Automatic resolution by span (spec §3): 1 day native · 2-7 d hourly · 8-90 d daily · 91-365 d weekly · 1-3 y monthly · >3 y monthly/yearly.
 * The stored data is DAILY, so a finer request is coarsened to daily and says so; finer data is never fabricated.
 */
export function resolveResolution(days: number, override?: string | null): ResolutionPlan {
  const auto: Level = days <= 1 ? 'native' : days <= 7 ? 'hour' : days <= 90 ? 'day' : days <= 365 ? 'week' : days <= 1095 ? 'month' : days <= 2190 ? 'month' : 'year';
  const wanted = (override && override !== 'auto' && override in RANK ? override : auto) as Level;
  const effective: Bucket = RANK[wanted] <= RANK.day ? 'day' : (wanted as Bucket);
  const coarsened = RANK[wanted] < RANK.day;
  return {
    requested: wanted, effective, auto: !override || override === 'auto', coarsened,
    note: coarsened ? `The ${wanted === 'native' ? 'native' : 'hourly'} resolution was requested for this span, but the stored history is daily energy. Showing daily values; nothing finer is estimated.` : null,
  };
}

/** First day of the bucket that contains `iso` (ISO weeks start Monday, matching Postgres date_trunc). */
export function bucketStart(iso: string, b: Bucket): string {
  if (b === 'day') return iso;
  const d = new Date(`${iso}T00:00:00Z`);
  if (b === 'week') { const dow = (d.getUTCDay() + 6) % 7; return addDays(iso, -dow); }
  if (b === 'month') return `${iso.slice(0, 7)}-01`;
  return `${iso.slice(0, 4)}-01-01`;
}
export function nextBucket(start: string, b: Bucket): string {
  if (b === 'day') return addDays(start, 1);
  if (b === 'week') return addDays(start, 7);
  const y = +start.slice(0, 4), m = +start.slice(5, 7);
  return b === 'month' ? (m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`) : `${y + 1}-01-01`;
}
/** Every bucket start overlapping [from, to]; used so missing periods stay visible as gaps. */
export function bucketsBetween(from: string, to: string, b: Bucket): string[] {
  const out: string[] = []; let cur = bucketStart(from, b);
  while (cur <= to) { out.push(cur); cur = nextBucket(cur, b); }
  return out;
}
/** Number of days of [from, to] that fall inside the bucket starting at `start`. */
export function daysInBucket(start: string, b: Bucket, from: string, to: string): number {
  const lo = start < from ? from : start;
  const endEx = nextBucket(start, b); const hiIncl = addDays(endEx, -1);
  const hi = hiIncl > to ? to : hiIncl;
  return hi < lo ? 0 : diffDays(lo, hi) + 1;
}

// ---------- gaps
export interface DayState { day: string; stored: boolean; attempted: boolean }
/** Days with no stored value AND no completed vendor attempt = genuinely unknown ("missing"). Returns contiguous ISO ranges. */
export function missingRanges(days: DayState[]): { from: string; to: string; days: number }[] {
  const out: { from: string; to: string; days: number }[] = [];
  let cur: { from: string; to: string; days: number } | null = null;
  for (const d of [...days].sort((a, b) => (a.day < b.day ? -1 : 1))) {
    const missing = !d.stored && !d.attempted;
    if (missing && cur && addDays(cur.to, 1) === d.day) { cur.to = d.day; cur.days++; }
    else if (missing) { cur = { from: d.day, to: d.day, days: 1 }; out.push(cur); }
    else cur = null;
  }
  return out;
}
export function splitChunks(from: string, to: string, maxDays: number): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = []; let cur = from;
  while (cur <= to) { const end = addDays(cur, maxDays - 1); const e = end > to ? to : end; out.push({ from: cur, to: e }); cur = addDays(e, 1); }
  return out;
}

// ---------- eSenz report normalisation
export interface DailyValue { date: string; value: number | null; quality: 'good' | 'missing' | 'suspect' | 'implausible'; note?: string }
const numOrNull = (v: unknown): number | null => { if (v === null || v === undefined || String(v).trim() === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
export function fromVendorDateStrict(s: unknown) { return typeof s === 'string' ? fromVendorDate(s) : null; }

/**
 * Normalise eSenz `reports-single` rows (DAILY) into daily energy. Rules:
 *  - a blank/non-numeric E.TODAY is NULL + 'missing' (never 0)
 *  - a reported 0 kWh is kept as 0 but flagged 'suspect' (a working plant reporting exactly 0 is more often a data gap than a zero day)
 *  - negative, or above capacity x 24 h, is 'implausible' (kept raw for reconciliation, excluded from trusted sums by quality)
 *  - rows dated after `lastCompleteDay` are dropped: today's report value is partial, not a daily total
 */
export function normalizeEsenzDaily(rows: any[], lastCompleteDay: string): { values: DailyValue[]; dropped: { date: string | null; reason: string }[] } {
  const byDate = new Map<string, DailyValue>(); const dropped: { date: string | null; reason: string }[] = [];
  for (const r of rows ?? []) {
    const date = fromVendorDateStrict(r?.DATE);
    if (!date) { dropped.push({ date: null, reason: `unparseable DATE ${JSON.stringify(r?.DATE)}` }); continue; }
    if (date > lastCompleteDay) { dropped.push({ date, reason: 'incomplete day (today)' }); continue; }
    const value = numOrNull(r['E.TODAY (kWh)']); const capKw = numOrNull(r['CAPACITY (kW)']);
    let quality: DailyValue['quality'] = 'good'; let note: string | undefined;
    if (value === null) quality = 'missing';
    else if (value < 0) { quality = 'implausible'; note = 'negative daily energy'; }
    else if (capKw && capKw > 0 && value > capKw * 24) { quality = 'implausible'; note = 'exceeds capacity x 24 h'; }
    else if (value === 0) { quality = 'suspect'; note = 'vendor reported exactly 0 kWh'; }
    if (byDate.has(date)) dropped.push({ date, reason: 'duplicate DATE in report; last row kept' });
    byDate.set(date, { date, value, quality, note });
  }
  return { values: [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1)), dropped };
}
