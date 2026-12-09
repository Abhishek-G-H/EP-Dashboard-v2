import { Router } from 'express';
import type { Pool } from 'pg';
import { solarPool } from './db.ts';
import { classifyInverter, freshness, istDate, addDays } from './status.ts';

const f8 = (col: string) => `${col}::float8`;
const asObj = <T extends { metric: string }>(rows: T[]) => Object.fromEntries(rows.map((r) => [r.metric, r]));
const round = (n: number | null, dp = 2) => (n === null ? null : Math.round(n * 10 ** dp) / 10 ** dp);

/** Latest row per (entity, metric). `table` and `idCol` are internal constants, never user input. */
async function latest(pool: Pool, table: string, idCol: string, where = 'TRUE', params: unknown[] = []) {
  return (await pool.query(
    `SELECT DISTINCT ON (${idCol}, metric) ${idCol} AS id, metric, ${f8('value')} AS value, ${table === 'weather_telemetry' ? 'NULL::text' : 'value_text'} AS value_text, unit, quality, measured_at
       FROM solar.${table} WHERE ${where} ORDER BY ${idCol}, metric, measured_at DESC`, params)).rows;
}
const byId = (rows: any[]) => { const m = new Map<number, Record<string, any>>(); for (const r of rows) { (m.get(r.id) ?? m.set(r.id, {}).get(r.id)!)[r.metric] = r; } return m; };

