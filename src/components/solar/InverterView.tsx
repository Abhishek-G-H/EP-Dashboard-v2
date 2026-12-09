import React, { useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Bar, BarChart, Cell } from 'recharts';
import { Card, Chip, ErrorBox, Loading, Missing, STATE, Td, Th, chartTip, fmtTime, hhmm, nf, useSolar, shortSys } from './ui';
import type { Nav } from './CommandCentre';

export function InverterView({ nav, plant }: { nav: Nav; plant: string | null }) {
  const [state, setState] = useState<string>('all');
  const [open, setOpen] = useState<number | null>(null);
  const all = useSolar<any>(plant ? `/inverters?plant=${plant}` : '/inverters');
  if (all.error) return <ErrorBox error={all.error} retry={all.reload} />;
  if (!all.data) return <Loading what="inverters" />;
  const sys = nav.system;
  const systems = [...new Set<string>(all.data.inverters.map((i: any) => i.system))];
  const list = all.data.inverters.filter((i: any) => (!sys || i.system === sys) && (state === 'all' || i.state === state));
  const charted = list.filter((i: any) => i.powerKw !== null).map((i: any) => ({ name: `${shortSys(i.system)}·${i.name}`, power: i.powerKw, rated: i.ratedKw, state: i.state }));
  const excluded = list.filter((i: any) => i.powerKw === null);
  const sm = all.data.summary;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select value={sys ?? ''} onChange={(e) => nav.go('inverters', e.target.value || null)} className="bg-slate-900 border border-slate-700 text-xs text-white rounded-lg px-2 py-1.5">
          <option value="">All systems</option>{systems.map((s) => <option key={s} value={s}>{('System ' + shortSys(s))}</option>)}
        </select>
        {(['all', 'producing', 'stale', 'comm_failure', 'vendor_alarm', 'unrecognized_status', 'zero_output', 'missing'] as const).map((k) => (
          <button key={k} onClick={() => setState(k)} className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${state === k ? 'bg-amber-500 text-slate-950 border-amber-500' : 'border-slate-700 text-slate-400 hover:text-slate-200'}`}>
            {k === 'all' ? `All ${sm.total}` : `${STATE[k].label} ${sm[k]}`}</button>))}
        <Chip tone="ok" title={sm.note}>Confirmed faults: {sm.confirmedFaults}</Chip>
      </div>

      <Card title="Power comparison (kW)" right={<span className="text-[10px] text-slate-500">bar = power now · only inverters with a valid measurement are charted</span>}>
        <div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={charted} margin={{ left: -8, right: 8, top: 8, bottom: 30 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} /><XAxis dataKey="name" stroke="var(--chart-axis)" fontSize={9} angle={-50} textAnchor="end" interval={0} height={50} /><YAxis stroke="var(--chart-axis)" fontSize={10} unit=" kW" width={55} />
          <Tooltip {...chartTip} formatter={(v: any, n: any, p: any) => [`${nf(v, 1)} kW (rated ${nf(p.payload.rated, 1)})`, p.payload.name]} />
          <Bar dataKey="power" radius={[2, 2, 0, 0]}>{charted.map((c: any, i: number) => <Cell key={i} fill={c.state === 'producing' ? '#f59e0b' : '#fb923c'} />)}</Bar>
        </BarChart></ResponsiveContainer></div>
        {excluded.length > 0 && <p className="text-[11px] text-rose-300 mt-1">Not charted (no valid measurement, not zero): {excluded.map((e: any) => `${shortSys(e.system)}·${e.name}`).join(', ')}</p>}
      </Card>

      <Card title={`Inverter inventory (${list.length})`} className="overflow-hidden">
        <div className="-m-4 overflow-x-auto"><table className="w-full min-w-[980px]">
          <thead className="bg-slate-950/40"><tr><Th>Plant</Th><Th>System</Th><Th>Inverter</Th><Th right>Rated kW</Th><Th right>Power kW</Th><Th>Utilisation</Th><Th right>Today kWh</Th><Th>Measured</Th><Th>State</Th><Th>Vendor status</Th></tr></thead>
          <tbody className="divide-y divide-slate-800/70">{list.map((i: any) => (
            <React.Fragment key={i.id}>
              <tr onClick={() => setOpen(open === i.id ? null : i.id)} className="hover:bg-slate-800/40 cursor-pointer">
                <Td>{i.plant}</Td><Td>{shortSys(i.system)}</Td><Td><b className="text-white">{i.name}</b><div className="text-[10px] text-slate-500">id {i.ref}</div></Td><Td right>{nf(i.ratedKw, 1)}</Td>
                <Td right>{i.powerKw === null ? <Missing why={i.state === 'comm_failure' ? 'Not communicating: vendor zero is not a measurement' : undefined} /> : <b>{nf(i.powerKw, 1)}</b>}</Td>
                <Td>{i.utilizationPct === null ? <span className="inline-block w-24 h-1.5 rounded bg-[repeating-linear-gradient(45deg,#334155,#334155_3px,#1e293b_3px,#1e293b_6px)]" title="no measurement" /> : <div className="flex items-center gap-2"><div className="w-20 h-1.5 rounded bg-slate-800"><div className="h-1.5 rounded bg-amber-500" style={{ width: `${Math.min(100, i.utilizationPct)}%` }} /></div><span className="tabular-nums">{nf(i.utilizationPct, 0)}%</span></div>}</Td>
                <Td right>{i.todayKwh === null ? <Missing /> : nf(i.todayKwh, 1)}</Td>
                <Td><div>{fmtTime(i.measuredAt)}</div>{i.stale && <Chip tone="warn">stale · {i.ageMinutes} min</Chip>}</Td>
                <Td><Chip tone={STATE[i.state].tone} title={STATE[i.state].hint}>{STATE[i.state].label}</Chip></Td>
                <Td className="text-slate-400 max-w-[220px] truncate">{i.statusText || <span className="text-slate-600">none</span>}</Td>
              </tr>
              {open === i.id && <tr><td colSpan={10} className="bg-slate-950/50 px-4 py-3"><InverterDetail inv={i} nav={nav} /></td></tr>}
            </React.Fragment>))}</tbody></table></div>
      </Card>
    </div>
  );
}

function InverterDetail({ inv, nav }: { inv: any; nav: Nav }) {
  const s = useSolar<any>(`/inverters/${inv.id}/series`);
  const pts = (s.data?.points ?? []).map((p: any) => ({ t: new Date(p.t).getTime(), kw: p.kw }));
  const allNull = pts.length > 0 && pts.every((p: any) => p.kw === null);
  return (
    <div className="grid lg:grid-cols-3 gap-4 text-xs">
      <div className="lg:col-span-2 h-44">
        {allNull ? <div className="h-full flex items-center justify-center text-rose-300 border border-dashed border-rose-500/30 rounded-lg text-center px-6">No valid power measurements today — the vendor reports Communication Error, and its zero readings are not stored as zero generation.</div> : (
          <ResponsiveContainer width="100%" height="100%"><LineChart data={pts} margin={{ left: -8, right: 8, top: 8 }}><CartesianGrid stroke="var(--chart-grid)" /><XAxis type="number" dataKey="t" domain={['dataMin', 'dataMax']} tickFormatter={hhmm} stroke="var(--chart-axis)" fontSize={10} /><YAxis stroke="var(--chart-axis)" fontSize={10} unit=" kW" width={50} />
            <Tooltip {...chartTip} labelFormatter={(v) => hhmm(Number(v))} formatter={(v: any) => `${nf(v, 1)} kW`} /><Line dataKey="kw" stroke="#f59e0b" dot={false} strokeWidth={1.8} isAnimationActive={false} /></LineChart></ResponsiveContainer>)}
      </div>
      <div className="space-y-2">
        <div><span className="text-slate-500">Available measurements: </span>{inv.availableMeasurements.join(', ') || 'none'}</div>
        <div><span className="text-slate-500">Not reported by the vendor: </span><span className="text-slate-400">{inv.unavailableMeasurements.join(', ')}</span></div>
        {inv.vendorEvents.map((e: any, k: number) => <div key={k} className="flex items-start gap-1.5"><Chip tone="warn">{e.confirmation}</Chip><span className="text-slate-300">{e.type.replace('_', ' ')}{e.code && ` ${e.code}`}: {e.message}</span></div>)}
        <button onClick={() => nav.go('strings', inv.system)} className="text-amber-400 hover:text-amber-300">View {('system ' + shortSys(inv.system))} strings →</button>
      </div>
    </div>
  );
}
