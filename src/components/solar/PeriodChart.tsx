import React from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { chartTip, nf } from './ui';
import { toDMY } from '../../lib/solarFilters';

export const SERIES_COLORS = ['#f59e0b', '#38bdf8', '#34d399', '#a78bfa', '#f472b6', '#fb923c', '#22d3ee', '#a3e635', '#f87171', '#818cf8', '#2dd4bf', '#e879f9', '#facc15'];
export const bucketLabel = (start: string, res?: string) => res === 'year' ? start.slice(0, 4) : res === 'month' ? `${start.slice(5, 7)}/${start.slice(0, 4)}` : toDMY(start).slice(0, 5) + (res === 'week' ? ' (wk)' : '');

export interface ChartSeries { key: string; name: string; color?: string; points: { start: string; kwh: number | null; partial?: boolean; calendarPartial?: boolean }[] }
/** One unit (kWh), one Y-axis. Gaps stay gaps (connectNulls=false). A hollow dot marks an incomplete period (missing days, or a week/month/year cut by the selected dates). */
export function PeriodChart({ series, resolution, height = 288, unit = 'kWh' }: { series: ChartSeries[]; resolution?: string; height?: number; unit?: string }) {
  const rows = React.useMemo(() => {
    const m = new Map<string, any>();
    for (const s of series) for (const p of s.points) { const r = m.get(p.start) ?? { start: p.start }; r[s.key] = p.kwh; r[`${s.key}__inc`] = !!(p.partial || p.calendarPartial); m.set(p.start, r); }
    return [...m.values()].sort((a, b) => (a.start < b.start ? -1 : 1));
  }, [series]);
  const showDots = rows.length <= 60;
  const dot = (color: string, key: string) => (p: any) => {
    const { cx, cy, payload } = p; const k = `${key}-${payload?.start}`;
    if (cx == null || cy == null || payload?.[key] == null) return <g key={k} />;
    const inc = payload[`${key}__inc`];
    if (!inc && !showDots) return <g key={k} />;
    return <circle key={k} cx={cx} cy={cy} r={inc ? 4 : 3} fill={inc ? 'var(--chart-dot-hollow, #0f172a)' : color} stroke={color} strokeWidth={2} />;
  };
  return (
    <div style={{ height }} data-testid="period-chart">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="start" tickFormatter={(v) => bucketLabel(v, resolution)} stroke="var(--chart-axis)" tick={{ fontSize: 10, fill: 'var(--chart-axis)' }} minTickGap={24} />
          <YAxis stroke="var(--chart-axis)" tick={{ fontSize: 10, fill: 'var(--chart-axis)' }} width={74} tickFormatter={(v) => nf(v, 0)}
            label={{ value: unit, angle: -90, position: 'insideLeft', offset: 2, style: { textAnchor: 'middle', fill: 'var(--chart-axis)', fontSize: 10 } }} />
          <Tooltip {...chartTip} labelFormatter={(v) => `${resolution === 'week' ? 'Week of ' : resolution === 'month' ? 'Month of ' : resolution === 'year' ? 'Year ' : ''}${toDMY(String(v))}`}
            formatter={(v: any, n: any, p: any) => { const s = series.find((x) => x.name === n); return [`${nf(v as number, 1)} ${unit}${s && p?.payload?.[`${s.key}__inc`] ? ' (incomplete period)' : ''}`, n]; }} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          {series.map((s, i) => { const c = s.color ?? SERIES_COLORS[i % SERIES_COLORS.length]; return <Line key={s.key} name={s.name} type="monotone" dataKey={s.key} stroke={c} strokeWidth={2} dot={dot(c, s.key)} activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={false} />; })}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
