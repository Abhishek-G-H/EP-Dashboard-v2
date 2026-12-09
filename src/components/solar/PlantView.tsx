import React from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AgeChip, Card, Chip, ErrorBox, Loading, Missing, Stat, Td, Th, chartTip, fmtDate, fmtTime, hhmm, nf, shortSys, useSolar } from './ui';
import type { Nav } from './CommandCentre';

const COLORS = ['#f59e0b', '#38bdf8', '#a78bfa', '#34d399', '#fb7185', '#fbbf24'];

export function PlantView({ nav, plant }: { nav: Nav; plant: string }) {
  const d = useSolar<any>(`/plants/${plant}`);
  if (d.error) return <ErrorBox error={d.error} retry={d.reload} />;
  if (!d.data) return <Loading what="plant" />;
  const dg = d.data.plant, systems = d.data.systems as any[]; const stale = dg.freshness.stale;
  const t = (iso: string) => new Date(iso).getTime();
  const cmp = systems.map((s) => ({ system: shortSys(s.code), capacity: s.capacityKw, power: s.powerKw }));
  const real = d.data.irradiance.filter((g: any) => !g.suspect), suspect = d.data.irradiance.filter((g: any) => g.suspect);
  const st = d.data.station;

  return (
    <div className="space-y-4">
      {stale && <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-2.5 text-[11px] text-amber-200"><b className="uppercase">{dg.liveQuality === 'stale' || dg.liveKw == null ? 'Not reporting' : 'Stale'}</b> · newest system report {fmtTime(dg.asOf)} ({dg.collection?.capturedAt ? `captured ${fmtTime(dg.collection.capturedAt)}` : ''}). Values below are last-known, not current; vendor zeros from non-communicating systems are shown as no data, never as zero output.</div>}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Stat label="Plant power" value={dg.liveKw == null ? <Missing why="No current measurement" /> : nf(dg.liveKw, 1)} unit="kW" sub={<>{nf(dg.utilizationPct, 1)}% of {nf(dg.capacityKwp, 1)} kWp</>} />
        <Stat label="Energy today" value={dg.today.quality === 'stale' ? <Missing why="Plant not reporting at capture" /> : nf(dg.today.kwh, 1)} unit="kWh" sub={`Specific yield ${nf(dg.specificYieldToday, 1)} kWh/kWp`} />
        <Stat label="Yesterday" value={dg.yesterday.quality === 'stale' || dg.yesterday.kwh == null ? <Missing /> : nf(dg.yesterday.kwh, 1)} unit="kWh" sub={fmtDate(dg.yesterday.date)} />
        <Stat label="Plane irradiance" value={nf(st.irradianceWm2, 0)} unit="W/m²" sub={`Weather station · ${fmtTime(st.asOf)}`} />
        <Stat label="Panel temperature" value={nf(st.panelTempC, 0)} unit="°C" tone={st.panelTempQuality === 'implausible' ? 'warn' : undefined}
          sub={st.panelTempQuality === 'implausible' ? <>Implausible at {nf(st.irradianceWm2, 0)} W/m². Kept as reported.</> : undefined} />
      </div>

      <Card title="System comparison" right={<AgeChip ageMinutes={systems[0]?.freshness.ageMinutes} stale={systems[0]?.freshness.stale} />} className="overflow-hidden">
        <div className="grid lg:grid-cols-5 gap-4">
          <div className="lg:col-span-2 h-60">
            <ResponsiveContainer width="100%" height="100%"><BarChart data={cmp} margin={{ left: -8, right: 8, top: 8 }}>
              <CartesianGrid stroke="var(--chart-grid)" vertical={false} /><XAxis dataKey="system" stroke="var(--chart-axis)" fontSize={10} /><YAxis stroke="var(--chart-axis)" fontSize={10} unit=" kW" width={55} />
              <Tooltip {...chartTip} formatter={(v: any) => `${nf(v, 1)} kW`} /><Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="capacity" name="Installed capacity" fill="var(--chart-cap)" radius={[2, 2, 0, 0]} /><Bar dataKey="power" name="Power now" fill="#f59e0b" radius={[2, 2, 0, 0]} />
            </BarChart></ResponsiveContainer>
          </div>
          <div className="lg:col-span-3 overflow-x-auto -mx-4 lg:mx-0">
            <table className="w-full min-w-[620px]"><thead><tr><Th>System</Th><Th right>Capacity kW</Th><Th right>Power kW</Th><Th right>Utilisation</Th><Th right>Today kWh</Th><Th right>kWh/kWp</Th><Th right>Inverters</Th></tr></thead>
              <tbody className="divide-y divide-slate-800/70">{systems.map((s) => (
                <tr key={s.code} onClick={() => nav.go('inverters', s.code)} className="hover:bg-slate-800/40 cursor-pointer" title="Open this system's inverters">
                  <Td><b className="text-white">{s.vendorRef}</b><div className="text-[10px] text-slate-500">since {s.commissioned ?? '—'}</div></Td>
                  <Td right>{nf(s.capacityKw, 1)}</Td><Td right><b>{nf(s.powerKw, 1)}</b></Td>
                  <Td right><div className="flex items-center justify-end gap-2"><div className="w-14 h-1.5 rounded bg-slate-800"><div className="h-1.5 rounded bg-amber-500" style={{ width: `${Math.min(100, s.utilizationPct ?? 0)}%` }} /></div>{nf(s.utilizationPct, 0)}%</div></Td>
                  <Td right title={s.energyTodayNote}>{nf(s.energyTodayKwh, 1)}</Td><Td right>{nf(s.specificYieldToday, 2)}</Td>
                  <Td right><span className={s.invertersReporting < s.invertersTotal ? 'text-rose-300 font-bold' : ''}>{s.invertersReporting}/{s.invertersTotal}</span></Td>
                </tr>))}</tbody></table>
            <p className="text-[10px] text-slate-600 px-3 pt-2">Today kWh sums only inverters that are communicating — non-communicating ones are excluded, not counted as zero. Click a system for its inverters.</p>
          </div>
        </div>
      </Card>

      <Card title="Intraday generation (kW, per system)" right={<span className="text-[10px] text-slate-500">IST · points are plotted at the vendor's own (irregular, 5/10-minute) timestamps</span>}>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%"><LineChart margin={{ left: -8, right: 12, top: 8 }}>
            <CartesianGrid stroke="var(--chart-grid)" /><XAxis type="number" dataKey="t" domain={['dataMin', 'dataMax']} tickFormatter={hhmm} stroke="var(--chart-axis)" fontSize={10} /><YAxis stroke="var(--chart-axis)" fontSize={10} unit=" kW" width={55} />
            <Tooltip {...chartTip} labelFormatter={(v) => hhmm(Number(v))} formatter={(v: any, n: any) => [`${nf(v, 1)} kW`, n]} /><Legend wrapperStyle={{ fontSize: 11 }} />
            {d.data.intraday.map((s: any, i: number) => <Line key={s.system} name={'Sys ' + shortSys(s.system)} data={s.points.map((p: any) => ({ t: t(p.t), kw: p.kw }))} dataKey="kw" stroke={COLORS[i]} dot={false} strokeWidth={1.8} isAnimationActive={false} connectNulls={false} />)}
          </LineChart></ResponsiveContainer>
        </div>
      </Card>

      <Card title="Irradiance (W/m²) — separate axis, separate unit" right={suspect.length > 0 && <Chip tone="warn">{suspect.length} suspect series</Chip>}>
        <div className="h-60">
          <ResponsiveContainer width="100%" height="100%"><LineChart margin={{ left: -8, right: 12, top: 8 }}>
            <CartesianGrid stroke="var(--chart-grid)" /><XAxis type="number" dataKey="t" domain={['dataMin', 'dataMax']} tickFormatter={hhmm} stroke="var(--chart-axis)" fontSize={10} /><YAxis stroke="var(--chart-axis)" fontSize={10} unit=" W/m²" width={70} />
            <Tooltip {...chartTip} labelFormatter={(v) => hhmm(Number(v))} formatter={(v: any, n: any) => [`${nf(v, 1)} W/m²`, n]} /><Legend wrapperStyle={{ fontSize: 11 }} />
            {real.map((g: any) => <Line key={g.system} name={g.system === 'PLANT_STATION' ? 'Weather station (latest)' : `${'Sys ' + shortSys(g.system)} pyranometer`} data={g.points.map((p: any) => ({ t: t(p.t), w: p.w }))} dataKey="w" stroke="#f59e0b" dot={g.points.length < 3} strokeWidth={2} isAnimationActive={false} />)}
            {suspect.map((g: any) => <Line key={g.system} name={`${'Sys ' + shortSys(g.system)} (suspect)`} data={g.points.filter((p: any) => p.quality !== 'suspect').map((p: any) => ({ t: t(p.t), w: p.w }))} dataKey="w" stroke="var(--chart-axis)" strokeDasharray="4 3" dot={false} isAnimationActive={false} />)}
          </LineChart></ResponsiveContainer>
        </div>
        <p className="text-[11px] text-amber-300/90 mt-2">{suspect.map((g: any) => shortSys(g.system)).join(', ')} report a constant 119.2 W/m² — flagged suspect and not plotted. Systems without an irradiance series are not plotted.</p>
      </Card>
    </div>
  );
}
