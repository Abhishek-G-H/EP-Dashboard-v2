import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Ban, CalendarRange, CloudDownload, History, Loader2, RotateCcw, Search } from 'lucide-react';
import { authHeaders } from '../../lib/session';
import { Card, Chip, Loading, Stat, Td, Th, chartTip, nf } from './ui';

// ---- DD/MM/YYYY <-> ISO (user-facing dates are inclusive IST calendar days; the server turns them into half-open intervals)
const parseDMY = (s: string): string | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s.trim()); if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`; return new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso ? iso : null;
};
const toDMY = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const istToday = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

const KEY = 'pmhbl_solar_filters_v1';
interface Saved { sites: string[]; from: string; to: string; resolution: string }
const loadSaved = (): Saved | null => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const COLORS = ['#f59e0b', '#38bdf8', '#34d399', '#a78bfa', '#f472b6', '#fb923c', '#22d3ee', '#a3e635', '#f87171', '#818cf8', '#2dd4bf', '#e879f9', '#facc15'];

async function api<T = any>(path: string, init?: RequestInit & { signal?: AbortSignal }): Promise<T> {
  const r = await fetch(`/api/solar/history${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(init?.headers ?? {}) } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body?.error ?? `HTTP ${r.status}`);
  return body as T;
}
const bucketLabel = (start: string, res: string) => res === 'year' ? start.slice(0, 4) : res === 'month' ? `${start.slice(5, 7)}/${start.slice(0, 4)}` : toDMY(start).slice(0, 5) + (res === 'week' ? ' (wk)' : '');

