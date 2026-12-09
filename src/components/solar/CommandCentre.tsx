import React, { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, Activity, Cpu, Database, LayoutDashboard, RefreshCw, ShieldCheck, Sun } from 'lucide-react';
import { AgeChip, Card, Chip, ErrorBox, Loading, Missing, Stat, Td, Th, STATE, chartTip, fmtDate, fmtTime, nf, useSolar, type Tone } from './ui';
import { DevangonthiView } from './DevangonthiView';
import { InverterView } from './InverterView';
import { StringView } from './StringView';
import { QualityView } from './QualityView';

type View = 'overview' | 'devangonthi' | 'inverters' | 'strings' | 'quality';
const TABS: { id: View; label: string; icon: React.ReactNode }[] = [
  { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
  { id: 'devangonthi', label: 'Devangonthi plant', icon: <Sun className="w-3.5 h-3.5" /> },
  { id: 'inverters', label: 'Inverters', icon: <Cpu className="w-3.5 h-3.5" /> },
  { id: 'strings', label: 'Strings', icon: <Activity className="w-3.5 h-3.5" /> },
  { id: 'quality', label: 'Data quality & health', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
];
export interface Nav { go: (v: View, system?: string | null) => void; system: string | null }

export function CommandCentre() {
  const [view, setView] = useState<View>('overview');
  const [system, setSystem] = useState<string | null>(null);
  const nav: Nav = { go: (v, s = null) => { setView(v); setSystem(s); }, system };
  return (
    <div className="space-y-4" data-testid="command-centre">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-black text-white tracking-tight flex items-center gap-2"><Sun className="w-5 h-5 text-amber-400" />Solar Command Centre</h1>
          <p className="text-[11px] text-slate-500">Studer stations + Devangonthi plant · database-backed · reporting timezone Asia/Kolkata</p>
        </div>
        <nav className="flex flex-wrap gap-1 p-1 rounded-xl bg-slate-900/80 border border-slate-800">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => nav.go(t.id)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${view === t.id ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-slate-200'}`}>{t.icon}{t.label}</button>
          ))}
        </nav>
      </div>
      {view === 'overview' && <Overview nav={nav} />}
      {view === 'devangonthi' && <DevangonthiView nav={nav} />}
      {view === 'inverters' && <InverterView nav={nav} />}
      {view === 'strings' && <StringView nav={nav} />}
      {view === 'quality' && <QualityView />}
    </div>
  );
}

