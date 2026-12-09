// Period reporting rules, pure and unit-tested. Every numerator and denominator for a period is derived from the SAME
// inclusive IST date window; days outside it never leak in, and a missing value is never turned into zero.
import { diffDays } from './historyCore.ts';

export interface DailyRow { date: string; metric: string; value: number | null; quality: string }
const valid = (r: DailyRow) => r.value !== null && Number.isFinite(r.value) && (r.quality === 'good' || r.quality === 'suspect');
const r1 = (n: number | null, dp = 2) => (n === null ? null : Math.round(n * 10 ** dp) / 10 ** dp);

export function evaluatedWindow(from: string, to: string, lastComplete: string) {
  const evalTo = to > lastComplete ? lastComplete : to;
  return { evalTo, expectedDays: evalTo >= from ? diffDays(from, evalTo) + 1 : 0 };
}
const dayList = (from: string, to: string) => { const out: string[] = []; for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 864e5) out.push(new Date(t).toISOString().slice(0, 10)); return out; };
const metricMap = (rows: DailyRow[], m: string) => new Map(rows.filter((r) => r.metric === m).map((r) => [r.date, r.value as number]));
const total = (m: Map<string, number>) => (m.size ? [...m.values()].reduce((a, b) => a + b, 0) : null);

/** One BESS station over [from, to]. Coverage = share of consumption NOT supplied by external energy = (consumption - external) / consumption,
 *  the definition the Studer portal reports (verified against its own period values). A negative external value keeps its vendor meaning and can push coverage above 100%. */
export function summarizeStuderPeriod(rows: DailyRow[], from: string, to: string, lastComplete: string) {
  const { evalTo, expectedDays } = evaluatedWindow(from, to, lastComplete);
  const win = rows.filter((r) => r.date >= from && r.date <= evalTo && valid(r));
  const gen = metricMap(win, 'solar_generation'), con = metricMap(win, 'consumption'), ext = metricMap(win, 'external_energy');
  const present = new Set([...gen.keys(), ...con.keys(), ...ext.keys()]);
  const covDays = [...con.keys()].filter((d) => ext.has(d));
  const covCon = covDays.length ? covDays.reduce((a, d) => a + (con.get(d) as number), 0) : null;
  const covExt = covDays.length ? covDays.reduce((a, d) => a + (ext.get(d) as number), 0) : null;
  const peak = gen.size ? [...gen.entries()].reduce((a, b) => (b[1] > a[1] ? b : a)) : null;
  return {
    from, to, evaluatedThrough: evalTo, expectedDays, presentDays: present.size,
    missingDays: dayList(from, evalTo).filter((d) => !present.has(d)),
    daysWith: { generation: gen.size, consumption: con.size, external: ext.size, coverage: covDays.length },
    generationKwh: r1(total(gen)), consumptionKwh: r1(total(con)), externalKwh: r1(total(ext)),
    avgDailyGenerationKwh: gen.size ? r1((total(gen) as number) / gen.size) : null,
    peakDailyGeneration: peak ? { date: peak[0], kwh: r1(peak[1]) } : null,
    coverage: { pct: covCon !== null && covCon > 0 ? r1(((covCon - (covExt as number)) / covCon) * 100, 1) : null, consumptionKwh: r1(covCon), externalKwh: r1(covExt), days: covDays.length },
    daily: dayList(from, evalTo).map((d) => ({ date: d, generationKwh: gen.get(d) ?? null, consumptionKwh: con.get(d) ?? null, externalKwh: ext.get(d) ?? null })),
  };
}
export type StuderPeriod = ReturnType<typeof summarizeStuderPeriod>;

/** Fleet coverage is pooled (sum of consumption and external over the same station-days), never an average of percentages. */
export function combineStuder(stations: StuderPeriod[]) {
  const have = (k: 'generationKwh' | 'consumptionKwh' | 'externalKwh') => stations.map((s) => s[k]).filter((v): v is number => v !== null);
  const sum = (a: number[]) => (a.length ? r1(a.reduce((x, y) => x + y, 0)) : null);
  const cons = stations.map((s) => s.coverage.consumptionKwh).filter((v): v is number => v !== null), ext = stations.map((s) => s.coverage.externalKwh).filter((v): v is number => v !== null);
  const c = cons.reduce((a, b) => a + b, 0), e = ext.reduce((a, b) => a + b, 0);
  return {
    stationsWithData: stations.filter((s) => s.presentDays > 0).length, stations: stations.length,
    generationKwh: sum(have('generationKwh')), consumptionKwh: sum(have('consumptionKwh')), externalKwh: sum(have('externalKwh')),
    coveragePct: cons.length && c > 0 ? r1(((c - e) / c) * 100, 1) : null,
    presentStationDays: stations.reduce((a, s) => a + s.presentDays, 0), expectedStationDays: stations.reduce((a, s) => a + s.expectedDays, 0),
  };
}

