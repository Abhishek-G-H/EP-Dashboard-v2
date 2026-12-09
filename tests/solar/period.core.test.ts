import { describe, expect, test } from 'bun:test';
import { classifyRun, combineStuder, sampleDays, summarizePlantPeriod, summarizeStuderPeriod, type DailyRow } from '../../src/solar/periodCore.ts';

const row = (date: string, metric: string, value: number | null, quality = 'good'): DailyRow => ({ date, metric, value, quality });
const LC = '2026-12-08';
const day = (d: string, g: number | null, c: number | null, e: number | null) => [row(d, 'solar_generation', g), row(d, 'consumption', c), row(d, 'external_energy', e)];

describe('BESS period reporting (regression: "28/1 days present" with mixed windows)', () => {
  // SV-01 had 28 stored days (9 Nov - 8 Dec) while one vendor capture covered a single day (30 Nov).
  const all: DailyRow[] = []; for (let i = 0; i < 28; i++) { const d = new Date(Date.parse('2026-11-11T00:00:00Z') + i * 864e5).toISOString().slice(0, 10); all.push(...day(d, 20, 15, 1)); }
  test('days outside the selected window never reach the numerator or the denominator', () => {
    const s = summarizeStuderPeriod(all, '2026-11-30', '2026-11-30', LC);
    expect(s.expectedDays).toBe(1); expect(s.presentDays).toBe(1); expect(s.generationKwh).toBe(20); expect(s.daysWith.generation).toBe(1);
  });
  test('present days can never exceed expected days, for any window', () => {
    for (const [f, t] of [['2026-11-01', '2026-12-08'], ['2026-11-20', '2026-11-25'], ['2026-12-01', '2026-12-31'], ['2026-10-01', '2026-10-05']] as const) {
      const s = summarizeStuderPeriod(all, f, t, LC); expect(s.presentDays).toBeLessThanOrEqual(s.expectedDays);
    }
  });
  test('the current, incomplete day is not evaluated', () => { const s = summarizeStuderPeriod(all, '2026-12-01', '2026-12-31', LC); expect(s.evaluatedThrough).toBe(LC); expect(s.expectedDays).toBe(8); });
  test('a window with no rows reports null, not zero, and lists every day as missing', () => {
    const s = summarizeStuderPeriod(all, '2026-10-01', '2026-10-03', LC);
    expect(s.generationKwh).toBeNull(); expect(s.consumptionKwh).toBeNull(); expect(s.coverage.pct).toBeNull(); expect(s.avgDailyGenerationKwh).toBeNull(); expect(s.missingDays.length).toBe(3);
  });
  test('stale and implausible rows are excluded; suspect rows are kept', () => {
    const s = summarizeStuderPeriod([row('2026-12-01', 'solar_generation', 10, 'stale'), row('2026-12-02', 'solar_generation', 11, 'implausible'), row('2026-12-03', 'solar_generation', 12, 'suspect')], '2026-12-01', '2026-12-03', LC);
    expect(s.generationKwh).toBe(12); expect(s.daysWith.generation).toBe(1);
  });
});
describe('solar coverage', () => {
  test('is (consumption - external) / consumption, matching the portal definition', () => { // portal: cons 149.9, ext 16.64 -> 88.9 (portal shows 88)
    const s = summarizeStuderPeriod(day('2026-12-01', 20, 149.9, 16.64), '2026-12-01', '2026-12-01', LC); expect(s.coverage.pct).toBe(88.9);
  });
  test('negative external energy keeps its meaning and can exceed 100%', () => { // portal 30 Nov: cons 17.64 ext -0.45 -> 102
    const s = summarizeStuderPeriod(day('2026-11-30', 21, 17.64, -0.45), '2026-11-30', '2026-11-30', LC); expect(s.externalKwh).toBe(-0.45); expect(s.coverage.pct).toBe(102.6);
  });
  test('only days with BOTH consumption and external enter the ratio', () => {
    const s = summarizeStuderPeriod([...day('2026-12-01', 5, 100, 10), row('2026-12-02', 'consumption', 900, 'good')], '2026-12-01', '2026-12-02', LC);
    expect(s.coverage.days).toBe(1); expect(s.coverage.pct).toBe(90); expect(s.consumptionKwh).toBe(1000);
  });
  test('fleet coverage is pooled, not an average of percentages', () => {
    const a = summarizeStuderPeriod(day('2026-12-01', 1, 100, 0), '2026-12-01', '2026-12-01', LC); // 100%
    const b = summarizeStuderPeriod(day('2026-12-01', 1, 900, 900), '2026-12-01', '2026-12-01', LC); // 0%
    const f = combineStuder([a, b]); expect(f.coveragePct).toBe(10); expect(f.coveragePct).not.toBe(50); expect(f.generationKwh).toBe(2);
  });
  test('fleet with no data stays null', () => { const f = combineStuder([summarizeStuderPeriod([], '2026-12-01', '2026-12-02', LC)]); expect(f.generationKwh).toBeNull(); expect(f.coveragePct).toBeNull(); expect(f.stationsWithData).toBe(0); });
});
describe('plant period', () => {
  const s1 = [row('2026-12-01', 'solar_generation', 100), row('2026-12-02', 'solar_generation', 120), row('2026-12-03', 'solar_generation', 90)];
  const s2 = [row('2026-12-01', 'solar_generation', 50), row('2026-12-03', 'solar_generation', 60)]; // 2 Dec missing for system 2
  const p = summarizePlantPeriod([{ code: 'A', capacityKw: 100, rows: s1 }, { code: 'B', capacityKw: 50, rows: s2 }], 150, true, '2026-12-01', '2026-12-03', LC);
  test('a day missing one system is incomplete and never used for average, peak or yield', () => {
    expect(p.completeDays).toBe(2); expect(p.incompleteDays).toBe(1); expect(p.avgDailyKwh).toBe(150); expect(p.peakDaily).toEqual({ date: '2026-12-01', kwh: 150 }); expect(p.specificYield?.kwhPerKwp).toBe(2);
  });
  test('total counts every recorded value; gaps are not zero', () => { expect(p.totalKwh).toBe(420); expect(p.daily[1]).toEqual({ date: '2026-12-02', kwh: 120, complete: false }); });
  test('specific yield is withheld without a known capacity and flagged when unverified', () => {
    expect(summarizePlantPeriod([{ code: 'A', capacityKw: null, rows: s1 }], null, false, '2026-12-01', '2026-12-03', LC).specificYield).toBeNull();
    expect(summarizePlantPeriod([{ code: 'A', capacityKw: 100, rows: s1 }], 100, false, '2026-12-01', '2026-12-03', LC).specificYield?.capacityVerified).toBe(false);
  });
});
describe('repeated values are classified by corroborating evidence, never by identity alone', () => {
  test('vendor has no report for sampled days -> carried forward', () => expect(classifyRun([{ date: 'a', reported: false, kwh: null }, { date: 'b', reported: false, kwh: null }], 5)).toBe('carried_forward'));
  test('vendor reports the same value on sampled days -> genuine repeat', () => expect(classifyRun([{ date: 'a', reported: true, kwh: 5 }, { date: 'b', reported: true, kwh: 5 }], 5)).toBe('genuine_repeat'));
  test('mixed evidence or no evidence stays unverified', () => { expect(classifyRun([{ date: 'a', reported: true, kwh: 5 }, { date: 'b', reported: false, kwh: null }], 5)).toBe('unverified'); expect(classifyRun([], 5)).toBe('unverified'); });
  test('sample days include first, middle and last of a long run', () => { expect(sampleDays('2025-01-01', '2025-01-31')).toEqual(['2025-01-01', '2025-01-16', '2025-01-31']); expect(sampleDays('2025-01-01', '2025-01-03')).toEqual(['2025-01-01', '2025-01-03']); });
});

