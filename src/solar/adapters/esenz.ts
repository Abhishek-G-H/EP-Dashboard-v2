import { emptyBatch, num, round, type NormalizedBatch, type Obs, type Quality } from '../types.ts';

const IST_OFFSET_MS = 330 * 60 * 1000;
/** eSenz timestamps are plant-local wall clock; evidence for IST is checked in parseEsenz (timezone_assumption). */
const istToUtc = (y: number, mo: number, d: number, h: number, mi: number, s = 0) => new Date(Date.UTC(y, mo - 1, d, h, mi, s) - IST_OFFSET_MS);

function parseLastUpdated(entry: string): { sys: string; at: Date } | null {
  const m = entry.match(/SYS_ID:\s*(\d+),\s*(\d+)\/(\d+)\/(\d+)\s+(\d+):(\d+):(\d+)\s*(AM|PM)/i);
  if (!m) return null;
  let h = Number(m[5]) % 12; if (m[8].toUpperCase() === 'PM') h += 12;
  return { sys: m[1], at: istToUtc(Number(m[4]), Number(m[2]), Number(m[3]), h, Number(m[6]), Number(m[7])) };
}

export interface ParsedStatus { comm: boolean; alarms: { code: string; message: string }[]; unrecognized: string[] }
/** STATUS looks like "", "Communication Error", "65535,", "553 | String 6 abnormal alarm,". */
export function parseStatus(raw: string): ParsedStatus {
  const out: ParsedStatus = { comm: false, alarms: [], unrecognized: [] };
  for (const part of String(raw ?? '').split(',').map((x) => x.trim()).filter(Boolean)) {
    const alarm = part.match(/^(\d+)\s*\|\s*(.+)$/);
    if (/communication/i.test(part)) out.comm = true;
    else if (alarm) out.alarms.push({ code: alarm[1], message: alarm[2] });
    else if (/^\d+$/.test(part)) out.unrecognized.push(part);
  }
  return out;
}

const sys = (id: string | number) => `DEV-${id}`;
const kw = (w: unknown) => { const n = num(w); return n === null ? null : round(n / 1000); };