/** A solar plant (several eSenz systems). Plant-day totals use only dates where EVERY system reported, so a missing system never understates a day. */
export function summarizePlantPeriod(systems: { code: string; capacityKw: number | null; rows: DailyRow[] }[], plantCapacityKwp: number | null, capacityVerified: boolean, from: string, to: string, lastComplete: string) {
  const { evalTo, expectedDays } = evaluatedWindow(from, to, lastComplete);
  const per = systems.map((s) => { const m = metricMap(s.rows.filter((r) => r.date >= from && r.date <= evalTo && valid(r)), 'solar_generation'); return { code: s.code, capacityKw: s.capacityKw, m }; });
  const days = dayList(from, evalTo);
  const anyDays = days.filter((d) => per.some((p) => p.m.has(d)));
  const completeDays = days.filter((d) => per.length > 0 && per.every((p) => p.m.has(d)));
  const dayTotal = (d: string) => per.reduce((a, p) => a + (p.m.get(d) ?? 0), 0);
  const completeTotal = completeDays.reduce((a, d) => a + dayTotal(d), 0);
  const peak = completeDays.length ? completeDays.map((d) => ({ date: d, kwh: dayTotal(d) })).reduce((a, b) => (b.kwh > a.kwh ? b : a)) : null;
  const allTotal = anyDays.length ? per.reduce((a, p) => a + (total(p.m) ?? 0), 0) : null;
  const yieldOk = plantCapacityKwp !== null && plantCapacityKwp > 0 && completeDays.length > 0;
  return {
    from, to, evaluatedThrough: evalTo, expectedDays, daysWithAnyData: anyDays.length, completeDays: completeDays.length, incompleteDays: anyDays.length - completeDays.length,
    missingDays: days.filter((d) => !anyDays.includes(d)),
    totalKwh: r1(allTotal), completeDaysKwh: completeDays.length ? r1(completeTotal) : null,
    avgDailyKwh: completeDays.length ? r1(completeTotal / completeDays.length) : null, peakDaily: peak ? { date: peak.date, kwh: r1(peak.kwh) } : null,
    specificYield: yieldOk ? { kwhPerKwp: r1(completeTotal / (plantCapacityKwp as number)), avgDailyKwhPerKwp: r1(completeTotal / completeDays.length / (plantCapacityKwp as number)), days: completeDays.length, capacityKwp: plantCapacityKwp, capacityVerified } : null,
    systems: per.map((p) => ({ system: p.code, totalKwh: r1(total(p.m)), days: p.m.size, capacityKw: p.capacityKw })),
    daily: days.map((d) => ({ date: d, kwh: anyDays.includes(d) ? r1(dayTotal(d)) : null, complete: completeDays.includes(d) })),
  };
}
export type PlantPeriod = ReturnType<typeof summarizePlantPeriod>;

/** Repeated vendor values are only SUSPECT. They become carried-forward only when the vendor itself corroborates it
 *  (single-day requests for sampled days in the run return no report). Identical values alone never reject a day. */
export function classifyRun(samples: { date: string; reported: boolean; kwh: number | null }[], runValue: number): 'carried_forward' | 'genuine_repeat' | 'unverified' {
  if (!samples.length) return 'unverified';
  const ok = samples.map((x) => x.reported && x.kwh !== null && Math.abs(x.kwh - runValue) < 0.005);
  return ok.every(Boolean) ? 'genuine_repeat' : ok.some(Boolean) ? 'unverified' : 'carried_forward'; // not corroborated by the vendor's own single-day report on any sampled day
}
export function sampleDays(start: string, end: string): string[] {
  const n = diffDays(start, end) + 1; const idx = n <= 2 ? [0, n - 1] : n <= 10 ? [0, n - 1] : [0, Math.floor((n - 1) / 2), n - 1];
  return [...new Set(idx)].map((i) => new Date(Date.parse(`${start}T00:00:00Z`) + i * 864e5).toISOString().slice(0, 10));
}

/** Finds the first day in (lo, hi] whose corroboration differs from lo's, assuming a single transition. `probe(date)` is true when the vendor itself confirms the run's value on that day. */
export async function localizeBoundary(probe: (date: string) => Promise<boolean>, lo: string, hi: string, maxSteps = 14): Promise<{ boundary: string; requests: number }> {
  const state = await probe(lo); let requests = 1; let l = lo, h = hi;
  while (diffDays(l, h) > 1 && requests < maxSteps) {
    const mid = new Date(Date.parse(`${l}T00:00:00Z`) + Math.floor(diffDays(l, h) / 2) * 864e5).toISOString().slice(0, 10);
    requests++; if ((await probe(mid)) === state) l = mid; else h = mid;
  }
  return { boundary: h, requests };
}
export const corroborates = (s: { reported: boolean; kwh: number | null }, runValue: number) => s.reported && s.kwh !== null && Math.abs(s.kwh - runValue) < 0.005;