import { corroborates, localizeBoundary } from '../../src/solar/periodCore.ts';
describe('repeat runs that change state part-way (vendor back-fills up to its first real day)', () => {
  test('a differing single-day value does not corroborate the run value', () => {
    expect(corroborates({ reported: true, kwh: 0 }, 474.76)).toBe(false); expect(corroborates({ reported: false, kwh: null }, 474.76)).toBe(false); expect(corroborates({ reported: true, kwh: 474.76 }, 474.76)).toBe(true);
    expect(classifyRun([{ date: 'a', reported: true, kwh: 0 }, { date: 'b', reported: false, kwh: null }], 474.76)).toBe('carried_forward');
  });
  test('bisection finds the first corroborated day with logarithmic requests', async () => {
    const first = '2019-12-05'; const calls: string[] = [];
    const r = await localizeBoundary(async (d) => { calls.push(d); return d >= first; }, '2019-01-31', '2019-12-08');
    expect(r.boundary).toBe(first); expect(r.requests).toBeLessThanOrEqual(11); expect(calls.length).toBe(r.requests);
  });
  test('never exceeds the step cap', async () => { const r = await localizeBoundary(async (d) => d >= '2020-01-01', '2000-01-01', '2026-01-01', 5); expect(r.requests).toBeLessThanOrEqual(5); });
});
