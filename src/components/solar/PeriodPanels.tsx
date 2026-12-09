import React, { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarRange, Camera, Info } from 'lucide-react';
import { toDMY, useFilters, useHistoryQuery } from '../../lib/solarFilters';
import { Card, Chip, ErrorBox, Loading, Missing, Stat, Td, Th, chartTip, nf } from './ui';
import { PeriodChart, type ChartSeries } from './PeriodChart';

const rangeUrl = (codes: string[]) => (f: { from: string; to: string }) => (codes.length ? `/range?sites=${encodeURIComponent(codes.join(','))}&from=${f.from}&to=${f.to}` : null);
const seriesUrl = (codes: string[], metric: string) => (f: { from: string; to: string; resolution: string }) => (codes.length ? `/series?sites=${encodeURIComponent(codes.join(','))}&from=${f.from}&to=${f.to}&resolution=${f.resolution}&metric=${metric}` : null);
export const useRange = (codes: string[]) => useHistoryQuery<any>(rangeUrl(codes), [codes.join(',')]);
export const useSeries = (codes: string[], metric: string) => useHistoryQuery<any>(seriesUrl(codes, metric), [codes.join(','), metric]);

export const PeriodHeader = ({ title }: { title: string }) => {
  const { applied } = useFilters();
  return <div className="flex flex-wrap items-center gap-2" data-testid="period-header"><CalendarRange className="w-4 h-4 text-amber-400" /><h2 className="text-sm font-black text-white">{title}</h2><Chip tone="info">Historical period · {toDMY(applied.from)} → {toDMY(applied.to)}</Chip></div>;
};
/** Separates captured "latest" values from the selected period so a snapshot is never read as history. */
export const SnapshotLabel = ({ note }: { note?: string }) => (
  <div className="flex flex-wrap items-center gap-2 pt-2" data-testid="snapshot-label"><Camera className="w-4 h-4 text-slate-400" /><h2 className="text-sm font-black text-slate-300">Latest Snapshot</h2><Chip tone="mute">Not the selected period</Chip>{note && <span className="text-[11px] text-slate-500">{note}</span>}</div>
);
export const Unavailable = ({ what, why }: { what: string; why: string }) => (
  <div className="rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-2.5 text-[11px] text-slate-400 flex items-start gap-2" data-testid="unavailable"><Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-500" /><span><b className="text-slate-300">{what}: unavailable for this period.</b> {why}</span></div>
);
const dayChip = (present: number, expected: number) => <Chip tone={expected === 0 ? 'mute' : present >= expected ? 'ok' : present === 0 ? 'bad' : 'warn'} title="Days with a valid stored value / days expected in the selected range (up to yesterday)">{present}/{expected} days</Chip>;
const RangeNote = ({ d }: { d: any }) => (d.note ? <div className="text-[11px] text-amber-300/90">{d.note}</div> : null);

// ---------------------------------------------------------------- fleet (Overview)
export function FleetPeriod() {
  const { scope } = useFilters();
  const q = useRange(scope);
  if (q.error) return <ErrorBox error={q.error} retry={() => location.reload()} />;
  if (!q.data) return <Loading what="period summary" />;
  const d = q.data, plants = d.sites.filter((s: any) => s.vendor === 'esenz'), bess = d.sites.filter((s: any) => s.vendor === 'studer');
  return (
    <div className="space-y-3" data-testid="fleet-period">
      <PeriodHeader title="Fleet generation for the selected period" /><RangeNote d={d} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Solar plants · generation" value={d.plants?.totalKwh != null ? nf(d.plants.totalKwh, 0) : <Missing />} unit={d.plants?.totalKwh != null ? 'kWh' : undefined} sub={`${plants.length} plant${plants.length === 1 ? '' : 's'} selected`} />
        <Stat label="BESS Solar · generation" value={d.bess?.generationKwh != null ? nf(d.bess.generationKwh, 0) : <Missing />} unit={d.bess?.generationKwh != null ? 'kWh' : undefined} sub={d.bess ? `${d.bess.stationsWithData}/${d.bess.stations} stations with data` : 'no BESS station selected'} />
        <Stat label="BESS Solar · consumption" value={d.bess?.consumptionKwh != null ? nf(d.bess.consumptionKwh, 0) : <Missing />} unit={d.bess?.consumptionKwh != null ? 'kWh' : undefined} sub={d.bess ? `External energy ${nf(d.bess.externalKwh, 0)} kWh` : undefined} />
        <Stat label="BESS solar coverage" value={d.bess?.coveragePct != null ? nf(d.bess.coveragePct, 1) : <Missing why="No station-day has both consumption and external energy" />} unit={d.bess?.coveragePct != null ? '%' : undefined} sub="Pooled over station-days: (consumption − external) ÷ consumption" />
      </div>
      <Card title="Locations in the selected period" className="overflow-hidden"><div className="-m-4 overflow-x-auto"><table className="w-full min-w-[820px]">
        <thead className="bg-slate-950/40"><tr><Th>Location</Th><Th>Type</Th><Th right>Generation kWh</Th><Th right>Avg / day kWh</Th><Th right>Consumption kWh</Th><Th right>Coverage</Th><Th>Reporting days</Th></tr></thead>
        <tbody className="divide-y divide-slate-800/70">{[...plants, ...bess].map((s: any) => { const v = s.summary; const es = s.vendor === 'esenz'; return (
          <tr key={s.code}><Td><b className="text-white">{s.code}</b><div className="text-[10px] text-slate-500">{s.name}</div></Td><Td>{es ? 'Solar plant' : 'BESS Solar'}</Td>
            <Td right>{(es ? v.totalKwh : v.generationKwh) != null ? nf(es ? v.totalKwh : v.generationKwh, 1) : <Missing />}</Td>
            <Td right>{(es ? v.avgDailyKwh : v.avgDailyGenerationKwh) != null ? nf(es ? v.avgDailyKwh : v.avgDailyGenerationKwh, 1) : <Missing />}</Td>
            <Td right>{es ? <span className="text-slate-600">n/a</span> : v.consumptionKwh != null ? nf(v.consumptionKwh, 1) : <Missing />}</Td>
            <Td right>{es ? <span className="text-slate-600">n/a</span> : v.coverage.pct != null ? `${nf(v.coverage.pct, 1)}%` : <Missing />}</Td>
            <Td>{dayChip(es ? v.daysWithAnyData : v.presentDays, v.expectedDays)}{es && v.incompleteDays > 0 && <span className="ml-1 text-[10px] text-amber-300">{v.incompleteDays} incomplete</span>}</Td></tr>); })}</tbody></table></div></Card>
    </div>
  );
}