function Overview({ nav }: { nav: Nav }) {
  const ov = useSolar<any>('/overview');
  const sites = useSolar<any[]>('/sites');
  const inv = useSolar<any>('/inverters');
  const q = useSolar<any>('/quality');
  const [open, setOpen] = useState<string | null>(null);
  if (ov.error) return <ErrorBox error={ov.error} retry={ov.reload} />;
  if (!ov.data) return <Loading what="overview" />;
  const o = ov.data, dg = o.devangonthi, st = o.studer;

  const equipmentExceptions = (inv.data?.inverters ?? []).filter((i: any) => i.state !== 'producing' && i.state !== 'zero_output');
  const warnings: any[] = (q.data?.records ?? []).filter((r: any) => r.severity !== 'info');
  const byRule = (() => { const m = new Map<string, { n: number; sample: any }>(); for (const r of warnings) { const e = m.get(r.rule) ?? { n: 0, sample: r }; e.n++; m.set(r.rule, e); } return [...m.entries()]; })();

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-2.5 text-[11px] text-amber-200 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-bold uppercase tracking-wide">Imported captures · not live</span>
        <span>Devangonthi measured {fmtTime(dg?.asOf)} <AgeChip ageMinutes={o.freshness.devangonthi.ageMinutes} stale={o.freshness.devangonthi.stale} /></span>
        <span>Studer daily data through {fmtDate(st.latestDataDate)} <Chip tone={o.freshness.studer.daysBehind ? 'warn' : 'ok'}>{o.freshness.studer.daysBehind ?? '?'} day behind</Chip></span>
        <button onClick={() => { ov.reload(); sites.reload(); inv.reload(); q.reload(); }} className="ml-auto flex items-center gap-1 text-amber-300 hover:text-white"><RefreshCw className="w-3 h-3" />Reload</button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Known installed capacity" value={nf(o.capacity.knownKwp, 1)} unit="kWp" sub={<>Devangonthi only. Capacity of the {o.capacity.studerSitesWithUnknownCapacity} Studer sites is not in the captures and is not estimated.</>} />
        <Stat label="Live generation" value={nf(dg?.liveKw, 1)} unit="kW" sub={<>{nf(dg?.utilizationPct, 1)}% of plant capacity · Devangonthi · {fmtTime(dg?.asOf)}</>} tone={o.freshness.devangonthi.stale ? 'warn' : undefined} />
        <Stat label={`Today (${fmtDate(dg?.today.date)})`} value={nf(dg?.today.kwh, 1)} unit="kWh" sub={<>Devangonthi, partial day up to {fmtTime(dg?.asOf)}. Studer has no intraday data.</>} />
        <Stat label={`Yesterday (${fmtDate(o.combinedYesterday?.date ?? dg?.yesterday.date)})`} value={o.combinedYesterday ? nf(o.combinedYesterday.kwh, 1) : nf(dg?.yesterday.kwh, 1)} unit="kWh"
          sub={o.combinedYesterday ? <>Same day, both sources: Devangonthi {nf(o.combinedYesterday.parts.devangonthi, 1)} + Studer {nf(o.combinedYesterday.parts.studer, 1)} ({o.combinedYesterday.studerStationsReporting} stations)</> : <>Devangonthi only; the two sources do not cover the same date.</>} />
        <Card className="col-span-2" title="Month to date — shown separately (different periods)">
          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <div className="text-slate-500 text-[10px] uppercase font-bold">Devangonthi · {fmtDate(dg?.monthToDate.month + '-01')} – {fmtDate(dg?.monthToDate.throughDate)}</div>
              <div className="text-xl font-black tabular-nums text-white">{nf(dg?.monthToDate.kwh, 1)} <span className="text-xs text-slate-400 font-medium">kWh</span> {dg?.monthToDate.quality === 'suspect' && <Chip tone="warn" title={dg.monthToDate.note}>Suspect</Chip>}</div>
              {dg?.monthToDate.quality === 'suspect' && <div className="text-[11px] text-amber-300/90 mt-0.5">Inverter month counters sum to {nf(dg.monthToDate.inverterSumKwh, 1)} kWh. Vendor figures disagree; neither is trusted.</div>}
            </div>
            <div>
              <div className="text-slate-500 text-[10px] uppercase font-bold">Studer · {fmtDate(st.monthToDate.start)} – {fmtDate(st.monthToDate.end)}</div>
              <div className="text-xl font-black tabular-nums text-white">{nf(st.monthToDate.kwh, 1)} <span className="text-xs text-slate-400 font-medium">kWh</span></div>
              {st.monthToDate.partialStations.length > 0 && <div className="text-[11px] text-amber-300/90 mt-0.5">Partial: {st.monthToDate.partialStations.map((p: any) => `${p.site} ${p.days}/${st.monthToDate.expectedDaysPerStation} days`).join(', ')}</div>}
            </div>
          </div>
        </Card>
        <Stat label="Year to date" value={nf(dg?.yearToDate.kwh, 1)} unit="kWh" sub={<>Devangonthi only. Studer annual generation is not available (history covers {fmtDate(st.monthToDate.start)}–{fmtDate(st.monthToDate.end)}).</>} />
        <Stat label="Communication health" value={<>{o.communication.communicating}<span className="text-slate-500">/{o.communication.inverters}</span></>} unit="inverters" tone={o.communication.commFailure ? 'bad' : undefined}
          sub={<>{o.communication.commFailure} not communicating. Devangonthi only; Studer communication state is not in the captures.</>} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Monitored locations" value={o.monitoredLocations} sub="10 Studer stations + Devangonthi plant" />
        <Stat label="Equipment inventory" value={<>{o.equipment.inverters}<span className="text-slate-500 text-base"> inv</span> · {o.equipment.strings}<span className="text-slate-500 text-base"> str</span></>} sub={`${o.equipment.systems} systems (6 Devangonthi + 10 Studer installations)`} />
        <Stat label="Equipment exceptions" value={equipmentExceptions.length} tone={equipmentExceptions.length ? 'warn' : undefined} sub={`${inv.data?.summary.comm_failure ?? 0} comm failure · ${inv.data?.summary.vendor_alarm ?? 0} vendor alarm · ${inv.data?.summary.unrecognized_status ?? 0} unrecognised · ${inv.data?.summary.confirmedFaults ?? 0} confirmed faults`} />
        <Stat label="Data-quality findings" value={(o.dataQuality.warning ?? 0) + (o.dataQuality.error ?? 0)} tone={o.dataQuality.error ? 'bad' : o.dataQuality.warning ? 'warn' : undefined} sub={`${o.dataQuality.warning ?? 0} warnings · ${o.dataQuality.error ?? 0} errors · ${o.dataQuality.info ?? 0} notes`} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="Equipment exceptions" right={<button onClick={() => nav.go('inverters')} className="text-[11px] text-amber-400 hover:text-amber-300">All inverters →</button>}>
          {!inv.data ? <Loading what="inverters" /> : equipmentExceptions.length === 0 ? <p className="text-xs text-slate-500">No exceptions reported.</p> : (
            <ul className="space-y-1.5">{equipmentExceptions.map((i: any) => (
              <li key={i.id} className="flex items-center gap-2 text-xs"><Chip tone={STATE[i.state].tone} title={STATE[i.state].hint}>{STATE[i.state].label}</Chip>
                <button onClick={() => nav.go('inverters', i.system)} className="text-slate-100 font-semibold hover:text-amber-300">{i.name}</button><span className="text-slate-500">{i.system}</span>
                <span className="text-slate-400 truncate">{i.vendorEvents[0]?.message?.split(': ')[1] ?? i.statusText}</span></li>))}</ul>)}
          <p className="text-[10px] text-slate-600 mt-3">Vendor-reported, unconfirmed. “Confirmed fault” requires an engineer to verify the equipment.</p>
        </Card>
        <Card title="Data-quality exceptions" right={<button onClick={() => nav.go('quality')} className="text-[11px] text-amber-400 hover:text-amber-300">Details →</button>}>
          {!q.data ? <Loading what="findings" /> : <ul className="space-y-1.5">{byRule.map(([rule, e]) => (
            <li key={rule} className="flex items-start gap-2 text-xs"><Chip tone={e.sample.severity === 'error' ? 'bad' : 'warn'}>{e.n > 1 ? `${e.n}×` : e.sample.severity}</Chip><span className="text-slate-300"><span className="font-mono text-slate-500">{rule}</span> — {e.sample.message}</span></li>))}</ul>}
        </Card>
      </div>

      <Locations sites={sites.data} error={sites.error} retry={sites.reload} open={open} setOpen={setOpen} nav={nav} />
    </div>
  );
}

