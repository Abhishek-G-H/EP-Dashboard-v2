import React, { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity, Cpu, Factory, History, LayoutDashboard, RefreshCw, ShieldCheck, Sun, Zap } from 'lucide-react';
import { AgeChip, Card, Chip, ErrorBox, Loading, Missing, Stat, Td, Th, chartTip, fmtDate, fmtTime, nf, useSolar, type Tone } from './ui';
import { PlantView } from './PlantView';
import { DistributedView } from './DistributedView';
import { InverterView } from './InverterView';
import { StringView } from './StringView';
import { QualityView } from './QualityView';
import { HistoricalView } from './HistoricalView';
import { SolarFilterProvider, useFilters } from '../../lib/solarFilters';
import { SharedFilterBar } from './SharedFilterBar';
import { BessPeriodPanel, FleetPeriod, PlantPeriodPanel, SnapshotLabel, Unavailable, PeriodHeader } from './PeriodPanels';
import { IntegrityCard } from './IntegrityCard';

type View = 'overview' | 'plants' | 'distributed' | 'history' | 'inverters' | 'strings' | 'quality';
const TABS: { id: View; label: string; icon: React.ReactNode }[] = [
  { id: 'overview', label: 'Fleet overview', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
  { id: 'plants', label: 'Solar plants', icon: <Factory className="w-3.5 h-3.5" /> },
  { id: 'distributed', label: 'BESS Solar', icon: <Zap className="w-3.5 h-3.5" /> },
  { id: 'history', label: 'Historical', icon: <History className="w-3.5 h-3.5" /> },
  { id: 'inverters', label: 'Equipment diagnostics', icon: <Cpu className="w-3.5 h-3.5" /> },
  { id: 'strings', label: 'Strings', icon: <Activity className="w-3.5 h-3.5" /> },
  { id: 'quality', label: 'Data quality', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
];
export interface Nav { go: (v: View, system?: string | null, plant?: string | null) => void; system: string | null; plant: string | null }

export function CommandCentre() { return <SolarFilterProvider><CommandCentreInner /></SolarFilterProvider>; }

function CommandCentreInner() {
  const { applied, scope } = useFilters(); const period = applied.mode === 'period';
  const [view, setView] = useState<View>('overview');
  const [system, setSystem] = useState<string | null>(null);
  const [plant, setPlant] = useState<string | null>(null);
  const nav: Nav = { go: (v, s = null, p) => { setView(v); setSystem(s); if (p !== undefined) setPlant(p); }, system, plant };
  const plants = useSolar<any>('/plants');
  const all: any[] = plants.data?.plants ?? [];
  const list = all.filter((p) => scope.length === 0 || scope.includes(p.code)); // the shared location selection scopes the plant pages
  const selected = list.find((p) => p.code === plant)?.code ?? list[0]?.code ?? null;
  return (
    <div className="space-y-4" data-testid="command-centre">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-black text-white tracking-tight flex items-center gap-2"><Sun className="w-5 h-5 text-amber-400" />Solar Command Centre</h1>
          <p className="text-[11px] text-slate-500">Mangalore · Hassan · Devangonthi plants + BESS Solar stations (SV-01–SV-10) · database-backed · reporting timezone Asia/Kolkata</p>
        </div>
        <nav className="flex flex-wrap gap-1 p-1 rounded-xl bg-slate-900/80 border border-slate-800">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => nav.go(t.id)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${view === t.id ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-slate-200'}`}>{t.icon}{t.label}</button>
          ))}
        </nav>
      </div>
      <SharedFilterBar />
      {(view === 'plants' || view === 'inverters' || view === 'strings') && list.length === 0 && all.length > 0 && <div className="text-xs text-slate-400 rounded-xl border border-slate-700 px-3 py-2">No solar plant is part of the current location selection. Change the locations in the filter bar.</div>}
      {(view === 'plants' || view === 'inverters' || view === 'strings') && list.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" data-testid="plant-selector">
          <span className="text-[10px] uppercase font-bold text-slate-500">Plant</span>
          {view !== 'plants' && <button onClick={() => nav.go(view, null, null)} className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${plant === null ? 'bg-amber-500 text-slate-950 border-amber-500' : 'border-slate-700 text-slate-400 hover:text-slate-200'}`}>All plants</button>}
          {list.map((p) => { const on = view === 'plants' ? selected === p.code : plant === p.code; return (
            <button key={p.code} onClick={() => nav.go(view, null, p.code)} className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${on ? 'bg-amber-500 text-slate-950 border-amber-500' : 'border-slate-700 text-slate-400 hover:text-slate-200'}`}>{p.name}{p.freshness.stale && <span className="ml-1 opacity-70">·stale</span>}</button>); })}
        </div>)}
      {view === 'overview' && period && <><FleetPeriod /><SnapshotLabel note="Captured values below describe the latest import, not the selected period." /></>}
      {view === 'overview' && <Overview nav={nav} />}
      {view === 'plants' && selected && period && <><PlantPeriodPanel plant={selected} /><SnapshotLabel note="Latest capture of this plant; operational status is not historical." /></>}
      {view === 'plants' && selected && <React.Fragment key={selected}><PlantView nav={nav} plant={selected.toLowerCase()} /></React.Fragment>}
      {view === 'distributed' && period && <><BessPeriodPanel /><SnapshotLabel note="Month-to-date of the newest Studer data, one window for every figure." /></>}
      {view === 'distributed' && <DistributedView />}
      {view === 'history' && <HistoricalView />}
      {view === 'inverters' && period && <><PeriodHeader title="Equipment diagnostics" /><Unavailable what="Historical inverter and equipment diagnostics" why="Only the latest capture of inverter status and power is stored; no inverter history exists for the selected dates." /><SnapshotLabel note="Shown for orientation only. It is NOT data for the selected period." /></>}
      {view === 'inverters' && <InverterView nav={nav} plant={plant?.toLowerCase() ?? null} />}
      {view === 'strings' && period && <><PeriodHeader title="Strings" /><Unavailable what="Historical string measurements" why="Only the latest capture of string current and voltage is stored; no string history exists for the selected dates." /><SnapshotLabel note="Shown for orientation only. It is NOT data for the selected period." /></>}
      {view === 'strings' && <StringView nav={nav} plant={plant?.toLowerCase() ?? null} />}
      {view === 'quality' && <IntegrityCard />}
      {view === 'quality' && <QualityView />}
    </div>
  );
}

