import { describe, test, expect } from 'bun:test';
import { parseStuderResponse, STUDER_STATIONS } from '../../src/solar/adapters/studer.ts';
import { parseStatus } from '../../src/solar/adapters/esenz.ts';
import { num } from '../../src/solar/types.ts';
import { haveFixtures, studerBatches, summary, esenzBatch } from './fixtures.ts';

describe.skipIf(!haveFixtures)('Studer adapter (real captures)', () => {
  const all = studerBatches();
  const by = (s: string) => all.find((x) => x.station === s)!.batch;

  test('all ten stations parse, each as one site + one system, and match station-summary', () => {
    expect(all.map((a) => a.station)).toEqual(Object.keys(STUDER_STATIONS));
    for (const a of all) {
      expect(a.batch.sites).toHaveLength(1); expect(a.batch.systems).toHaveLength(1); expect(a.batch.periods).toHaveLength(4);
      const ref = summary().find((s) => s.station === a.station)!;
      expect(a.batch.periods.find((p) => p.metric === 'period_solar_generation')!.value).toBe(ref.solar);
    }
  });
  test('SV-04 is partial: 4 of 8 days, with the missing days named', () => {
    expect(by('SV-04').daily).toHaveLength(12);
    const q = by('SV-04').quality.find((x) => x.rule === 'missing_days')!;
    expect(q.severity).toBe('warning');
    expect((q.details as any).missingDays).toEqual(['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    for (const a of all.filter((x) => x.station !== 'SV-04')) { expect(a.batch.daily).toHaveLength(24); expect(a.batch.quality.some((x) => x.rule === 'missing_days')).toBe(false); }
  });
  test('coverage above 100% and negative external energy are preserved and flagged, not corrected', () => {
    for (const [s, v] of [['SV-05', 113], ['SV-07', 101]] as const) {
      expect(by(s).quality.some((x) => x.rule === 'coverage_above_100')).toBe(true);
      expect(by(s).periods.find((p) => p.metric === 'period_solar_coverage')!.value).toBe(v);
    }
    const ext = by('SV-05').daily.filter((d) => d.metric === 'external_energy');
    expect(ext.some((d) => (d.value ?? 0) < 0 && d.quality === 'suspect')).toBe(true);
    expect(Math.round(ext.reduce((a, d) => a + (d.value ?? 0), 0) * 100) / 100).toBe(-18.17);
    expect(by('SV-02').quality.some((x) => x.rule === 'coverage_above_100')).toBe(false);
  });
  test('vendor coverage formula holds for every station; daily sums equal vendor period totals', () => {
    for (const a of all) {
      expect(a.batch.quality.find((x) => x.rule === 'coverage_recomputation')!.severity).toBe('info');
      expect(a.batch.quality.some((x) => x.rule === 'period_sum_mismatch')).toBe(false);
    }
  });
  test('session credentials never reach the normalized output', () => {
    for (const a of all) { const s = JSON.stringify(a.batch); expect(s).not.toMatch(/sessionCookie|ASPXAUTH|ARRAffinity|ASP\.NET_SessionId/); }
  });
  test('unknown stations are rejected and capacity stays unknown (null, never 0)', () => {
    expect(() => parseStuderResponse(all[0].body, 'SV-99', 'x')).toThrow();
    for (const a of all) expect(a.batch.sites[0].capacityWp).toBeNull();
  });
});

describe.skipIf(!haveFixtures)('eSenz adapter (real capture)', () => {
  const b = esenzBatch();
  const inv = (sys: string, ref: string) => b.inverter.filter((x) => x.systemCode === sys && x.ref === ref);

  test('registry: 1 site, 6 systems, 22 inverters + 233 strings; display names are not unique', () => {
    expect(b.sites).toHaveLength(1); expect(b.sites[0].capacityWp).toBe(1515200); expect(b.systems).toHaveLength(6);
    const inverters = b.devices.filter((d) => d.type === 'inverter'), strings = b.devices.filter((d) => d.type === 'string');
    expect(inverters).toHaveLength(22); expect(strings).toHaveLength(233); expect(b.devices).toHaveLength(255);
    expect(new Set(inverters.map((d) => `${d.systemCode}|${d.ref}`)).size).toBe(22);
    expect(inverters.filter((d) => d.displayName === 'INV14').map((d) => d.systemCode).sort()).toEqual(['DEV-1760', 'DEV-1810']);
  });
  test('vendor events are attributed to the right equipment', () => {
    const f = b.faults.map((x) => `${x.type}:${x.systemCode}:${x.code}`).sort();
    expect(f).toEqual([
      'communication_error:DEV-1810:', 'communication_error:DEV-1813:',
      'unrecognized_status:DEV-1813:65535', 'unrecognized_status:DEV-1813:65535',
      'vendor_alarm:DEV-1760:553', 'vendor_alarm:DEV-1760:553']);
    const comm = b.faults.filter((x) => x.type === 'communication_error');
    const names = comm.map((x) => b.devices.find((d) => d.systemCode === x.systemCode && d.ref === x.deviceRef)!.displayName).sort();
    expect(names).toEqual(['INV14', 'INV7']);
  });
  test('a missing measurement is never stored as zero', () => {
    for (const k of ['power_ac', 'energy_today', 'energy_yesterday', 'utilization_pct']) for (const [s, r] of [['DEV-1813', '0'], ['DEV-1810', '1']] as const)
      for (const o of inv(s, r).filter((x) => x.metric === k)) { expect(o.value).toBeNull(); expect(o.quality).toBe('comm_error'); }
    for (const o of [...inv('DEV-1813', '0'), ...inv('DEV-1810', '1')].filter((x) => x.metric === 'energy_year' || x.metric === 'energy_total')) { expect(o.value).not.toBeNull(); expect(o.quality).toBe('stale'); }
    for (const o of [...b.plant, ...b.system, ...b.inverter, ...b.string, ...b.weather]) if (o.quality === 'missing' || o.quality === 'comm_error') expect(o.value).toBeNull();
  });
  test('timestamps: IST wall clock converts to UTC; graph timestamps are used as given (irregular gaps)', () => {
    expect(b.system.some((o) => o.systemCode === 'DEV-1813' && o.measuredAt.toISOString() === '2026-12-09T06:35:12.000Z')).toBe(true);
    const p = b.system.filter((o) => o.systemCode === 'DEV-1816' && o.metric === 'power_ac').sort((a, c) => +a.measuredAt - +c.measuredAt);
    expect(p).toHaveLength(60); expect(p[0].measuredAt.toISOString()).toBe('2026-12-09T00:30:00.000Z');
    const gaps = new Set(p.slice(1).map((o, i) => (+o.measuredAt - +p[i].measuredAt) / 60000));
    expect([...gaps].every((g) => g === 5 || g === 10)).toBe(true);
  });
  test('irradiance: constant series are suspect, the real pyranometer series is not, absent where absent', () => {
    const irr = (s: string) => b.weather.filter((w) => w.systemCode === s && w.metric === 'irradiance_plane');
    for (const s of ['DEV-1816', 'DEV-1778', 'DEV-1810']) { const stuck = irr(s).filter((w) => w.value === 119.2); expect(stuck.length).toBeGreaterThan(10); expect(stuck.every((w) => w.quality === 'suspect')).toBe(true); }
    expect(Math.max(...irr('DEV-1813').map((w) => w.value ?? 0))).toBe(1062.6); expect(irr('DEV-1813').every((w) => w.quality === 'good')).toBe(true);
    expect(irr('DEV-1760')).toHaveLength(0); expect(irr('DEV-1798')).toHaveLength(0);
    const site = b.weather.filter((w) => w.systemCode === null);
    expect(site.find((w) => w.metric === 'temperature_panel')).toMatchObject({ value: -10, quality: 'implausible' });
    expect(site.find((w) => w.metric === 'irradiance_plane')!.value).toBe(879);
  });
  test('vendor month total disagrees with inverter sums and is flagged; the other four reconcile', () => {
    expect(b.plant.find((p) => p.metric === 'energy_month')!.quality).toBe('suspect');
    const sev = (m: string) => b.quality.find((q) => q.rule === `plant_vs_inverter_energy_${m}`)!.severity;
    expect(sev('month')).toBe('warning'); for (const m of ['today', 'yesterday', 'year', 'total']) expect(sev(m)).toBe('info');
    expect(b.quality.filter((q) => q.rule === 'energy_month_below_today').map((q) => q.subject).sort()).toEqual(['1810/0', '1810/2']);
  });
  test('strings are grouped by system with an unverified inverter assignment; vendor secrets are not kept', () => {
    const strings = b.devices.filter((d) => d.type === 'string');
    expect(strings.every((d) => d.attributes.inverter_assignment === 'unverified')).toBe(true);
    expect(b.string.every((s) => s.metric !== 'reported_value' || s.unit === 'mA')).toBe(true);
    expect(JSON.stringify(b)).not.toMatch(/IDENTIFIER_STRING|M_KEY|122piesdevanagunthi/);
  });
  test('parseStatus', () => {
    expect(parseStatus('')).toEqual({ comm: false, alarms: [], unrecognized: [] });
    expect(parseStatus('Communication Error').comm).toBe(true);
    expect(parseStatus('65535,').unrecognized).toEqual(['65535']);
    expect(parseStatus('553 | String 6 abnormal alarm,').alarms).toEqual([{ code: '553', message: 'String 6 abnormal alarm' }]);
  });
  test('num() treats blanks and dashes as missing, not zero', () => {
    expect(num('')).toBeNull(); expect(num('-')).toBeNull(); expect(num(null)).toBeNull(); expect(num('0')).toBe(0); expect(num('1,234.5')).toBe(1234.5);
  });
});