const statusTone = (s: string): Tone => (s === 'ok' ? 'ok' : s === 'error' ? 'bad' : 'warn');
function Locations({ sites, error, retry, open, setOpen, nav }: { sites: any[] | null; error: string | null; retry: () => void; open: string | null; setOpen: (c: string | null) => void; nav: Nav }) {
  if (error) return <ErrorBox error={error} retry={retry} />;
  if (!sites) return <Loading what="locations" />;
  return (
    <Card title={`Locations (${sites.length})`} className="overflow-hidden" right={<span className="text-[10px] text-slate-500">Studer figures are for the latest day / the captured period, not live</span>}>
      <div className="-m-4 overflow-x-auto">
        <table className="w-full min-w-[900px]">
          <thead className="bg-slate-950/40"><tr><Th>Location</Th><Th right>Generation</Th><Th right>Consumption</Th><Th right>External energy</Th><Th right>Solar coverage</Th><Th>Last data</Th><Th>Quality</Th></tr></thead>
          <tbody className="divide-y divide-slate-800/70">
            {sites.map((s) => {
              const dg = s.vendor === 'esenz';
              return (<React.Fragment key={s.code}>
                <tr onClick={() => (dg ? nav.go('devangonthi') : setOpen(open === s.code ? null : s.code))} className="hover:bg-slate-800/40 cursor-pointer">
                  <Td><div className="font-bold text-white">{dg ? 'Devangonthi plant' : s.name}</div><div className="text-[10px] text-slate-500">{dg ? `eSenz · ${nf(s.capacityKwp, 1)} kWp` : 'Studer · capacity not captured'}</div></Td>
                  <Td right>{dg ? <><b>{nf(s.generation.liveKw, 1)}</b> kW live<div className="text-[10px] text-slate-500">today {nf(s.generation.todayKwh, 1)} kWh</div></> : <><b>{nf(s.generation.latestDay?.kwh, 2)}</b> kWh<div className="text-[10px] text-slate-500">{fmtDate(s.generation.latestDay?.date)} · period {nf(s.generation.periodKwh, 2)}</div></>}</Td>
                  <Td right>{dg ? <Missing why="Devangonthi consumption is not measured in the captures" /> : <>{nf(s.consumption.latestDayKwh, 2)} kWh<div className="text-[10px] text-slate-500">period {nf(s.consumption.periodKwh, 2)}</div></>}</Td>
                  <Td right>{dg ? <Missing why="Not applicable to the Devangonthi capture" /> : <span className={(s.externalEnergy.periodKwh ?? 0) < 0 ? 'text-amber-300' : ''}>{nf(s.externalEnergy.latestDayKwh, 2)} kWh<div className="text-[10px] text-slate-500">period {nf(s.externalEnergy.periodKwh, 2)}{(s.externalEnergy.periodKwh ?? 0) < 0 ? ' (negative, as reported)' : ''}</div></span>}</Td>
                  <Td right>{dg ? <Missing /> : <span className={(s.solarCoveragePct ?? 0) > 100 ? 'text-amber-300 font-bold' : ''}>{nf(s.solarCoveragePct, 0)}%{(s.solarCoveragePct ?? 0) > 100 && <div className="text-[10px] font-normal">above 100%, as reported</div>}</span>}</Td>
                  <Td>{dg ? <><div>{fmtTime(s.lastMeasuredAt)}</div><AgeChip ageMinutes={s.freshness.ageMinutes} stale={s.freshness.stale} /></> : <><div>{fmtDate(s.lastMeasuredAt)}</div>{s.period && <div className="text-[10px] text-slate-500">{s.period.presentDays}/{s.period.expectedDays} days present</div>}</>}</Td>
                  <Td><Chip tone={statusTone(s.status)}>{s.status === 'partial' ? 'Partial data' : s.status === 'ok' ? 'OK' : s.status}</Chip>{s.flags.length > 0 && <span className="ml-1 text-[10px] text-slate-500">{s.flags.length} finding{s.flags.length > 1 ? 's' : ''}</span>}</Td>
                </tr>
                {open === s.code && !dg && <tr><td colSpan={7} className="bg-slate-950/50 px-4 py-3"><StationDetail s={s} /></td></tr>}
              </React.Fragment>);
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function StationDetail({ s }: { s: any }) {
  // Missing days are shown as explicit gaps, never as zero bars.
  const rows = useMemo(() => {
    if (!s.period?.start) return s.history;
    const have = new Map<string, any>(s.history.map((h: any) => [h.date, h]));
    const out: any[] = []; for (let d = new Date(s.period.start + 'T00:00:00Z'); d <= new Date(s.period.end + 'T00:00:00Z'); d = new Date(d.getTime() + 864e5)) { const k = d.toISOString().slice(0, 10); out.push(have.get(k) ?? { date: k, solarKwh: null, consumptionKwh: null, externalKwh: null, noData: true }); }
    return out;
  }, [s]);
  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2 h-56">
        <ResponsiveContainer width="100%" height="100%"><BarChart data={rows} margin={{ left: -10, right: 8, top: 8 }}>
          <CartesianGrid stroke="#1e293b" vertical={false} /><XAxis dataKey="date" tickFormatter={fmtDate} stroke="#64748b" fontSize={10} /><YAxis stroke="#64748b" fontSize={10} unit=" kWh" width={55} />
          <Tooltip {...chartTip} labelFormatter={(d) => fmtDate(String(d))} formatter={(v: any) => (v == null ? 'no data' : `${nf(v, 2)} kWh`)} /><Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="solarKwh" name="Solar" fill="#f59e0b" radius={[2, 2, 0, 0]} /><Bar dataKey="consumptionKwh" name="Consumption" fill="#6366f1" radius={[2, 2, 0, 0]} /><Bar dataKey="externalKwh" name="External (grid/genset)" fill="#10b981" radius={[2, 2, 0, 0]} />
        </BarChart></ResponsiveContainer>
      </div>
      <div className="text-xs space-y-2">
        <div className="font-bold text-slate-300">{s.name} · {fmtDate(s.period?.start)} – {fmtDate(s.period?.end)}</div>
        {rows.filter((r: any) => r.noData).length > 0 && <p className="text-amber-300">No records for: {rows.filter((r: any) => r.noData).map((r: any) => fmtDate(r.date)).join(', ')}. Shown as gaps, not zero.</p>}
        {s.flags.map((f: any) => <p key={f.rule} className="text-slate-400"><Chip tone="warn">{f.severity}</Chip> {f.message}</p>)}
        <p className="text-[10px] text-slate-600">Captured {fmtTime(s.capturedAt)} · values exactly as the Studer portal reported them.</p>
      </div>
    </div>
  );
}