// ---------------------------------------------------------------- one solar plant
export function PlantPeriodPanel({ plant }: { plant: string }) {
  const codes = useMemo(() => [plant], [plant]);
  const q = useRange(codes), s = useSeries(codes, 'generation');
  if (q.error) return <ErrorBox error={q.error} retry={() => location.reload()} />;
  if (!q.data) return <Loading what="plant history" />;
  const site = q.data.sites[0], v = site.summary, cov = site.coverage;
  const chart: ChartSeries[] = s.data ? s.data.series.map((x: any) => ({ key: x.site, name: `${x.site} energy`, points: x.points })) : [];
  return (
    <div className="space-y-3" data-testid="plant-period">
      <PeriodHeader title={`${site.name} · generation`} /><RangeNote d={q.data} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Total generation" value={v.totalKwh != null ? nf(v.totalKwh, 0) : <Missing />} unit={v.totalKwh != null ? 'kWh' : undefined} sub={`${v.daysWithAnyData} of ${v.expectedDays} days have data`} tone={v.missingDays.length ? 'warn' : undefined} />
        <Stat label="Average daily generation" value={v.avgDailyKwh != null ? nf(v.avgDailyKwh, 1) : <Missing />} unit={v.avgDailyKwh != null ? 'kWh/day' : undefined} sub={`Over ${v.completeDays} complete day${v.completeDays === 1 ? '' : 's'} (every system reported)${v.incompleteDays ? ` · ${v.incompleteDays} incomplete day(s) excluded` : ''}`} />
        <Stat label="Peak daily generation" value={v.peakDaily ? nf(v.peakDaily.kwh, 1) : <Missing />} unit={v.peakDaily ? 'kWh' : undefined} sub={v.peakDaily ? toDMY(v.peakDaily.date) : 'no complete day'} />
        {v.specificYield ? <Stat label="Specific yield" value={nf(v.specificYield.kwhPerKwp, 1)} unit="kWh/kWp" sub={<>{nf(v.specificYield.avgDailyKwhPerKwp, 2)} kWh/kWp/day on {nf(v.specificYield.capacityKwp, 1)} kWp{!v.specificYield.capacityVerified && <span className="block text-amber-300">Capacity unverified: {site.openCapacityFindings} system(s) differ from the vendor report. See Data quality.</span>}</>} tone={v.specificYield.capacityVerified ? undefined : 'warn'} />
          : <Stat label="Specific yield" value={<Missing why="Installed capacity is not known for this plant or no complete day exists" />} sub="Needs known installed capacity and at least one complete day" />}
      </div>
      <Card title={<span>Generation trend</span>} right={s.data?.resolution && <Chip tone="info" title={s.data.resolution.auto ? 'Chosen automatically from the length of the range' : 'Chosen by you'}>{s.data.resolution.effective} resolution{s.data.resolution.auto ? ' (auto)' : ''}</Chip>}>
        {s.error ? <div className="text-xs text-rose-300">{s.error}</div> : !s.data ? <Loading what="trend" /> : (<>
          {s.data.resolution?.note && <div className="mb-2 text-[11px] text-amber-300/90">{s.data.resolution.note}</div>}
          <PeriodChart series={chart} resolution={s.data.resolution?.effective} height={256} />
          <div className="mt-1 text-[10px] text-slate-500">One unit (kWh), one axis, dates aligned to {toDMY(q.data.from)} → {toDMY(q.data.to)}. Gaps are real gaps, never zero. Hollow dot = incomplete period.</div></>)}
      </Card>
      <div className="grid lg:grid-cols-2 gap-3">
        <Card title="System-wise generation"><div className="grid md:grid-cols-2 gap-3 items-center">
          <div className="h-44"><ResponsiveContainer width="100%" height="100%"><BarChart data={v.systems.map((x: any) => ({ system: x.system.replace(/^[A-Z]{3}-/, ''), kwh: x.totalKwh }))} margin={{ left: 0, right: 8, top: 8 }}><CartesianGrid stroke="var(--chart-grid)" vertical={false} /><XAxis dataKey="system" stroke="var(--chart-axis)" fontSize={10} /><YAxis stroke="var(--chart-axis)" fontSize={10} width={80} tickFormatter={(x) => nf(x, 0)} /><Tooltip {...chartTip} formatter={(x: any) => (x == null ? 'no data' : `${nf(x, 1)} kWh`)} /><Bar dataKey="kwh" name="Energy (kWh)" fill="#f59e0b" radius={[2, 2, 0, 0]} /></BarChart></ResponsiveContainer></div>
          <table className="w-full"><thead><tr><Th>System</Th><Th right>kWh</Th><Th right>Days</Th></tr></thead><tbody>{v.systems.map((x: any) => <tr key={x.system} className="border-t border-slate-800"><Td>{x.system}</Td><Td right>{x.totalKwh != null ? nf(x.totalKwh, 1) : <Missing />}</Td><Td right>{x.days}</Td></tr>)}</tbody></table></div></Card>
        <div className="space-y-3">
          <Unavailable what="Inverter-wise generation" why="Per-inverter daily energy (E.INV_n) is returned by the vendor report but is not stored yet; only system totals are." />
          <Unavailable what="Historical weather and irradiation" why="The daily report returns 0 for irradiation and performance ratio for this plant, so no weather measurement exists to show." />
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2.5 text-[11px] text-slate-400" data-testid="plant-coverage"><b className="text-slate-200">Historical data coverage:</b> {cov.stored} stored · {cov.missing} missing · {cov.confirmedAbsent} vendor-absent or carried-forward of {cov.expected + cov.confirmedAbsent} system-days{cov.coveragePct != null && <> · {cov.coveragePct}% of expected</>}. Manage on the Historical tab.</div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- BESS Solar stations
export function BessPeriodPanel() {
  const { scope, sites } = useFilters();
  const codes = useMemo(() => scope.filter((c) => sites.find((s) => s.code === c)?.vendor === 'studer'), [scope, sites]);
  const q = useRange(codes), g = useSeries(codes, 'generation'), c = useSeries(codes, 'consumption');
  if (codes.length === 0) return <div className="space-y-3"><PeriodHeader title="BESS Solar for the selected period" /><Unavailable what="BESS Solar" why="No BESS station is part of the current location selection. Choose All locations or BESS Solar." /></div>;
  if (q.error) return <ErrorBox error={q.error} retry={() => location.reload()} />;
  if (!q.data) return <Loading what="BESS history" />;
  const d = q.data, b = d.bess, st = d.sites;
  const fleet = (res: any): ChartSeries['points'] => { // one line per measure: stations summed per bucket; a bucket with no station value stays a gap
    if (!res) return []; const m = new Map<string, { sum: number | null; inc: boolean }>();
    for (const s of res.series) for (const p of s.points) { const r = m.get(p.start) ?? { sum: null, inc: false }; if (p.kwh !== null) r.sum = (r.sum ?? 0) + p.kwh; r.inc ||= !!(p.partial || p.calendarPartial); m.set(p.start, r); }
    return [...m.entries()].sort((a, z) => (a[0] < z[0] ? -1 : 1)).map(([start, r]) => ({ start, kwh: r.sum === null ? null : Math.round(r.sum * 100) / 100, partial: r.inc }));
  };
  const chart: ChartSeries[] = g.data && c.data ? [{ key: 'gen', name: 'Solar generation', color: '#f59e0b', points: fleet(g.data) }, { key: 'con', name: 'Consumption', color: '#6366f1', points: fleet(c.data) }] : [];
  const withData = st.filter((s: any) => s.summary.presentDays > 0).length;
  return (
    <div className="space-y-3" data-testid="bess-period">
      <PeriodHeader title="BESS Solar for the selected period" /><RangeNote d={d} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Total solar generation" value={b?.generationKwh != null ? nf(b.generationKwh, 1) : <Missing />} unit={b?.generationKwh != null ? 'kWh' : undefined} sub={`${b?.stationsWithData ?? 0}/${codes.length} stations with data`} />
        <Stat label="Total consumption" value={b?.consumptionKwh != null ? nf(b.consumptionKwh, 1) : <Missing />} unit={b?.consumptionKwh != null ? 'kWh' : undefined} />
        <Stat label="External energy" value={b?.externalKwh != null ? nf(b.externalKwh, 1) : <Missing />} unit={b?.externalKwh != null ? 'kWh' : undefined} sub={(b?.externalKwh ?? 0) < 0 ? 'Negative, as reported by the vendor' : 'Grid / genset, as reported'} tone={(b?.externalKwh ?? 0) < 0 ? 'warn' : undefined} />
        <Stat label="Solar coverage" value={b?.coveragePct != null ? nf(b.coveragePct, 1) : <Missing />} unit={b?.coveragePct != null ? '%' : undefined} sub="(consumption − external) ÷ consumption, pooled over the same station-days" />
        <Stat label="Average daily generation" value={b?.generationKwh != null && withData ? nf(st.reduce((a: number, s: any) => a + (s.summary.generationKwh ?? 0), 0) / Math.max(1, st.reduce((a: number, s: any) => a + s.summary.daysWith.generation, 0)), 1) : <Missing />} unit="kWh / station-day" sub="Total generation ÷ station-days that have a generation value" />
        <Stat label="Reporting days" value={b ? <>{b.presentStationDays}<span className="text-slate-500 text-base"> / {b.expectedStationDays}</span></> : <Missing />} sub="Valid station-days ÷ expected station-days in the range" tone={b && b.presentStationDays < b.expectedStationDays ? 'warn' : undefined} />
      </div>
      <Card title="Daily generation and consumption" right={g.data?.resolution && <Chip tone="info">{g.data.resolution.effective} resolution{g.data.resolution.auto ? ' (auto)' : ''}</Chip>}>
        {!g.data || !c.data ? <Loading what="trend" /> : (<>{g.data.resolution?.note && <div className="mb-2 text-[11px] text-amber-300/90">{g.data.resolution.note}</div>}<PeriodChart series={chart} resolution={g.data.resolution?.effective} height={240} />
          <div className="mt-1 text-[10px] text-slate-500">Selected stations summed per period; a period where no station reported is a gap. Hollow dot = incomplete period (a station missing days, or the period is cut by the selected dates).</div></>)}
      </Card>
      <Card title="Station comparison" className="overflow-hidden"><div className="-m-4 overflow-x-auto"><table className="w-full min-w-[860px]" data-testid="bess-period-table">
        <thead className="bg-slate-950/40"><tr><Th>Station</Th><Th right>Generation kWh</Th><Th right>Avg / day</Th><Th right>Consumption kWh</Th><Th right>External kWh</Th><Th right>Solar coverage</Th><Th>Reporting days</Th></tr></thead>
        <tbody className="divide-y divide-slate-800/70">{st.map((s: any) => { const v = s.summary; return (
          <tr key={s.code}><Td><b className="text-white">{s.code}</b><div className="text-[10px] text-slate-500">{s.name}</div></Td>
            <Td right>{v.generationKwh != null ? nf(v.generationKwh, 2) : <Missing />}</Td><Td right>{v.avgDailyGenerationKwh != null ? nf(v.avgDailyGenerationKwh, 2) : <Missing />}</Td>
            <Td right>{v.consumptionKwh != null ? nf(v.consumptionKwh, 2) : <Missing />}</Td>
            <Td right>{v.externalKwh != null ? <span className={v.externalKwh < 0 ? 'text-amber-300' : ''}>{nf(v.externalKwh, 2)}{v.externalKwh < 0 ? ' (negative, as reported)' : ''}</span> : <Missing />}</Td>
            <Td right>{v.coverage.pct != null ? <span className={v.coverage.pct > 100 ? 'text-amber-300 font-bold' : ''}>{nf(v.coverage.pct, 1)}%{v.coverage.pct > 100 && <div className="text-[10px] font-normal">above 100%, as reported</div>}</span> : <Missing />}</Td>
            <Td>{dayChip(v.presentDays, v.expectedDays)}{v.missingDays.length > 0 && v.missingDays.length <= 6 && <div className="text-[10px] text-slate-500 mt-0.5">missing {v.missingDays.map(toDMY).join(', ')}</div>}</Td></tr>); })}</tbody></table></div></Card>
      <Unavailable what="Battery-specific measurements" why="State of charge, state of health and battery power are not part of the Studer history that is retrieved, so none is shown or estimated." />
    </div>
  );
}
