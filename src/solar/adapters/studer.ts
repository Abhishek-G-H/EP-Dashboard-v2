import { emptyBatch, num, round, type NormalizedBatch } from '../types.ts';

/** Studer portal installation ids per station (same mapping the existing /api/studer/solar route uses; not secret). */
export const STUDER_STATIONS: Record<string, string> = {
  'SV-01': '15545', 'SV-02': '15578', 'SV-03': '15540', 'SV-04': '14099', 'SV-05': '15581',
  'SV-06': '15534', 'SV-07': '15538', 'SV-08': '15543', 'SV-09': '12712', 'SV-10': '14114',
};

const METRIC_BY_REF: Record<string, 'solar_generation' | 'consumption' | 'external_energy'> = {
  EnergyPv: 'solar_generation', EnergyACout: 'consumption', EnergyACin: 'external_energy',
};
const dmy = (s: string) => { const m = s.match(/(\d{2})\/(\d{2})\/(\d{4})/g); return m?.map((x) => `${x.slice(6)}-${x.slice(3, 5)}-${x.slice(0, 2)}`) ?? []; };
const eachDay = (a: string, b: string) => { const out: string[] = []; for (let d = new Date(a + 'T00:00:00Z'); d <= new Date(b + 'T00:00:00Z'); d = new Date(d.getTime() + 864e5)) out.push(d.toISOString().slice(0, 10)); return out; };

/**
 * Parse one /api/studer/solar response body for one station. The station is NOT inside the payload, so the caller supplies it.
 * `sessionCookie` (and anything else outside `data`) is deliberately never read.
 */
export function parseStuderResponse(body: any, station: string, sourceLabel: string): NormalizedBatch {
  if (!STUDER_STATIONS[station]) throw new Error(`Unknown Studer station ${station}`);
  const d = body?.data;
  if (!d || !Array.isArray(d.dailySeries)) throw new Error(`Studer payload for ${station} has no data.dailySeries`);
  const capturedAt = d.timestamp ? new Date(d.timestamp) : null;
  const b = emptyBatch('studer', sourceLabel, capturedAt, 'data.timestamp (UTC, set by the app when it fetched the portal)');
  const sysCode = `${station}-SYS`;
  b.sites.push({ code: station, name: station, vendor: 'studer', kind: 'distributed_station', vendorSiteRef: STUDER_STATIONS[station], capacityWp: null, capacitySource: null, attributes: { installation_id: STUDER_STATIONS[station] } });
  b.systems.push({ siteCode: station, code: sysCode, name: `${station} Studer installation`, vendorSystemRef: STUDER_STATIONS[station], capacityWp: null, capacitySource: null, commissionedOn: null, attributes: {} });
  b.quality.push({ siteCode: station, systemCode: sysCode, rule: 'capacity_not_captured', severity: 'info', subject: station, message: 'Installed capacity is not present in the Studer captures; it is left unknown, not zero.', details: {} });

  const [start, end] = dmy(String(d.dateRangeText ?? ''));
  if (!start || !end) throw new Error(`Cannot parse date range "${d.dateRangeText}" for ${station}`);
  const expectedDays = eachDay(start, end);

  const present = new Set<string>();
  const perMetricSum: Record<string, number> = {};
  const negativeExternal: { date: string; value: number }[] = [];
  for (const s of d.dailySeries) {
    const metric = METRIC_BY_REF[s.userRef];
    if (!metric) continue;
    if (s.unit !== 'kWh') throw new Error(`Unexpected unit "${s.unit}" for ${s.userRef} at ${station}`);
    for (const p of s.points ?? []) {
      const date = String(p.x).slice(0, 10);
      const value = num(p.y);
      present.add(date);
      const suspect = metric === 'external_energy' && value !== null && value < 0;
      if (suspect) negativeExternal.push({ date, value: value! });
      if (value !== null) perMetricSum[metric] = round((perMetricSum[metric] ?? 0) + value, 4);
      b.daily.push({ systemCode: sysCode, date, metric, value, unit: 'kWh', quality: value === null ? 'missing' : suspect ? 'suspect' : 'good' });
    }
  }

  const missingDays = expectedDays.filter((x) => !present.has(x));
  const aggregates: [string, unknown, string][] = [
    ['period_solar_generation', d.eAllSolar, 'kWh'], ['period_consumption', d.eAllConsumer, 'kWh'],
    ['period_external_energy', d.eAllSrcConsumed, 'kWh'], ['period_solar_coverage', d.solarCoveragePercent, '%'],
  ];
  for (const [metric, v, unit] of aggregates) {
    const value = num(v);
    b.periods.push({ systemCode: sysCode, start, end, metric, value, unit, quality: value === null ? 'missing' : 'good' });
  }

  if (missingDays.length) b.quality.push({ siteCode: station, systemCode: sysCode, rule: 'missing_days', severity: 'warning', subject: `${start}..${end}`,
    message: `${missingDays.length} of ${expectedDays.length} days have no daily records; period totals cover only the ${present.size} present days.`, details: { missingDays, presentDays: [...present].sort(), vendorDaysText: d.daysText } });
  if (negativeExternal.length) b.quality.push({ siteCode: station, systemCode: sysCode, rule: 'external_energy_negative', severity: 'warning', subject: station,
    message: 'Negative external (grid/genset) energy retained exactly as reported; it is not clamped or corrected.', details: { days: negativeExternal } });

  const cov = num(d.solarCoveragePercent), load = num(d.eAllConsumer), ext = num(d.eAllSrcConsumed);
  if (cov !== null && load && ext !== null) {
    const recomputed = Math.floor(((load - ext) / load) * 100);
    b.quality.push({ siteCode: station, systemCode: sysCode, rule: 'coverage_recomputation', severity: recomputed === cov ? 'info' : 'warning', subject: station,
      message: recomputed === cov ? 'Vendor solar coverage equals floor((consumption − external) / consumption).' : 'Vendor solar coverage does not match floor((consumption − external) / consumption).', details: { vendor: cov, recomputed } });
    if (cov > 100) b.quality.push({ siteCode: station, systemCode: sysCode, rule: 'coverage_above_100', severity: 'warning', subject: station,
      message: `Vendor coverage is ${cov}% (>100%). Under the vendor formula this follows from negative external energy; value kept as reported.`, details: { vendor: cov, external_kwh: ext, consumption_kwh: load } });
  }
  const recon: [string, string, unknown][] = [['solar_generation', 'period_solar_generation', d.eAllSolar], ['consumption', 'period_consumption', d.eAllConsumer], ['external_energy', 'period_external_energy', d.eAllSrcConsumed]];
  for (const [m, pm, agg] of recon) {
    const a = num(agg); const s = perMetricSum[m];
    if (a !== null && s !== undefined && Math.abs(a - s) > 0.05) b.quality.push({ siteCode: station, systemCode: sysCode, rule: 'period_sum_mismatch', severity: 'warning', subject: pm,
      message: `Sum of daily ${m} (${s}) differs from vendor period total (${a}).`, details: { dailySum: s, vendorTotal: a } });
  }
  return b;
}