export function solarRouter(pool: Pool = solarPool()): Router {
  const r = Router();
  const wrap = (fn: (req: any, res: any) => Promise<unknown>) => async (req: any, res: any) => {
    try { res.json(await fn(req, res)); } catch (e: any) { console.error('solar api:', e?.message); res.status(500).json({ error: 'Solar data service error' }); }
  };

  // ---------- shared loaders
  async function esenzSite() { return (await pool.query(`SELECT id, code, name, ${f8('installed_capacity_wp')} AS cap_wp, attributes FROM solar.sites WHERE vendor='esenz' ORDER BY id LIMIT 1`)).rows[0]; }
  async function studerDaily() {
    return (await pool.query(
      `SELECT s.code AS site, to_char(d.energy_date,'YYYY-MM-DD') AS date, d.metric, ${f8('d.value')} AS value, d.quality
         FROM solar.daily_energy d JOIN solar.systems y ON y.id=d.system_id JOIN solar.sites s ON s.id=y.site_id
        WHERE s.vendor='studer' ORDER BY s.code, d.energy_date`)).rows as { site: string; date: string; metric: string; value: number | null; quality: string }[];
  }
  async function studerSites() { return (await pool.query(`SELECT s.code, s.name, y.id AS system_id FROM solar.sites s JOIN solar.systems y ON y.site_id=s.id WHERE s.vendor='studer' ORDER BY s.code`)).rows; }

  // ---------- overview
  r.get('/overview', wrap(async () => {
    const now = new Date();
    const site = await esenzSite();
    const plant = site ? asObj(await latest(pool, 'plant_telemetry', 'site_id', 'site_id=$1', [site.id])) : {};
    const asOf: string | null = plant.power_live?.measured_at ?? null;
    const fr = freshness(asOf, now);
    const dgDate = asOf ? istDate(new Date(asOf)) : null;
    const daily = await studerDaily(); const studer = await studerSites();
    const solarRows = daily.filter((d) => d.metric === 'solar_generation' && d.value !== null);
    const latestDate = solarRows.reduce((m, d) => (d.date > m ? d.date : m), '');
    const onLatest = solarRows.filter((d) => d.date === latestDate);
    const month = latestDate.slice(0, 7);
    const monthStart = latestDate ? `${month}-01` : '';
    const expectedMonthDays = latestDate ? Number(latestDate.slice(8)) : 0;
    const perStation = studer.map((s) => { const rows = solarRows.filter((d) => d.site === s.code && d.date >= monthStart); return { site: s.code, kwh: round(rows.reduce((a, d) => a + (d.value ?? 0), 0)), days: rows.length }; });
    const studerMonth = { start: monthStart, end: latestDate, kwh: round(perStation.reduce((a, s) => a + (s.kwh ?? 0), 0)), expectedDaysPerStation: expectedMonthDays, partialStations: perStation.filter((s) => s.days < expectedMonthDays).map((s) => ({ site: s.site, days: s.days })) };
    const dgYesterdayDate = dgDate ? addDays(dgDate, -1) : null;
    const combinedPossible = dgYesterdayDate !== null && dgYesterdayDate === latestDate && plant.energy_yesterday?.value != null;
    const inverterSumKwh = (await pool.query(`SELECT sum(value)::float8 AS v FROM (SELECT DISTINCT ON (device_id) value FROM solar.inverter_telemetry WHERE metric='energy_month' ORDER BY device_id, measured_at DESC) x`)).rows[0].v;
    const eq = (await pool.query(`SELECT device_type, count(*)::int n FROM solar.devices GROUP BY 1`)).rows;
    const counts = { sites: (await pool.query('SELECT count(*)::int n FROM solar.sites')).rows[0].n, systems: (await pool.query('SELECT count(*)::int n FROM solar.systems')).rows[0].n,
      inverters: eq.find((x) => x.device_type === 'inverter')?.n ?? 0, strings: eq.find((x) => x.device_type === 'string')?.n ?? 0 };
    const inv = await inverterList();
    const dq = (await pool.query(`SELECT severity, count(*)::int n FROM solar.data_quality_records q JOIN solar.collection_runs c ON c.id=q.run_id WHERE c.status='succeeded' GROUP BY 1`)).rows;
    const studerCapture = (await pool.query(`SELECT max(source_captured_at) AS t FROM solar.collection_runs WHERE source='studer' AND status='succeeded'`)).rows[0].t;
    return {
      generatedAt: now.toISOString(), reportingTimezone: 'Asia/Kolkata',
      capacity: { knownKwp: site?.cap_wp ? site.cap_wp / 1000 : null, scope: 'Devangonthi plant only', studerSitesWithUnknownCapacity: studer.length,
        note: 'Studer installed capacity is not present in the captured data and is not estimated.' },
      devangonthi: site ? {
        asOf, liveKw: plant.power_live?.value ?? null, utilizationPct: plant.utilization_pct?.value ?? null,
        today: { date: dgDate, kwh: plant.energy_today?.value ?? null, partialDay: true },
        yesterday: { date: dgYesterdayDate, kwh: plant.energy_yesterday?.value ?? null },
        monthToDate: { month: dgDate?.slice(0, 7) ?? null, kwh: plant.energy_month?.value ?? null, quality: plant.energy_month?.quality ?? null, inverterSumKwh, throughDate: dgDate,
          note: plant.energy_month?.quality === 'suspect' ? 'Vendor plant month total does not match the sum of inverter month counters, and some inverter counters are below their own today value. Neither is trusted; no daily history was captured to settle it.' : null },
        yearToDate: { kwh: plant.energy_year?.value ?? null }, lifetimeKwh: plant.energy_total?.value ?? null,
        specificYieldToday: plant.specific_yield_today?.value ?? null,
      } : null,
      studer: { latestDataDate: latestDate || null, stationsExpected: studer.length, stationsReporting: onLatest.length,
        latestDay: { date: latestDate || null, kwh: round(onLatest.reduce((a, d) => a + (d.value ?? 0), 0)) }, monthToDate: studerMonth, yearToDate: null,
        note: 'Daily history in the captures covers only part of one month; annual generation is not available for Studer.' },
      // Same-day total only: both sources must cover the same calendar date, otherwise no combined number is produced.
      combinedYesterday: combinedPossible ? { date: latestDate, kwh: round((plant.energy_yesterday.value as number) + onLatest.reduce((a, d) => a + (d.value ?? 0), 0)), parts: { devangonthi: plant.energy_yesterday.value, studer: round(onLatest.reduce((a, d) => a + (d.value ?? 0), 0)) }, studerStationsReporting: `${onLatest.length}/${studer.length}` } : null,
      monitoredLocations: counts.sites, equipment: counts,
      freshness: { devangonthi: { latestMeasuredAt: asOf, ...fr, staleAfterMinutes: 30 }, studer: { latestDataDate: latestDate || null, capturedAt: studerCapture, daysBehind: latestDate ? Math.round((new Date(istDate(now) + 'T00:00:00Z').getTime() - new Date(latestDate + 'T00:00:00Z').getTime()) / 864e5) : null } },
      communication: { source: 'Inverter status + vendor non-communication list (Devangonthi only; Studer communication state is not in the captures)', inverters: inv.length,
        communicating: inv.filter((i) => i.state !== 'comm_failure').length, commFailure: inv.filter((i) => i.state === 'comm_failure').length },
      dataQuality: Object.fromEntries(dq.map((d) => [d.severity, d.n])),
    };
  }));

  // ---------- locations
  r.get('/sites', wrap(async () => {
    const now = new Date();
    const sites = (await pool.query(`SELECT s.id, s.code, s.name, s.vendor, s.kind, ${f8('s.installed_capacity_wp')} AS cap_wp FROM solar.sites s ORDER BY (s.vendor='esenz') DESC, s.code`)).rows;
    const daily = await studerDaily();
    const periods = (await pool.query(
      `SELECT s.code AS site, to_char(p.period_start,'YYYY-MM-DD') AS start, to_char(p.period_end,'YYYY-MM-DD') AS "end", p.metric, ${f8('p.value')} AS value, p.unit
         FROM solar.period_summaries p JOIN solar.systems y ON y.id=p.system_id JOIN solar.sites s ON s.id=y.site_id`)).rows;
    const runs = (await pool.query(`SELECT DISTINCT ON (site_id) site_id, c.source_captured_at FROM (SELECT DISTINCT site_id, run_id FROM (SELECT site_id, run_id FROM solar.plant_telemetry UNION ALL SELECT y.site_id, d.run_id FROM solar.daily_energy d JOIN solar.systems y ON y.id=d.system_id) u) x JOIN solar.collection_runs c ON c.id=x.run_id ORDER BY site_id, c.source_captured_at DESC`)).rows;
    const dq = (await pool.query(`SELECT site_id, rule_code, severity, message FROM solar.data_quality_records q JOIN solar.collection_runs c ON c.id=q.run_id WHERE c.status='succeeded' AND severity <> 'info' ORDER BY site_id, severity DESC`)).rows;
    const plantAll = await latest(pool, 'plant_telemetry', 'site_id');
    const plantBy = byId(plantAll);
    return sites.map((s) => {
      const flags = dq.filter((q) => q.site_id === s.id).map((q) => ({ rule: q.rule_code, severity: q.severity, message: q.message }));
      const capturedAt = runs.find((x) => x.site_id === s.id)?.source_captured_at ?? null;
      if (s.vendor === 'esenz') {
        const p = plantBy.get(s.id) ?? {};
        const asOf = p.power_live?.measured_at ?? null;
        return { code: s.code, name: s.name, vendor: s.vendor, kind: s.kind, capacityKwp: s.cap_wp ? s.cap_wp / 1000 : null, capturedAt, lastMeasuredAt: asOf, freshness: freshness(asOf, now),
          generation: { liveKw: p.power_live?.value ?? null, todayKwh: p.energy_today?.value ?? null, yesterdayKwh: p.energy_yesterday?.value ?? null, monthKwh: p.energy_month?.value ?? null, yearKwh: p.energy_year?.value ?? null },
          consumption: null, externalEnergy: null, solarCoveragePct: null, history: [], flags, status: flags.some((f) => f.severity === 'error') ? 'error' : flags.length ? 'warning' : 'ok' };
      }
      const rows = daily.filter((d) => d.site === s.code);
      const dates = [...new Set(rows.map((d) => d.date))].sort();
      const per = periods.filter((p) => p.site === s.code); const pv = (m: string) => per.find((p) => p.metric === m)?.value ?? null;
      const start = per[0]?.start ?? null, end = per[0]?.end ?? null;
      const expected = start && end ? Math.round((new Date(end).getTime() - new Date(start).getTime()) / 864e5) + 1 : null;
      const history = dates.map((date) => { const g = (m: string) => rows.find((d) => d.date === date && d.metric === m); return { date, solarKwh: g('solar_generation')?.value ?? null, consumptionKwh: g('consumption')?.value ?? null, externalKwh: g('external_energy')?.value ?? null, externalSuspect: g('external_energy')?.quality === 'suspect' }; });
      const last = history.at(-1);
      return { code: s.code, name: s.name, vendor: s.vendor, kind: s.kind, capacityKwp: null, capturedAt, lastMeasuredAt: dates.at(-1) ?? null, freshness: null,
        generation: { latestDay: last ? { date: last.date, kwh: last.solarKwh } : null, periodKwh: pv('period_solar_generation') },
        consumption: { latestDayKwh: last?.consumptionKwh ?? null, periodKwh: pv('period_consumption') },
        externalEnergy: { latestDayKwh: last?.externalKwh ?? null, periodKwh: pv('period_external_energy') },
        solarCoveragePct: pv('period_solar_coverage'), period: { start, end, expectedDays: expected, presentDays: dates.length, missingDays: expected === null ? null : expected - dates.length },
        history, flags, status: dates.length === 0 ? 'error' : flags.some((f) => f.severity === 'error') ? 'error' : (expected !== null && dates.length < expected) ? 'partial' : flags.length ? 'warning' : 'ok' };
    });
  }));

  // ---------- Devangonthi systems + intraday
  r.get('/devangonthi', wrap(async () => {
    const now = new Date(); const site = await esenzSite(); if (!site) return { systems: [], intraday: [], irradiance: [] };
    const systems = (await pool.query(`SELECT id, code, vendor_system_ref, ${f8('installed_capacity_wp')} AS cap_wp, to_char(commissioned_on,'YYYY-MM-DD') AS commissioned FROM solar.systems WHERE site_id=$1 ORDER BY (attributes->>'vendor_order')::int`, [site.id])).rows;
    const lat = byId(await latest(pool, 'system_telemetry', 'system_id', 'system_id = ANY($1)', [systems.map((s) => s.id)]));
    const series = (await pool.query(`SELECT system_id, measured_at, ${f8('value')} AS kw FROM solar.system_telemetry WHERE metric='power_ac' AND system_id = ANY($1) ORDER BY system_id, measured_at`, [systems.map((s) => s.id)])).rows;
    const irr = (await pool.query(`SELECT system_id, measured_at, ${f8('value')} AS w, quality FROM solar.weather_telemetry WHERE metric='irradiance_plane' AND site_id=$1 ORDER BY system_id NULLS FIRST, measured_at`, [site.id])).rows;
    const out = systems.map((s) => { const l = lat.get(s.id) ?? {}; const pw = series.filter((p) => p.system_id === s.id).at(-1);
      const kw = pw?.kw ?? null; const cap = s.cap_wp ? s.cap_wp / 1000 : null;
      return { code: s.code, vendorRef: s.vendor_system_ref, commissioned: s.commissioned, capacityKw: cap, powerKw: kw, powerAsOf: pw?.measured_at ?? null, freshness: freshness(pw?.measured_at ?? null, now),
        utilizationPct: kw !== null && cap ? round((kw / cap) * 100, 1) : null, energyTodayKwh: l.energy_today_reporting_inverters?.value ?? null,
        specificYieldToday: l.energy_today_reporting_inverters?.value != null && cap ? round(l.energy_today_reporting_inverters.value / cap, 2) : null,
        invertersTotal: l.inverters_total?.value ?? null, invertersReporting: l.inverters_reporting?.value ?? null, signalStrength: l.signal_strength?.value ?? null,
        energyTodayNote: 'Sum of inverters that are communicating; non-communicating inverters are excluded, not counted as zero.' }; });
    const codeBy = new Map(systems.map((s) => [s.id, s.code]));
    const intraday = systems.map((s) => ({ system: s.code, points: series.filter((p) => p.system_id === s.id).map((p) => ({ t: p.measured_at, kw: p.kw })) }));
    const irrGroups = new Map<string, { system: string; quality: Set<string>; points: { t: string; w: number | null; quality: string }[] }>();
    for (const p of irr) { const key = p.system_id ? codeBy.get(p.system_id)! : 'PLANT_STATION'; const g = irrGroups.get(key) ?? irrGroups.set(key, { system: key, quality: new Set(), points: [] }).get(key)!; g.quality.add(p.quality); g.points.push({ t: p.measured_at, w: p.w, quality: p.quality }); }
    const irradiance = [...irrGroups.values()].map((g) => ({ system: g.system, suspect: g.quality.has('suspect'), points: g.points }));
    const weather = asObj(await latest(pool, 'weather_telemetry', 'site_id', 'site_id=$1 AND system_id IS NULL', [site.id]));
    return { systems: out, intraday, irradiance, station: { irradianceWm2: weather.irradiance_plane?.value ?? null, panelTempC: weather.temperature_panel?.value ?? null, panelTempQuality: weather.temperature_panel?.quality ?? null, asOf: weather.irradiance_plane?.measured_at ?? null } };
  }));

  // ---------- inverters
  async function inverterList(systemCode?: string) {
    const now = new Date();
    const devs = (await pool.query(`SELECT d.id, d.vendor_device_ref AS ref, d.display_name AS name, ${f8('d.rated_capacity_w')} AS rated_w, y.code AS system FROM solar.devices d JOIN solar.systems y ON y.id=d.system_id WHERE d.device_type='inverter' AND ($1::text IS NULL OR y.code=$1) ORDER BY y.code, d.vendor_device_ref::int`, [systemCode ?? null])).rows;
    if (!devs.length) return [];
    const lat = byId(await latest(pool, 'inverter_telemetry', 'device_id', 'device_id = ANY($1)', [devs.map((d) => d.id)]));
    const faults = (await pool.query(`SELECT device_id, event_type, vendor_code, message, confirmation FROM solar.fault_events WHERE device_id = ANY($1)`, [devs.map((d) => d.id)])).rows;
    return devs.map((d) => {
      const l = lat.get(d.id) ?? {}; const fe = faults.filter((x) => x.device_id === d.id);
      const state = classifyInverter({ powerKw: l.power_ac?.value ?? null, powerQuality: l.power_ac?.quality ?? null, statusText: l.status?.value_text ?? null,
        hasAlarm: fe.some((x) => x.event_type === 'vendor_alarm'), hasUnrecognized: fe.some((x) => x.event_type === 'unrecognized_status') });
      const at = l.energy_today?.measured_at ?? l.power_ac?.measured_at ?? null; const fr = freshness(at, now);
      const ratedKw = d.rated_w ? d.rated_w / 1000 : null;
      const avail = Object.values(l).filter((m: any) => m.value !== null && m.metric !== 'status').map((m: any) => m.metric);
      return { id: d.id, system: d.system, ref: d.ref, name: d.name, ratedKw, powerKw: l.power_ac?.value ?? null, todayKwh: l.energy_today?.value ?? null,
        utilizationPct: l.power_ac?.value != null && ratedKw ? round((l.power_ac.value / ratedKw) * 100, 1) : null, performancePct: l.performance_pct?.value ?? null,
        measuredAt: at, ageMinutes: fr.ageMinutes, stale: fr.stale, state, statusText: l.status?.value_text || null,
        vendorEvents: fe.map((x) => ({ type: x.event_type, code: x.vendor_code, message: x.message, confirmation: x.confirmation })),
        confirmedFault: fe.some((x) => x.confirmation === 'confirmed'),
        availableMeasurements: [...new Set(avail)], unavailableMeasurements: ['phase power', 'phase voltage', 'phase current', 'frequency', 'power factor'] };
    });
  }
  r.get('/inverters', wrap(async (req) => {
    const list = await inverterList(typeof req.query.system === 'string' ? req.query.system : undefined);
    return { inverters: list, summary: { total: list.length, ...Object.fromEntries(['producing', 'zero_output', 'missing', 'comm_failure', 'vendor_alarm', 'unrecognized_status'].map((s) => [s, list.filter((i) => i.state === s).length])), confirmedFaults: list.filter((i) => i.confirmedFault).length,
      note: 'Vendor alarms and communication errors are reported, not confirmed. confirmedFaults counts only events a person has marked confirmed.' } };
  }));
  r.get('/inverters/:id/series', wrap(async (req) => {
    const id = Number(req.params.id); if (!Number.isInteger(id)) return { points: [] };
    return { points: (await pool.query(`SELECT measured_at AS t, ${f8('value')} AS kw, quality FROM solar.inverter_telemetry WHERE device_id=$1 AND metric='power_ac' ORDER BY measured_at`, [id])).rows };
  }));

  // ---------- strings (grouped by system; inverter assignment unverified)
  r.get('/strings', wrap(async (req) => {
    const system = typeof req.query.system === 'string' ? req.query.system : null;
    const devs = (await pool.query(`SELECT d.id, d.vendor_device_ref AS ref, d.display_name AS name, d.attributes, y.code AS system FROM solar.devices d JOIN solar.systems y ON y.id=d.system_id WHERE d.device_type='string' AND ($1::text IS NULL OR y.code=$1) ORDER BY y.code, d.vendor_device_ref::int`, [system])).rows;
    const lat = byId(await latest(pool, 'string_telemetry', 'device_id', 'device_id = ANY($1)', [devs.map((d) => d.id)]));
    const strings = devs.map((d) => { const l = lat.get(d.id) ?? {}; const v = l.reported_value;
      return { system: d.system, ref: d.ref, name: d.name, value: v?.value ?? null, unit: v?.unit ?? null, percent: l.reported_percent?.value ?? null, measuredAt: v?.measured_at ?? null,
        quality: v?.quality ?? 'missing', zeroReading: v?.value === 0, paraId: d.attributes?.para_id ?? null, vendorInverterNumber: d.attributes?.vendor_inverter_number ?? null, inverterAssignment: d.attributes?.inverter_assignment ?? 'unverified' }; });
    const groups = [...new Set(strings.map((s) => s.system))].map((sy) => { const g = strings.filter((s) => s.system === sy); const nz = g.filter((s) => s.value !== null && s.value > 0);
      return { system: sy, total: g.length, zeroReadings: g.filter((s) => s.zeroReading).length, missing: g.filter((s) => s.value === null).length, meanNonZero: nz.length ? round(nz.reduce((a, s) => a + (s.value as number), 0) / nz.length, 1) : null }; });
    return { strings, groups, note: 'Values are shown as the vendor reports them (unit and percent). Electrical meaning and inverter assignment are not verified, so strings are grouped by system only.' };
  }));

  // ---------- data quality + collection health
  r.get('/quality', wrap(async () => {
    const records = (await pool.query(
      `SELECT q.rule_code AS rule, q.severity, q.message, q.subject_key AS subject, q.details, s.code AS site, y.code AS system, c.source
         FROM solar.data_quality_records q JOIN solar.collection_runs c ON c.id=q.run_id LEFT JOIN solar.sites s ON s.id=q.site_id LEFT JOIN solar.systems y ON y.id=q.system_id
        WHERE c.status='succeeded' ORDER BY CASE q.severity WHEN 'error' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END, s.code, q.rule_code`)).rows;
    const faults = (await pool.query(
      `SELECT f.event_type AS type, f.vendor_code AS code, f.message, f.confirmation, f.last_observed_at AS "observedAt", y.code AS system, d.display_name AS device
         FROM solar.fault_events f LEFT JOIN solar.systems y ON y.id=f.system_id LEFT JOIN solar.devices d ON d.id=f.device_id ORDER BY f.last_observed_at DESC, y.code`)).rows;
    return { records, faults };
  }));
  r.get('/health', wrap(async () => {
    const now = new Date();
    const runs = (await pool.query(`SELECT id, source, mode, source_label AS label, source_captured_at AS "capturedAt", capture_time_basis AS basis, status, import_count AS "importCount", last_imported_at AS "lastImportedAt", error FROM solar.collection_runs ORDER BY id`)).rows;
    return { database: 'ok', mode: 'manual import only; no scheduled polling', serverTime: now.toISOString(), runs: runs.map((x) => ({ ...x, ageMinutes: x.capturedAt ? Math.round((now.getTime() - new Date(x.capturedAt).getTime()) / 60000) : null })),
      summary: { succeeded: runs.filter((x) => x.status === 'succeeded').length, failed: runs.filter((x) => x.status === 'failed').length } };
  }));
  return r;
}