export function HistoricalView() {
  const sitesQ = useRef<AbortController | null>(null);
  const [sites, setSites] = useState<any[] | null>(null);
  const [today, setToday] = useState(istToday());
  const [diskGiB, setDiskGiB] = useState<number | null>(null);
  const saved = useMemo(loadSaved, []);
  const [sel, setSel] = useState<string[]>(saved?.sites ?? []);
  const [fromTxt, setFromTxt] = useState(saved?.from ? toDMY(saved.from) : toDMY(addDays(istToday(), -30)));
  const [toTxt, setToTxt] = useState(saved?.to ? toDMY(saved.to) : toDMY(addDays(istToday(), -1)));
  const [resolution, setResolution] = useState(saved?.resolution ?? 'auto');
  const [applied, setApplied] = useState<Saved | null>(null);
  const [series, setSeries] = useState<any>(null);
  const [cov, setCov] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [jobs, setJobs] = useState<Record<string, any>>({});
  const [toast, setToast] = useState<string | null>(null);

  const from = parseDMY(fromTxt), to = parseDMY(toTxt);
  const formErr = !from ? 'From date must be a real date in DD/MM/YYYY.' : !to ? 'To date must be a real date in DD/MM/YYYY.' : from > to ? 'From date must not be after To date.' : to > today ? `To date cannot be in the future (today is ${toDMY(today)} IST).` : sel.length === 0 ? 'Select at least one location.' : null;

  useEffect(() => {
    const c = new AbortController(); sitesQ.current = c;
    api('/sites', { signal: c.signal }).then((d) => { setSites(d.sites); setToday(d.today); setDiskGiB(d.diskFreeGiB); if (!sel.length && d.sites.length) setSel([d.sites.find((s: any) => s.vendor === 'esenz')?.code ?? d.sites[0].code]); }).catch((e) => !c.signal.aborted && setErr(e.message));
    return () => c.abort();
  }, []);

  const load = useCallback(async (p: Saved, signal?: AbortSignal) => {
    setLoading(true); setErr(null);
    try {
      const q = `from=${p.from}&to=${p.to}`;
      const [s, ...c] = await Promise.all([
        api(`/series?sites=${encodeURIComponent(p.sites.join(','))}&${q}&resolution=${p.resolution}`, { signal }),
        ...p.sites.map((code) => api(`/coverage?site=${encodeURIComponent(code)}&${q}`, { signal })),
      ]);
      setSeries(s); setCov(Object.fromEntries(c.map((x: any) => [x.site, x])));
    } catch (e: any) { if (!signal?.aborted) setErr(e.message); } finally { if (!signal?.aborted) setLoading(false); }
  }, []);

  // Apply cancels any obsolete in-flight request.
  const reqRef = useRef<AbortController | null>(null);
  const apply = useCallback(() => {
    if (formErr || !from || !to) return;
    const p: Saved = { sites: sel, from, to, resolution };
    localStorage.setItem(KEY, JSON.stringify(p)); setApplied(p);
    reqRef.current?.abort(); const c = new AbortController(); reqRef.current = c; void load(p, c.signal);
  }, [formErr, from, to, sel, resolution, load]);
  useEffect(() => () => reqRef.current?.abort(), []);

  const reset = () => { setSel(sites?.length ? [sites.find((s) => s.vendor === 'esenz')?.code ?? sites[0].code] : []); setFromTxt(toDMY(addDays(today, -30))); setToTxt(toDMY(addDays(today, -1))); setResolution('auto'); localStorage.removeItem(KEY); setApplied(null); setSeries(null); setCov({}); setErr(null); };
  const shortcut = (f: string, t: string) => { setFromTxt(toDMY(f)); setToTxt(toDMY(t)); };
  const focusSite = sites?.find((s) => s.code === sel[0]);

  // ---- sync jobs. Polling runs ONLY while a job is active, then stops.
  const startJob = async (kind: 'sync' | 'discover', code: string) => {
    if (!applied) return;
    try {
      const d = await api(kind === 'sync' ? '/sync' : '/discover', { method: 'POST', body: JSON.stringify({ site: code, from: applied.from, to: applied.to }) });
      setJobs((j) => ({ ...j, [code]: d.job })); setToast(null);
    } catch (e: any) { setToast(`${code}: ${e.message}`); }
  };
  const act = async (code: string, id: number, what: 'cancel' | 'retry') => {
    try { const d = await api(`/jobs/${id}/${what}`, { method: 'POST' }); setJobs((j) => ({ ...j, [code]: d.job })); } catch (e: any) { setToast(`${code}: ${e.message}`); }
  };
  const activeKey = Object.entries(jobs as Record<string, any>).filter(([, j]) => j && (j.status === 'queued' || j.status === 'running')).map(([k, j]) => `${k}:${j.id}`).join('|');
  useEffect(() => {
    if (!activeKey) return;
    const t = setInterval(async () => {
      for (const part of activeKey.split('|')) {
        const [code, id] = part.split(':');
        try {
          const j = await api(`/jobs/${id}`); setJobs((x) => ({ ...x, [code]: j }));
          if (j.status !== 'queued' && j.status !== 'running' && applied) { reqRef.current?.abort(); const c = new AbortController(); reqRef.current = c; void load(applied, c.signal); }
        } catch { /* transient; the next tick retries while the job is active */ }
      }
    }, 2000);
    return () => clearInterval(t);
  }, [activeKey, applied, load]);

  const rows = useMemo(() => {
    if (!series) return [];
    const m = new Map<string, any>();
    for (const s of series.series) for (const p of s.points) { const r = m.get(p.start) ?? { start: p.start }; r[s.site] = p.kwh; r[`${s.site}__partial`] = p.partial; m.set(p.start, r); }
    return [...m.values()].sort((a, b) => (a.start < b.start ? -1 : 1));
  }, [series]);
  const res = series?.resolution;

  return (
    <div className="space-y-4" data-testid="historical-view">
      <Card title={<span className="flex items-center gap-2"><CalendarRange className="w-3.5 h-3.5" />Historical filters</span>}
        right={diskGiB != null ? <Chip tone={diskGiB < 2 ? 'warn' : 'mute'} title="Free disk on the host running the app">{diskGiB} GiB free</Chip> : undefined}>
        <div className="space-y-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">Locations ({sel.length} selected)</div>
            {!sites ? <Loading what="locations" /> : (
              <div className="flex flex-wrap gap-1.5" data-testid="location-picker">
                {sites.map((s) => { const on = sel.includes(s.code); return (
                  <button key={s.code} onClick={() => setSel(on ? sel.filter((c) => c !== s.code) : [...sel, s.code].slice(0, 6))}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${on ? 'bg-amber-500 text-slate-950 border-amber-500' : 'border-slate-700 text-slate-400 hover:text-white'}`}
                    title={`${s.name} · ${s.vendor}${s.firstStored ? ` · stored ${toDMY(s.firstStored)} → ${toDMY(s.lastStored)}` : ' · nothing stored yet'}`}>{s.code}</button>); })}
              </div>)}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex flex-col gap-1">From (DD/MM/YYYY)
              <input value={fromTxt} onChange={(e) => setFromTxt(e.target.value)} placeholder="DD/MM/YYYY" inputMode="numeric" aria-label="From date" className={`glass-input w-32 px-2 py-1.5 rounded-lg text-xs font-mono ${from ? '' : 'border-rose-500'}`} /></label>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex flex-col gap-1">To (DD/MM/YYYY)
              <input value={toTxt} onChange={(e) => setToTxt(e.target.value)} placeholder="DD/MM/YYYY" inputMode="numeric" aria-label="To date" className={`glass-input w-32 px-2 py-1.5 rounded-lg text-xs font-mono ${to ? '' : 'border-rose-500'}`} /></label>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex flex-col gap-1">Resolution
              <select value={resolution} onChange={(e) => setResolution(e.target.value)} aria-label="Resolution" className="glass-input px-2 py-1.5 rounded-lg text-xs">
                <option value="auto">Auto (by range)</option><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option><option value="year">Yearly</option></select></label>
            <button onClick={apply} disabled={!!formErr} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500 text-slate-950 disabled:opacity-40 flex items-center gap-1.5"><Search className="w-3.5 h-3.5" />Apply filters</button>
            <button onClick={reset} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-700 text-slate-300 flex items-center gap-1.5"><RotateCcw className="w-3.5 h-3.5" />Reset</button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            <span className="uppercase font-bold text-slate-500">Shortcuts (fill the dates above)</span>
            {[['Last 7 days', addDays(today, -7), addDays(today, -1)], ['Last 30 days', addDays(today, -30), addDays(today, -1)], ['Last 90 days', addDays(today, -90), addDays(today, -1)], ['Last 12 months', addDays(today, -365), addDays(today, -1)]].map(([l, f, t]) => (
              <button key={l} onClick={() => shortcut(f, t)} className="px-2 py-0.5 rounded border border-slate-700 text-slate-400 hover:text-white">{l}</button>))}
            <button disabled={!focusSite?.vendorEarliest && !focusSite?.firstStored} onClick={() => shortcut(focusSite.vendorEarliest ?? focusSite.firstStored, addDays(today, -1))}
              title={focusSite?.vendorEarliest ? 'Earliest vendor-verified date for the first selected location' : focusSite?.firstStored ? 'Earliest stored date (vendor earliest not yet discovered)' : 'Run "Discover earliest history" first'}
              className="px-2 py-0.5 rounded border border-amber-500/50 text-amber-300 disabled:opacity-40">Earliest available{focusSite?.vendorEarliest ? ` (${toDMY(focusSite.vendorEarliest)})` : focusSite?.firstStored ? ' (stored)' : ''}</button>
          </div>
          {formErr && <div className="text-[11px] text-rose-400" role="alert">{formErr}</div>}
          {toast && <div className="text-[11px] text-rose-400" role="alert">{toast}</div>}
        </div>
      </Card>

      {err && <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 text-xs text-rose-300">{err}</div>}
      {!applied && !err && <div className="text-xs text-slate-500 py-8 text-center">Choose locations and a date range, then press <b>Apply filters</b>. The range is never changed for you.</div>}
      {loading && !series && <Loading what="history" />}

      {applied && series && (<>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {series.series.slice(0, 4).map((s: any) => { const c = cov[s.site]; const tot = s.points.reduce((a: number, p: any) => a + (p.kwh ?? 0), 0); const any = s.points.some((p: any) => p.kwh !== null);
            return <React.Fragment key={s.site}><Stat label={`${s.site} · energy in range`} value={any ? nf(tot, 0) : 'no data'} unit={any ? 'kWh' : undefined}
              sub={c ? `${c.totals.stored} stored · ${c.totals.missing} missing${c.totals.confirmedAbsent ? ` · ${c.totals.confirmedAbsent} vendor-absent` : ''}` : '…'} tone={c?.totals.missing ? 'warn' : undefined} /></React.Fragment>; })}
        </div>
        <Card title={<span className="flex items-center gap-2"><History className="w-3.5 h-3.5" />Energy generated · {toDMY(applied.from)} → {toDMY(applied.to)}</span>}
          right={res && <div className="flex gap-1.5"><Chip tone="info" title={res.auto ? 'Chosen automatically from the length of the range' : 'Chosen by you'}>{res.effective} resolution{res.auto ? ' (auto)' : ''}</Chip>{loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />}</div>}>
          {res?.note && <div className="mb-2 text-[11px] text-amber-300/90" data-testid="resolution-note">{res.note}</div>}
          <div className="h-72" data-testid="historical-chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="start" tickFormatter={(v) => bucketLabel(v, res?.effective)} stroke="var(--chart-axis)" tick={{ fontSize: 10, fill: 'var(--chart-axis)' }} minTickGap={24} />
                <YAxis stroke="var(--chart-axis)" tick={{ fontSize: 10, fill: 'var(--chart-axis)' }} width={56} tickFormatter={(v) => nf(v, 0)} label={{ value: 'kWh', angle: -90, position: 'insideLeft', fill: 'var(--chart-axis)', fontSize: 10 }} />
                <Tooltip {...chartTip} labelFormatter={(v) => `${res?.effective === 'week' ? 'Week of ' : ''}${toDMY(String(v))}`} formatter={(v: any, n: any, p: any) => [`${nf(v as number, 1)} kWh${p?.payload?.[`${n}__partial`] ? ' (partial)' : ''}`, n]} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {series.series.map((s: any, i: number) => <Line key={s.site} type="monotone" dataKey={s.site} stroke={COLORS[i % COLORS.length]} strokeWidth={2} dot={rows.length <= 45} connectNulls={false} isAnimationActive={false} />)}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 text-[10px] text-slate-500">Gaps are real gaps: a period with no stored data is never drawn as 0. One unit (kWh), one axis. Energy is summed from non-overlapping daily totals only.</div>
        </Card>

        <Card title="Local coverage and synchronization (database-first)">
          <div className="overflow-x-auto"><table className="w-full min-w-[820px]" data-testid="coverage-table">
            <thead><tr className="text-left"><Th>Location</Th><Th right>Stored days</Th><Th right>Missing</Th><Th right>Vendor-absent or carried-forward</Th><Th right>Coverage</Th><Th>Stored span</Th><Th>Sync</Th></tr></thead>
            <tbody>{applied.sites.map((code) => { const c = cov[code]; const j = jobs[code]; const site = sites?.find((s) => s.code === code); const active = j && (j.status === 'queued' || j.status === 'running');
              return (<React.Fragment key={code}>
                <tr className="border-t border-slate-800">
                  <Td><b className="text-white">{code}</b> <span className="text-slate-500 text-[10px]">{site?.vendor}</span></Td>
                  <Td right mono>{c ? c.totals.stored : '…'}</Td><Td right mono>{c ? <span className={c.totals.missing ? 'text-amber-300' : ''}>{c.totals.missing}</span> : '…'}</Td>
                  <Td right mono>{c ? c.totals.confirmedAbsent : '…'}</Td>
                  <Td right mono>{c ? (c.totals.coveragePct === null ? 'n/a' : `${c.totals.coveragePct}%`) : '…'}</Td>
                  <Td>{c?.systems?.length ? (() => { const f = c.systems.map((s: any) => s.firstStored).filter(Boolean).sort()[0]; const l = c.systems.map((s: any) => s.lastStored).filter(Boolean).sort().at(-1); return f ? `${toDMY(f)} → ${toDMY(l)}` : 'nothing stored in range'; })() : '…'}</Td>
                  <Td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button disabled={!!active || !c?.syncable || site?.syncAvailable === false} onClick={() => startJob('sync', code)} title={site?.syncBlockedReason ?? (c?.syncable ? 'Fetch only the missing days from the vendor' : 'Nothing missing in this range')}
                        className="px-2 py-1 rounded-lg text-[11px] font-bold bg-sky-500 text-slate-950 disabled:opacity-40 flex items-center gap-1"><CloudDownload className="w-3 h-3" />Sync missing</button>
                      {site?.vendor === 'esenz' && <button disabled={!!active || site?.syncAvailable === false} onClick={() => startJob('discover', code)} className="px-2 py-1 rounded-lg text-[11px] font-semibold border border-slate-700 text-slate-300 disabled:opacity-40">Discover earliest</button>}
                      {active && <button onClick={() => act(code, j.id, 'cancel')} className="px-2 py-1 rounded-lg text-[11px] font-semibold border border-rose-500/40 text-rose-300 flex items-center gap-1"><Ban className="w-3 h-3" />Cancel</button>}
                      {j && j.status === 'failed' && <button onClick={() => act(code, j.id, 'retry')} className="px-2 py-1 rounded-lg text-[11px] font-semibold border border-amber-500/40 text-amber-300">Retry</button>}
                    </div>
                    {site?.syncAvailable === false && <div className="text-[10px] text-slate-500 mt-1">{site.syncBlockedReason}</div>}
                  </Td>
                </tr>
                {(j || (c && c.systems.some((s: any) => s.missingRanges.length))) && <tr><td colSpan={7} className="pb-3 px-3">
                  {j && <div className="text-[11px] mt-1 flex flex-wrap items-center gap-2" data-testid={`job-${code}`}>
                    <Chip tone={j.status === 'succeeded' ? 'ok' : j.status === 'failed' ? 'bad' : j.status === 'cancelled' ? 'mute' : 'info'}>{j.kind} job #{j.id} · {j.status}</Chip>
                    <span className="text-slate-400">{j.chunksDone}/{j.chunksTotal} requests · {j.rowsUpserted} rows saved{j.plan?.missingDays != null ? ` · planned ${j.plan.missingDays} missing days (~${nf((j.plan.estimatedBytes ?? 0) / 1024, 0)} KiB)` : ''}</span>
                    {j.chunksTotal === 0 && j.status === 'succeeded' && <span className="text-emerald-400">Nothing to fetch: everything in this range is already stored or confirmed absent.</span>}
                    {j.error && <span className="text-rose-400">{j.error}</span>}
                  </div>}
                  {c && c.systems.some((s: any) => s.missingRanges.length) && <details className="mt-1"><summary className="text-[11px] text-amber-300 cursor-pointer">View missing periods ({c.totals.missing} days)</summary>
                    <ul className="text-[11px] text-slate-400 mt-1 space-y-0.5">{c.systems.flatMap((s: any) => s.missingRanges.slice(0, 40).map((r: any) => <li key={`${s.system}${r.from}`} className="font-mono">{s.system}: {toDMY(r.from)}{r.to !== r.from ? ` → ${toDMY(r.to)}` : ''} ({r.days} d)</li>))}</ul></details>}
                </td></tr>}
              </React.Fragment>); })}</tbody></table></div>
          <p className="text-[10px] text-slate-500 mt-2">Sync is user-triggered only (no background polling), bounded per request, and re-running it never duplicates data. “Vendor-absent” days were requested and the vendor returned no value; they are not treated as zero.</p>
        </Card>
      </>)}
    </div>
  );
}