const Gen = ({ g, unit = 'kWh', dp = 1 }: { g: any; unit?: string; dp?: number }) => (
  <>
    <div className="text-xl font-black tabular-nums text-white">{g.kwh != null || g.kw != null ? nf(g.kwh ?? g.kw, dp) : <Missing />} <span className="text-xs text-slate-400 font-medium">{unit}</span></div>
    <div className="text-[10px] text-slate-500 mt-0.5">{g.included.length} source{g.included.length === 1 ? '' : 's'}: {g.included.map((i: any) => i.code).join(', ') || 'none'}</div>
    {g.excluded.length > 0 && <details className="text-[10px] text-amber-300/90 mt-0.5"><summary className="cursor-pointer">{g.excluded.length} excluded</summary><ul>{g.excluded.map((e: any) => <li key={e.code}>{e.code}: {e.reason}</li>)}</ul></details>}
  </>
);

function Overview({ nav }: { nav: Nav }) {
  const ov = useSolar<any>('/overview');
  if (ov.error) return <ErrorBox error={ov.error} retry={ov.reload} />;
  if (!ov.data) return <Loading what="overview" />;
  const o = ov.data, g = o.generation, plants: any[] = o.plants;
  const cmp = plants.map((p) => ({ plant: p.name, capacity: p.capacityKwp, live: p.liveKw, yieldToday: p.specificYieldToday, stale: p.freshness.stale }));
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-2.5 text-[11px] text-amber-200 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-bold uppercase tracking-wide">Imported captures · not continuously polled</span>
        {plants.map((p) => <span key={p.code}>{p.name} {fmtTime(p.asOf)} <AgeChip ageMinutes={p.freshness.ageMinutes} stale={p.freshness.stale} /></span>)}
        <button onClick={ov.reload} className="ml-auto flex items-center gap-1 text-amber-300 hover:text-white"><RefreshCw className="w-3 h-3" />Reload</button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Known installed capacity" value={nf(o.capacity.knownKwp, 1)} unit="kWp" sub={<>{o.capacity.plants.map((p: any) => `${p.code} ${nf(p.kwp, 0)}`).join(' · ')}. {o.capacity.studerSitesWithUnknownCapacity} Studer sites have no capacity in the captures; not estimated.</>} />
        <Stat label="Live generation (fresh only)" value={g.live.kw != null ? nf(g.live.kw, 1) : <Missing />} unit="kW" sub={<>{g.live.included.map((i: any) => i.code).join(', ') || 'no fresh plant'}{g.live.excluded.length > 0 && <span className="text-amber-300/90"> · {g.live.excluded.length} excluded (stale / not reporting)</span>}</>} />
        <Card className="col-span-1" title={`Today ${fmtDate(g.today.period)}`}><Gen g={g.today} /></Card>
        <Card className="col-span-1" title={`Yesterday ${fmtDate(g.yesterday.period)}`}><Gen g={g.yesterday} /></Card>
        <Card className="col-span-1" title="Month to date"><Gen g={g.month} /></Card>
        <Card className="col-span-1" title="Year to date"><Gen g={g.year} /></Card>
        <Stat label="Equipment availability" value={nf(o.communication.availabilityPct, 1)} unit="%" tone={o.communication.commFailure ? 'bad' : undefined} sub={<>{o.communication.reporting}/{o.communication.inverters} inverters reporting · {o.communication.commFailure} not communicating · {o.communication.alarms} vendor alarms</>} />
        <Stat label="Inventory" value={<>{o.equipment.inverters}<span className="text-slate-500 text-base"> inv</span> · {o.equipment.strings}<span className="text-slate-500 text-base"> str</span></>} sub={`${o.monitoredLocations} locations · ${o.equipment.systems} systems`} />
      </div>
      <p className="text-[10px] text-slate-600">Totals add only same-period, non-suspect, fresh values from different plants; anything left out is listed with its reason. Unavailable values are never counted as zero.</p>

      <Card title="Plant comparison" className="overflow-hidden">
        <div className="grid lg:grid-cols-5 gap-4">
          <div className="lg:col-span-2 h-56"><ResponsiveContainer width="100%" height="100%"><BarChart data={cmp} margin={{ left: -8, right: 8, top: 8 }}>
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} /><XAxis dataKey="plant" stroke="var(--chart-axis)" fontSize={10} /><YAxis stroke="var(--chart-axis)" fontSize={10} unit=" kW" width={60} />
            <Tooltip {...chartTip} formatter={(v: any) => (v == null ? 'no data' : `${nf(v, 1)} kW`)} /><Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar dataKey="capacity" name="Installed (kWp)" fill="var(--chart-cap)" radius={[2, 2, 0, 0]} /><Bar dataKey="live" name="Power now (kW)" fill="#f59e0b" radius={[2, 2, 0, 0]} />
          </BarChart></ResponsiveContainer></div>
          <div className="lg:col-span-3 overflow-x-auto"><table className="w-full min-w-[760px]">
            <thead><tr><Th>Plant</Th><Th right>Capacity kWp</Th><Th right>Live kW</Th><Th right>Today kWh</Th><Th right>Month kWh</Th><Th right>Year kWh</Th><Th right>Availability</Th><Th>Freshness</Th></tr></thead>
            <tbody className="divide-y divide-slate-800/70">{plants.map((p) => (
              <tr key={p.code} onClick={() => nav.go('plants', null, p.code)} className="hover:bg-slate-800/40 cursor-pointer">
                <Td><b className="text-white">{p.name}</b><div className="text-[10px] text-slate-500">{p.equipment.systems} sys · {p.equipment.inverters} inv · {p.equipment.strings} str</div></Td>
                <Td right>{nf(p.capacityKwp, 1)}</Td>
                <Td right>{p.liveKw == null ? <Missing why="No current measurement" /> : <b>{nf(p.liveKw, 1)}</b>}</Td>
                <Td right>{p.today.quality === 'stale' ? <Missing why="Not reporting at capture" /> : nf(p.today.kwh, 1)}</Td>
                <Td right>{p.month.quality === 'good' ? nf(p.month.kwh, 0) : <Chip tone="warn" title={p.month.note}>{p.month.quality}</Chip>}</Td>
                <Td right>{p.year.quality === 'good' ? nf(p.year.kwh, 0) : <Chip tone="warn">{p.year.quality}</Chip>}</Td>
                <Td right><span className={p.equipment.availabilityPct < 100 ? 'text-amber-300' : ''}>{nf(p.equipment.availabilityPct, 0)}%</span><div className="text-[10px] text-slate-500">{p.equipment.reporting}/{p.equipment.inverters} inv</div></Td>
                <Td><AgeChip ageMinutes={p.freshness.ageMinutes} stale={p.freshness.stale} /></Td>
              </tr>))}</tbody></table></div>
        </div>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Data-quality findings" value={(o.dataQuality.warning ?? 0) + (o.dataQuality.error ?? 0)} tone={o.dataQuality.error ? 'bad' : o.dataQuality.warning ? 'warn' : undefined} sub={<button onClick={() => nav.go('quality')} className="text-amber-400 hover:text-amber-300">Open data quality →</button>} />
        <Stat label="Communication exceptions" value={o.communication.exceptions} tone={o.communication.exceptions ? 'warn' : undefined} sub={<button onClick={() => nav.go('inverters')} className="text-amber-400 hover:text-amber-300">Open equipment diagnostics →</button>} />
      </div>
    </div>
  );
}
