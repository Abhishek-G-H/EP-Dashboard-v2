import React, { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, Chip, ErrorBox, Loading, Missing, Stat, Td, Th, chartTip, fmtDate, fmtTime, nf, useSolar, type Tone } from './ui';

const statusTone = (s: string): Tone => (s === 'ok' ? 'ok' : s === 'error' ? 'bad' : 'warn');

import { SolarDashboardView } from '../SolarDashboardView';

export function DistributedView() {
  const [portal, setPortal] = useState(false);
  const sites = useSolar<any[]>('/sites');
  const ov = useSolar<any>('/overview');
  const [open, setOpen] = useState<string | null>(null);
  if (sites.error) return <ErrorBox error={sites.error} retry={sites.reload} />;
  if (!sites.data || !ov.data) return <Loading what="BESS Solar" />;
  const list = sites.data.filter((s) => s.vendor === 'studer'), st = ov.data.studer;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Stations reporting" value={<>{st.stationsReporting}<span className="text-slate-500">/{st.stationsExpected}</span></>} sub={`Latest daily data ${fmtDate(st.latestDataDate)} · ${st.daysBehind ?? '?'} day behind`} />
        <Stat label="Latest day generation" value={nf(st.latestDay?.kwh, 1)} unit="kWh" sub={fmtDate(st.latestDay?.date)} />
        <Stat label="Month to date" value={nf(st.monthToDate?.kwh, 1)} unit="kWh" sub={st.monthToDate?.partialStations?.length ? `Partial: ${st.monthToDate.partialStations.length} station(s) have fewer days` : 'All stations complete'} tone={st.monthToDate?.partialStations?.length ? 'warn' : undefined} />
        <Stat label="Capacity" value={<Missing why="Studer capacity is not in the captures" />} sub="Not captured; not estimated" />
      </div>
      <Card title={`BESS Solar stations SV-01 – SV-${String(list.length).padStart(2, '0')} (${list.length})`} className="overflow-hidden" right={<span className="text-[10px] text-slate-500">Daily energy, not live · click a row for history</span>}>
        <div className="-m-4 overflow-x-auto"><table className="w-full min-w-[900px]">
          <thead className="bg-slate-950/40"><tr><Th>Station</Th><Th right>Generation</Th><Th right>Consumption</Th><Th right>External energy</Th><Th right>Solar coverage</Th><Th>Last data</Th><Th>Quality</Th></tr></thead>
          <tbody className="divide-y divide-slate-800/70">{list.map((s) => (
            <React.Fragment key={s.code}>
              <tr onClick={() => setOpen(open === s.code ? null : s.code)} className="hover:bg-slate-800/40 cursor-pointer">
                <Td><div className="font-bold text-white">{s.name}</div><div className="text-[10px] text-slate-500">Studer · capacity not captured</div></Td>
                <Td right><b>{nf(s.generation.latestDay?.kwh, 2)}</b> kWh<div className="text-[10px] text-slate-500">{fmtDate(s.generation.latestDay?.date)} · period {nf(s.generation.periodKwh, 2)}</div></Td>
                <Td right>{nf(s.consumption.latestDayKwh, 2)} kWh<div className="text-[10px] text-slate-500">period {nf(s.consumption.periodKwh, 2)}</div></Td>
                <Td right><span className={(s.externalEnergy.periodKwh ?? 0) < 0 ? 'text-amber-300' : ''}>{nf(s.externalEnergy.latestDayKwh, 2)} kWh<div className="text-[10px] text-slate-500">period {nf(s.externalEnergy.periodKwh, 2)}{(s.externalEnergy.periodKwh ?? 0) < 0 ? ' (negative, as reported)' : ''}</div></span></Td>
                <Td right><span className={(s.solarCoveragePct ?? 0) > 100 ? 'text-amber-300 font-bold' : ''}>{nf(s.solarCoveragePct, 0)}%{(s.solarCoveragePct ?? 0) > 100 && <div className="text-[10px] font-normal">above 100%, as reported</div>}</span></Td>
                <Td><div>{fmtDate(s.lastMeasuredAt)}</div>{s.period && <div className="text-[10px] text-slate-500">{s.period.presentDays}/{s.period.expectedDays} days present</div>}</Td>
                <Td><Chip tone={statusTone(s.status)}>{s.status === 'partial' ? 'Partial data' : s.status === 'ok' ? 'OK' : s.status}</Chip>{s.flags.length > 0 && <span className="ml-1 text-[10px] text-slate-500">{s.flags.length} finding{s.flags.length > 1 ? 's' : ''}</span>}</Td>
              </tr>
              {open === s.code && <tr><td colSpan={7} className="bg-slate-950/50 px-4 py-3"><StationDetail s={s} /></td></tr>}
            </React.Fragment>))}</tbody></table></div>
      </Card>
      <div className="rounded-xl border border-slate-800 bg-slate-900/60">
        <button onClick={() => setPortal(!portal)} className="w-full flex items-center justify-between px-4 py-3 text-left" aria-expanded={portal}>
          <span><span className="text-xs font-bold uppercase tracking-wider text-slate-300">Studer portal history</span><span className="block text-[11px] text-slate-500">Existing authorized Solar Data module: bounded, user-triggered retrieval, no polling</span></span>
          <span className="text-[11px] text-slate-400">{portal ? 'Hide' : 'Open'}</span>
        </button>
        {portal && <div className="border-t border-slate-800 p-3"><SolarDashboardView /></div>}
      </div>
    </div>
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
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} /><XAxis dataKey="date" tickFormatter={fmtDate} stroke="var(--chart-axis)" fontSize={10} /><YAxis stroke="var(--chart-axis)" fontSize={10} unit=" kWh" width={55} />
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
