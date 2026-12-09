import { describe, expect, test } from 'bun:test';
import { HistoryError, bucketsBetween, daysInBucket, istRangeToUtc, missingRanges, normalizeEsenzDaily, parseDMY, resolveResolution, splitChunks, toDMY, validateRange } from '../../src/solar/historyCore.ts';

describe('dates', () => {
  test('DD/MM/YYYY parses real dates only', () => {
    expect(parseDMY('09/12/2026')).toBe('2026-12-09');
    expect(parseDMY('31/02/2026')).toBeNull(); expect(parseDMY('2026-12-09')).toBeNull(); expect(parseDMY('9/12/2026')).toBeNull();
    expect(toDMY('2019-01-31')).toBe('31/01/2019');
  });
  test('range validation rejects, never silently changes', () => {
    expect(validateRange('2026-12-01', '2026-12-08', '2026-12-09').days).toBe(8);
    for (const [f, t, code] of [['2026-12-09', '2026-12-01', 'RANGE_ORDER'], ['2026-12-01', '2026-12-10', 'FUTURE_RANGE'], ['2000-01-01', '2026-12-08', 'RANGE_TOO_LARGE'], ['x', '2026-12-08', 'BAD_FROM']] as const)
      expect(() => validateRange(f, t, '2026-12-09')).toThrow(HistoryError), expect((() => { try { validateRange(f, t, '2026-12-09'); } catch (e: any) { return e.code; } })()).toBe(code);
  });
  test('inclusive IST dates become a half-open UTC interval [start 00:00 IST, end+1d 00:00 IST)', () => {
    const r = istRangeToUtc('2026-12-01', '2026-12-01');
    expect(r.start).toBe('2026-11-30T18:30:00.000Z'); expect(r.endExclusive).toBe('2026-12-01T18:30:00.000Z');
  });
});

describe('adaptive resolution', () => {
  test.each([[1, 'day', true], [5, 'day', true], [30, 'day', false], [200, 'week', false], [800, 'month', false], [3000, 'year', false]] as const)('%i days -> %s (coarsened %s)', (d, eff, coarse) => {
    const p = resolveResolution(d); expect(p.effective).toBe(eff); expect(p.coarsened).toBe(coarse);
  });
  test('a finer-than-stored request is coarsened to daily with a note, never fabricated', () => {
    const p = resolveResolution(3); expect(p.requested).toBe('hour'); expect(p.effective).toBe('day'); expect(p.note).toMatch(/nothing finer is estimated/);
  });
  test('manual override is honoured when supported', () => { expect(resolveResolution(400, 'month').effective).toBe('month'); expect(resolveResolution(400, 'auto').auto).toBe(true); });
});

describe('buckets and gaps', () => {
  test('weekly buckets start on Monday; partial edge buckets count only in-range days', () => {
    const b = bucketsBetween('2026-12-02', '2026-12-16', 'week'); expect(b[0]).toBe('2026-11-30');
    expect(daysInBucket('2026-11-30', 'week', '2026-12-02', '2026-12-16')).toBe(5);
  });
  test('missing = no stored value AND no completed vendor attempt (vendor-absent days are not missing)', () => {
    const days = [['2026-12-01', true, false], ['2026-12-02', false, false], ['2026-12-03', false, false], ['2026-12-04', false, true], ['2026-12-05', false, false]].map(([day, stored, attempted]) => ({ day: day as string, stored: stored as boolean, attempted: attempted as boolean }));
    expect(missingRanges(days)).toEqual([{ from: '2026-12-02', to: '2026-12-03', days: 2 }, { from: '2026-12-05', to: '2026-12-05', days: 1 }]);
  });
  test('chunks are bounded and contiguous', () => {
    const c = splitChunks('2026-01-01', '2026-03-10', 31); expect(c[0]).toEqual({ from: '2026-01-01', to: '2026-01-31' }); expect(c.at(-1)!.to).toBe('2026-03-10'); expect(c.length).toBe(3);
  });
});

describe('eSenz normalisation', () => {
  const row = (d: string, e: unknown, cap: unknown = '100') => ({ DATE: d, 'E.TODAY (kWh)': e, 'CAPACITY (kW)': cap });
  test('blank is NULL/missing (never 0); 0 is kept but suspect; negative/over-capacity implausible; today dropped', () => {
    const { values, dropped } = normalizeEsenzDaily([row('01-12-2026', ''), row('02-12-2026', '0'), row('03-12-2026', '-4'), row('04-12-2026', '99999'), row('05-12-2026', '456.7'), row('09-12-2026', '10')], '2026-12-08');
    expect(values.map((v) => [v.value, v.quality])).toEqual([[null, 'missing'], [0, 'suspect'], [-4, 'implausible'], [99999, 'implausible'], [456.7, 'good']]);
    expect(dropped.some((d) => d.date === '2026-12-09')).toBe(true);
  });
  test('malformed dates are dropped with a reason, duplicates keep the last row', () => {
    const { values, dropped } = normalizeEsenzDaily([row('31-02-2026', '1'), row('01-12-2026', '5'), row('01-12-2026', '6')], '2026-12-08');
    expect(values).toHaveLength(1); expect(values[0].value).toBe(6); expect(dropped.length).toBe(2);
  });
});
