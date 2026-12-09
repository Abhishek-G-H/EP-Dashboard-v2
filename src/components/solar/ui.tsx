import React, { useCallback, useEffect, useState } from 'react';

import { authHeaders as sessionHeaders } from '../../lib/session';

// ---------- data hook (the frontend only ever talks to the unified /api/solar API)
export function useSolar<T = any>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true); setError(null);
    try {
      const r = await fetch(`/api/solar${path}`, { headers: sessionHeaders() });
      if (r.status === 401) throw new Error('Session expired or missing. Sign out and sign in again to view solar data.');
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setData(await r.json());
    } catch (e: any) { setError(e?.message ?? 'Request failed'); } finally { setLoading(false); }
  }, [path]);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load };
}

/** Vendor system id without its plant prefix (DEV-1816 -> 1816). Studer codes such as SV-05-SYS are left alone. */
export const shortSys = (c: string) => c.replace(/^[A-Z]{3}-(?=\d)/, '');

// ---------- formatting (reporting timezone: Asia/Kolkata)
export const nf = (n: number | null | undefined, dp = 1) => (n == null ? '—' : n.toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp }));
export const fmtTime = (t: string | null | undefined) => (t ? new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) + ' IST' : '—');
export const hhmm = (t: string | number) => new Date(t).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });
export const fmtDate = (d: string | null | undefined) => (d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { timeZone: 'UTC', day: '2-digit', month: 'short' }) : '—');
export const age = (m: number | null | undefined) => (m == null ? 'unknown age' : m < 60 ? `${m} min old` : m < 2880 ? `${Math.round(m / 60)} h old` : `${Math.round(m / 1440)} d old`);

// ---------- primitives
export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'mute';
const toneCls: Record<Tone, string> = {
  ok: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
  warn: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
  bad: 'bg-rose-500/10 text-rose-300 border-rose-500/30',
  info: 'bg-sky-500/10 text-sky-300 border-sky-500/30',
  mute: 'bg-slate-700/40 text-slate-400 border-slate-600/50',
};
export const Chip = ({ tone = 'mute', children, title }: { tone?: Tone; children: React.ReactNode; title?: string }) => (
  <span title={title} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap ${toneCls[tone]}`}>{children}</span>
);
export const Card = ({ title, right, children, className = '' }: { title?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string }) => (
  <section className={`rounded-xl bg-slate-900/90 border border-slate-800 ${className}`}>
    {(title || right) && <header className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-800"><h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">{title}</h3><div className="flex items-center gap-2">{right}</div></header>}
    <div className="p-4">{children}</div>
  </section>
);
export const Stat = ({ label, value, unit, sub, tone }: { label: string; value: React.ReactNode; unit?: string; sub?: React.ReactNode; tone?: Tone }) => (
  <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5 flex flex-col gap-1 min-w-0">
    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</div>
    <div className="flex items-baseline gap-1.5"><span className={`text-2xl font-black tabular-nums tracking-tight ${tone === 'warn' ? 'text-amber-300' : tone === 'bad' ? 'text-rose-300' : 'text-white'}`}>{value}</span>{unit && <span className="text-xs text-slate-400 font-medium">{unit}</span>}</div>
    {sub && <div className="text-[11px] leading-snug text-slate-400">{sub}</div>}
  </div>
);
export const Missing = ({ why = 'No measurement' }: { why?: string }) => <span title={why} className="text-slate-600 italic">no data</span>;
export const AgeChip = ({ ageMinutes, stale }: { ageMinutes: number | null; stale: boolean }) => (
  <Chip tone={stale ? 'warn' : 'ok'} title={stale ? 'Older than the 30-minute freshness limit' : 'Within the 30-minute freshness limit'}>{stale ? 'Stale' : 'Fresh'} · {age(ageMinutes)}</Chip>
);
export const Loading = ({ what }: { what: string }) => <div className="text-xs text-slate-500 py-10 text-center">Loading {what}…</div>;
export const ErrorBox = ({ error, retry }: { error: string; retry: () => void }) => (
  <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 text-xs text-rose-300 flex items-center justify-between"><span>Could not load solar data ({error}).</span><button onClick={retry} className="px-2 py-1 rounded border border-rose-500/40 hover:bg-rose-500/10">Retry</button></div>
);
export const Th = ({ children, right }: { children?: React.ReactNode; right?: boolean }) => <th className={`px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-slate-500 ${right ? 'text-right' : 'text-left'} whitespace-nowrap`}>{children}</th>;
export const Td = ({ children, right, mono, className = '', title }: { children?: React.ReactNode; right?: boolean; mono?: boolean; className?: string; title?: string }) => <td title={title} className={`px-3 py-2 text-xs text-slate-200 ${right ? 'text-right tabular-nums' : ''} ${mono ? 'font-mono' : ''} ${className}`}>{children}</td>;
export const chartTip = { contentStyle: { background: 'var(--chart-tip-bg)', border: '1px solid var(--chart-tip-border)', borderRadius: 8, fontSize: 11, color: 'var(--chart-tip-text)' }, labelStyle: { color: 'var(--chart-axis)' }, itemStyle: { color: 'var(--chart-tip-text)' }, cursor: { fill: 'var(--chart-cursor)' } };
export const STATE: Record<string, { label: string; tone: Tone; hint: string }> = {
  producing: { label: 'Producing', tone: 'ok', hint: 'Communicating and reporting power' },
  zero_output: { label: 'Zero output', tone: 'info', hint: 'Communicating and reporting a real 0 kW' },
  missing: { label: 'No measurement', tone: 'mute', hint: 'No valid measurement and no vendor explanation' },
  stale: { label: 'Stale', tone: 'warn', hint: 'The system last reported long before the capture; readings are historical, not current' },
  comm_failure: { label: 'Comm failure', tone: 'bad', hint: 'Vendor reports the device is not communicating; its zeros are not measurements' },
  vendor_alarm: { label: 'Vendor alarm', tone: 'warn', hint: 'Alarm reported by the vendor; not confirmed by an engineer' },
  unrecognized_status: { label: 'Unrecognised status', tone: 'warn', hint: 'Vendor status code with no documented meaning in the capture' },
};