export function parseEsenz(dash: any, graph: any, sourceLabel: string, capturedAt: Date | null, captureBasis: string): NormalizedBatch {
  const b = emptyBatch('esenz', sourceLabel, capturedAt, captureBasis);
  const siteCode = 'DEVANGONTHI';
  const inverters: any[] = dash?.INDIVDIUAL_INVERTER_DATA_SOLAR;
  const strings: any[] = dash?.STRING_INFO;
  if (!Array.isArray(inverters) || !Array.isArray(strings) || !Array.isArray(dash?.SYS_ID)) throw new Error('eSenz dashboard payload missing expected structures');

  // ---- timestamps per system (IST wall clock -> UTC)
  const lastUpdated = new Map<string, Date>();
  for (const e of dash.LAST_UPDATED ?? []) { const p = parseLastUpdated(String(e)); if (p) lastUpdated.set(p.sys, p.at); }
  const maxUpdated = new Date(Math.max(...[...lastUpdated.values()].map((d) => d.getTime())));
  const commissioned = new Map<string, string>();
  for (const e of dash.DATE_COMMISSIONING ?? []) { const m = String(e).match(/SYS_ID:\s*(\d+),\s*(\d{4}-\d{2}-\d{2})/); if (m) commissioned.set(m[1], m[2]); }

  // ---- registry: site, systems, inverters, strings
  const sysIds: string[] = dash.SYS_ID.map(String);
  const invBySys = new Map<string, any[]>();
  for (const i of inverters) { const k = String(i.HEADER); (invBySys.get(k) ?? invBySys.set(k, []).get(k)!).push(i); }
  const invCapSum = inverters.reduce((a, i) => a + (num(i.CAPACITY) ?? 0), 0);
  b.sites.push({ code: siteCode, name: 'Devangonthi', vendor: 'esenz', kind: 'central_plant', vendorSiteRef: String(dash.M_ID),
    capacityWp: num(dash.SOLAR_CAPACITY), capacitySource: 'eSenz SOLAR_CAPACITY (vendor-declared)',
    attributes: { vendor_name: dash.NAME, city: dash.CITY, state: dash.STATE, country: dash.COUNTRY, total_systems: dash.TOTAL_SYS, amc_id: dash.AMC_ID, pyranometer_present: dash.PYRO_PRESENT === 1 } });
  sysIds.forEach((id, idx) => {
    const cap = (invBySys.get(id) ?? []).reduce((a, i) => a + (num(i.CAPACITY) ?? 0), 0);
    b.systems.push({ siteCode, code: sys(id), name: `Solar System ${id}`, vendorSystemRef: id, capacityWp: cap || null,
      capacitySource: 'sum of this system\'s inverter CAPACITY (derived)', commissionedOn: commissioned.get(id) ?? null, attributes: { vendor_order: idx + 1 } });
  });
  for (const i of inverters) b.devices.push({ systemCode: sys(i.HEADER), type: 'inverter', ref: String(i.ID), displayName: String(i.INVERTER_NAME),
    ratedW: num(i.CAPACITY), attributes: { vendor_name: i.INVERTER_NAME, model: i.MODEL === '-' ? null : i.MODEL, serial: i.SERIAL_NUMBER || null } });
  for (const s of strings) b.devices.push({ systemCode: sys(s.ESENZ_ID), type: 'string', ref: String(s.STRING_ID), displayName: String(s.LEGEND_ID), ratedW: null,
    attributes: { para_id: s.PARA_ID, vendor_capacity_id: s.CAPACITY_ID, vendor_inverter_number: s.INVERTER_NUMBER, inverter_assignment: 'unverified', orientation: s.ORIENTATION, tilt: s.TILT } });

  // ---- cross-checks that tie the registry to the captured records
  b.quality.push({ siteCode, rule: 'inventory_counts', severity: 'info', subject: siteCode, message: `${sysIds.length} systems, ${inverters.length} inverter records, ${strings.length} string records parsed.`, details: { systems: sysIds.length, inverters: inverters.length, strings: strings.length } });
  let monthMismatch = false;
  for (const [metric, plantKey, invKey] of [['today', 'SOLAR_ENERGY_TODAY_TOTAL', 'ENERGY_TODAY'], ['yesterday', 'SOLAR_ENERGY_YESTERDAY_TOTAL', 'ENERGY_YESTERDAY'], ['month', 'SOLAR_ENERGY_THIS_MONTH', 'ENERGY_THIS_MONTH'], ['year', 'SOLAR_ENERGY_THIS_YEAR', 'ENERGY_THIS_YEAR'], ['total', 'SOLAR_TOTAL_ENERGY_LIVE', 'ENERGY_TOTAL']] as const) {
    const plantWh = num(dash[plantKey]); const invWh = inverters.reduce((a, i) => a + (num(i[invKey]) ?? 0), 0);
    if (plantWh === null) continue;
    const bad = Math.abs(plantWh - invWh) > Math.max(1000, plantWh * 0.001);
    if (metric === 'month') monthMismatch = bad;
    b.quality.push({ siteCode, rule: `plant_vs_inverter_energy_${metric}`, severity: bad ? 'warning' : 'info', subject: siteCode,
      message: bad ? `Vendor plant energy-${metric} (${round(plantWh / 1000, 1)} kWh) does not match the sum of inverter values (${round(invWh / 1000, 1)} kWh). Both are kept as reported.` : `Vendor plant energy-${metric} equals the sum of inverter values.`,
      details: { plant_wh: plantWh, inverter_sum_wh: invWh, ratio: invWh ? round(plantWh / invWh, 3) : null } });
  }
  const declared = num(dash.SOLAR_CAPACITY);
  if (declared !== null && declared !== invCapSum) b.quality.push({ siteCode, rule: 'capacity_reconciliation', severity: 'warning', subject: siteCode,
    message: `Vendor plant capacity (${declared / 1000} kWp) differs from the sum of inverter capacities (${invCapSum / 1000} kW). The ${round((declared - invCapSum) / 1000, 1)} kW difference is unexplained in the capture.`, details: { declared_w: declared, inverter_sum_w: invCapSum } });
  const ist = capturedAt ? Math.abs(maxUpdated.getTime() - capturedAt.getTime()) : null;
  b.quality.push({ siteCode, rule: 'timezone_assumption', severity: ist !== null && ist > 15 * 60e3 ? 'warning' : 'info', subject: siteCode,
    message: 'eSenz timestamps carry no timezone; they are interpreted as Asia/Kolkata. Evidence: newest LAST_UPDATED vs capture time.', details: { newest_last_updated_utc: maxUpdated.toISOString(), captured_at_utc: capturedAt?.toISOString() ?? null, delta_seconds: ist === null ? null : Math.round(ist / 1000) } });

  // ---- plant telemetry (site totals)
  const P = (metric: string, value: number | null, unit: string, quality: Quality = 'good') => b.plant.push({ siteCode, metric, measuredAt: maxUpdated, value, unit, quality: value === null ? 'missing' : quality });
  P('power_live', kw(dash.SOLAR_TOTAL_POWER_LIVE), 'kW');
  for (const [m, k] of [['energy_today', 'SOLAR_ENERGY_TODAY_TOTAL'], ['energy_yesterday', 'SOLAR_ENERGY_YESTERDAY_TOTAL'], ['energy_month', 'SOLAR_ENERGY_THIS_MONTH'], ['energy_year', 'SOLAR_ENERGY_THIS_YEAR'], ['energy_total', 'SOLAR_TOTAL_ENERGY_LIVE']] as const)
    P(m, kw(dash[k]), 'kWh', m === 'energy_month' && monthMismatch ? 'suspect' : 'good');
  P('utilization_pct', num(dash.SOLAR_TOTAL_POWER_LIVE_PERCENT), '%');
  P('cuf_today_pct', num(dash.CUF_TODAY), '%');
  P('specific_yield_today', num(dash.GF_TODAY), 'kWh/kWp');
  P('specific_yield_yesterday', num(dash.GF_YESTERDAY), 'kWh/kWp');

  // ---- per-inverter live values + faults
  const nonComm = new Set<string>();
  for (const e of dash.NON_COMM_ALERT_MESSAGE ?? []) { const m = String(e).match(/SYS ID:\s*(\d+),\s*N-Comm Device:\s*(\S+)/); if (m) nonComm.add(`${m[1]}|${m[2]}`); }
  const sysAgg = new Map<string, { sum: number; reporting: number; total: number }>();
  const commErrorKeys = new Set<string>();
  let electricalUnavailable = 0;
  for (const i of inverters) {
    const id = String(i.HEADER), ref = String(i.ID), at = lastUpdated.get(id) ?? maxUpdated;
    const st = parseStatus(i.STATUS);
    const agg = sysAgg.get(id) ?? sysAgg.set(id, { sum: 0, reporting: 0, total: 0 }).get(id)!;
    agg.total++;
    // Not communicating: instantaneous values and today/yesterday are vendor zeros, not measurements -> NULL.
    // Cumulative counters (month/year/total) are kept as last-known values, flagged stale.
    const V = (metric: string, v: number | null, unit: string, cumulative = false) => b.inverter.push({ systemCode: sys(id), ref, metric, measuredAt: at,
      value: st.comm && !cumulative ? null : v, unit, quality: st.comm ? (cumulative ? (v === null ? 'missing' : 'stale') : 'comm_error') : v === null ? 'missing' : 'good' });
    const monthWh = num(i.ENERGY_THIS_MONTH), todayWh = num(i.ENERGY_TODAY);
    V('power_ac', kw(i.POWER), 'kW'); V('energy_today', kw(i.ENERGY_TODAY), 'kWh'); V('energy_yesterday', kw(i.ENERGY_YESTERDAY), 'kWh');
    V('energy_month', kw(i.ENERGY_THIS_MONTH), 'kWh', true); V('energy_year', kw(i.ENERGY_THIS_YEAR), 'kWh', true); V('energy_total', kw(i.ENERGY_TOTAL), 'kWh', true);
    if (!st.comm && monthWh !== null && todayWh !== null && monthWh < todayWh) {
      b.inverter[b.inverter.length - 3].quality = 'suspect'; // the energy_month row just pushed
      b.quality.push({ siteCode, systemCode: sys(id), deviceRef: { type: 'inverter', ref }, rule: 'energy_month_below_today', severity: 'warning', subject: `${id}/${ref}`,
        message: `${i.INVERTER_NAME}: month-to-date (${monthWh} Wh) is below today's energy (${todayWh} Wh), which is impossible; the month counter is flagged suspect.`, details: { month_wh: monthWh, today_wh: todayWh } });
    }
    V('utilization_pct', num(i.POWER_PERCENT), '%'); V('performance_pct', num(i.INVERTER_PERFORMANCE_PERCENT), '%'); V('cuf_pct', num(i.CUF), '%');
    b.inverter.push({ systemCode: sys(id), ref, metric: 'status', measuredAt: at, value: null, valueText: String(i.STATUS ?? ''), unit: 'text', quality: 'good' });
    if (st.comm) {
      commErrorKeys.add(`${id}|${i.INVERTER_NAME}`);
      b.quality.push({ siteCode, systemCode: sys(id), deviceRef: { type: 'inverter', ref }, rule: 'comm_error_vendor_zeros', severity: 'warning', subject: `${id}/${ref}`,
        message: `${i.INVERTER_NAME} reports Communication Error. Its vendor zero readings are stored as missing (NULL), not as zero generation.`, details: { vendor_power_w: i.POWER, vendor_energy_today_wh: i.ENERGY_TODAY, vendor_utilization_pct: i.POWER_PERCENT } });
      b.faults.push({ siteCode, systemCode: sys(id), deviceRef: ref, type: 'communication_error', code: '', message: `${i.INVERTER_NAME}: Communication Error`, observedAt: at });
    } else {
      agg.reporting++; agg.sum += num(i.ENERGY_TODAY) ?? 0;
    }
    for (const a of st.alarms) b.faults.push({ siteCode, systemCode: sys(id), deviceRef: ref, type: 'vendor_alarm', code: a.code, message: `${i.INVERTER_NAME}: ${a.message}`, observedAt: at });
    for (const c of st.unrecognized) b.faults.push({ siteCode, systemCode: sys(id), deviceRef: ref, type: 'unrecognized_status', code: c, message: `${i.INVERTER_NAME}: status code ${c} (meaning not documented in the capture)`, observedAt: at });
    if (['POWER_PH1', 'VOLTS_PH1', 'AMPS_PH1'].every((k) => num(i[k]) === null)) electricalUnavailable++;
  }
  b.quality.push({ siteCode, rule: 'electrical_measurements_unavailable', severity: 'info', subject: siteCode,
    message: `${electricalUnavailable} of ${inverters.length} inverters report no per-phase power/voltage/current ('-'). AVG_FREQ/AVG_PF read 0 and are not trusted, so no electrical measurements are stored.`, details: { inverters_without_phase_data: electricalUnavailable } });

  // vendor non-communication list vs inverter statuses
  for (const key of nonComm) b.quality.push({ siteCode, rule: 'noncomm_list_crosscheck', severity: commErrorKeys.has(key) ? 'info' : 'warning', subject: key,
    message: commErrorKeys.has(key) ? `Vendor non-communication list entry ${key} agrees with the inverter's own status.` : `Vendor non-communication list entry ${key} has no matching Communication Error status.`, details: {} });
  for (const key of commErrorKeys) if (!nonComm.has(key)) b.quality.push({ siteCode, rule: 'noncomm_list_crosscheck', severity: 'warning', subject: key, message: `Inverter ${key} reports Communication Error but is absent from the vendor non-communication list.`, details: {} });
  P('devices_non_communicating', nonComm.size, 'count');

  // ---- per-system telemetry
  for (const id of sysIds) {
    const at = lastUpdated.get(id) ?? maxUpdated, a = sysAgg.get(id);
    const S = (metric: string, value: number | null, unit: string) => b.system.push({ systemCode: sys(id), metric, measuredAt: at, value, unit, quality: value === null ? 'missing' : 'good' });
    if (a) { S('energy_today_reporting_inverters', round(a.sum / 1000), 'kWh'); S('inverters_reporting', a.reporting, 'count'); S('inverters_total', a.total, 'count'); }
    S('signal_strength', num(dash.SIGNAL_STRENGTH?.[sysIds.indexOf(id)]), 'vendor_scale');
  }

  // ---- strings (system-level; the inverter assignment is not verified)
  const zeroBySys: Record<string, { zero: number; total: number }> = {};
  for (const s of strings) {
    const id = String(s.ESENZ_ID), at = lastUpdated.get(id) ?? maxUpdated;
    const unit = String(s.VALUE_DISPLAY ?? '').trim().split(/\s+/).pop() || 'unknown';
    const v = num(s.VALUE);
    b.string.push({ systemCode: sys(id), ref: String(s.STRING_ID), metric: 'reported_value', measuredAt: at, value: v, unit, quality: v === null ? 'missing' : 'good' });
    b.string.push({ systemCode: sys(id), ref: String(s.STRING_ID), metric: 'reported_percent', measuredAt: at, value: num(s.PERCENT), unit: '%', quality: num(s.PERCENT) === null ? 'missing' : 'good' });
    const z = zeroBySys[id] ?? (zeroBySys[id] = { zero: 0, total: 0 }); z.total++; if (v === 0) z.zero++;
  }
  for (const [id, z] of Object.entries(zeroBySys)) b.quality.push({ siteCode, systemCode: sys(id), rule: 'string_zero_readings', severity: 'info', subject: id,
    message: `${z.zero} of ${z.total} string records read 0 mA. A zero reading is stored as reported; it is not by itself a diagnosed fault.`, details: z });
  b.quality.push({ siteCode, rule: 'string_semantics_unverified', severity: 'info', subject: siteCode,
    message: 'Strings are stored as vendor-reported value + unit (mA) and percent. Their electrical meaning and their inverter assignment (every record carries INVERTER_NUMBER 0) are not verified, so strings are grouped by system only.', details: {} });

  // ---- intraday graph series
  const graphSystems: any[] = graph?.SYSTEMS ?? [];
  for (const gs of graphSystems) {
    const id = String(gs.SYS_ID), g = gs.GRAPHS?.[0];
    if (!g || !String(gs.DATE).match(/^\d{4}-\d{2}-\d{2}$/)) continue;
    const [y, mo, d] = String(gs.DATE).split('-').map(Number);
    const ts: Date[] = (g.TIMESTAMPS as string[]).map((t) => istToUtc(y, mo, d, Number(t.slice(0, 2)), Number(t.slice(3, 5))));
    ts.forEach((t, k) => b.system.push({ systemCode: sys(id), metric: 'power_ac', measuredAt: t, value: num(g.TOTAL?.[k]), unit: graph.SYSTEMS[0].UNITS?.POWER ?? 'kW', quality: num(g.TOTAL?.[k]) === null ? 'missing' : 'good' }));
    for (const dev of g.DEVICES ?? []) {
      const reg = (invBySys.get(id) ?? []).find((i) => String(i.ID) === String(dev.ID));
      if (!reg || reg.INVERTER_NAME !== dev.NAME) { b.quality.push({ siteCode, systemCode: sys(id), rule: 'graph_device_mapping', severity: 'error', subject: `${id}/${dev.ID}`, message: `Graph device ${dev.NAME}#${dev.ID} does not match the inverter record.`, details: {} }); continue; }
      const comm = parseStatus(reg.STATUS).comm;
      (dev.POWER as unknown[]).forEach((p, k) => b.inverter.push({ systemCode: sys(id), ref: String(dev.ID), metric: 'power_ac', measuredAt: ts[k], value: comm ? null : num(p), unit: 'kW', quality: comm ? 'comm_error' : num(p) === null ? 'missing' : 'good' }));
    }
    const lastTotal = num(g.TOTAL?.at(-1)), liveSum = (invBySys.get(id) ?? []).reduce((a, i) => a + (num(i.POWER) ?? 0), 0) / 1000;
    b.quality.push({ siteCode, systemCode: sys(id), rule: 'graph_vs_live_power', severity: lastTotal !== null && Math.abs(lastTotal - liveSum) > 0.5 ? 'warning' : 'info', subject: id,
      message: 'Last intraday system power point compared with the sum of live inverter power.', details: { graph_last_kw: lastTotal, live_inverter_sum_kw: round(liveSum, 3), points: ts.length } });
    // irregular spacing is expected (5 and 10 minute gaps); timestamps are used as-is, never regenerated from an interval.
    if (Array.isArray(g.IRR)) {
      const vals = (g.IRR as unknown[]).map(num);
      const nonZero = new Set(vals.filter((v) => v !== null && v !== 0));
      const stuck = nonZero.size === 1 && vals.filter((v) => v !== null && v !== 0).length >= 10 ? [...nonZero][0] : null;
      if (stuck !== null) b.quality.push({ siteCode, systemCode: sys(id), rule: 'irradiance_constant_value', severity: 'warning', subject: id,
        message: `Irradiance series sits at a single value (${stuck} W/m²) for ${vals.filter((v) => v === stuck).length} points; flagged suspect, not used as a plant irradiance reference.`, details: { value: stuck } });
      vals.forEach((v, k) => b.weather.push({ siteCode, systemCode: sys(id), metric: 'irradiance_plane', measuredAt: ts[k], value: v, unit: graph.SYSTEMS[0].UNITS?.IRR ?? 'W/m2', quality: v === null ? 'missing' : v === stuck ? 'suspect' : 'good' }));
    } else b.quality.push({ siteCode, systemCode: sys(id), rule: 'irradiance_series_absent', severity: 'info', subject: id, message: 'This system\'s graph carries no irradiance series.', details: {} });
  }

  // ---- site weather station
  const w = dash.WEATHER_STATION_INFO;
  if (w?.ENABLE === 'YES') {
    const irr = w.IRRADIATION_PLANE_ENABLE === 'YES' ? num(w.IRRADIATION_PLANE_VALUE) : null;
    if (irr !== null) b.weather.push({ siteCode, systemCode: null, metric: 'irradiance_plane', measuredAt: maxUpdated, value: irr, unit: 'W/m2', quality: 'good' });
    const t = w.TEMPERATURE_PANEL_ENABLE === 'YES' ? num(w.TEMPERATURE_PANEL_VALUE) : null;
    if (t !== null) {
      const implausible = t < 0 && (irr ?? 0) > 200;
      b.weather.push({ siteCode, systemCode: null, metric: 'temperature_panel', measuredAt: maxUpdated, value: t, unit: 'degC', quality: implausible ? 'implausible' : 'good' });
      if (implausible) b.quality.push({ siteCode, rule: 'panel_temperature_implausible', severity: 'warning', subject: siteCode,
        message: `Weather station reports panel temperature ${t} °C while plane irradiance is ${irr} W/m². Kept as reported, flagged implausible.`, details: { temperature_panel: t, irradiance_plane: irr } });
    }
    for (const m of ['TEMPERATURE_AMBIENT', 'HUMIDITY', 'WIND_SPEED'] as const) if (w[`${m}_ENABLE`] !== 'YES')
      b.quality.push({ siteCode, rule: 'weather_channel_disabled', severity: 'info', subject: m, message: `${m} channel is disabled at the weather station; no value exists.`, details: {} });
  }
  return b;
}
