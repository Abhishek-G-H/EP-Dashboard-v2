import React, { useRef } from 'react';
import { Ban, CalendarDays, CloudDownload, Loader2, RotateCcw, Search } from 'lucide-react';
import { addDays, inType, parseDMY, toDMY, useFilters, type LocType } from '../../lib/solarFilters';
import { Chip } from './ui';

/** Text field that accepts DD/MM/YYYY by hand and also opens the browser's calendar. The stored value is ISO. */
function DateField({ label, value, onChange, max }: { label: string; value: string; onChange: (iso: string) => void; max: string }) {
  const [txt, setTxt] = React.useState(toDMY(value)); const native = useRef<HTMLInputElement>(null);
  React.useEffect(() => { if (value) setTxt(toDMY(value)); }, [value]);
  const ok = parseDMY(txt) !== null;
  return (
    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex flex-col gap-1">{label}
      <span className="relative inline-flex">
        <input value={txt} aria-label={label} placeholder="DD/MM/YYYY" inputMode="numeric" onChange={(e) => { setTxt(e.target.value); onChange(parseDMY(e.target.value) ?? ''); }}
          className={`glass-input w-32 pl-2 pr-8 py-1.5 rounded-lg text-xs font-mono ${ok ? '' : 'border-rose-500'}`} />
        <button type="button" aria-label={`${label} calendar`} title="Pick from calendar" onClick={() => { try { native.current?.showPicker(); } catch { native.current?.focus(); } }} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-amber-400"><CalendarDays className="w-3.5 h-3.5" /></button>
        <input ref={native} type="date" tabIndex={-1} aria-hidden max={max} value={value} onChange={(e) => e.target.value && onChange(e.target.value)} className="absolute right-0 top-full w-0 h-0 opacity-0 pointer-events-none" />
      </span>
    </label>
  );
}

const LOC_TYPES: { id: LocType; label: string }[] = [{ id: 'all', label: 'All locations' }, { id: 'plants', label: 'Solar plants' }, { id: 'bess', label: 'BESS Solar' }];
const seg = (on: boolean) => `px-2.5 py-1 rounded-lg text-[11px] font-semibold ${on ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-slate-200'}`;

export function SharedFilterBar() {
  const f = useFilters(); const { draft, applied, sites, today } = f;
  const period = applied.mode === 'period';
  const pool = sites.filter((s) => inType(s, draft.locType));
  const toggle = (code: string) => f.setDraft({ sites: draft.sites.includes(code) ? draft.sites.filter((c) => c !== code) : [...draft.sites, code] });
  const first = sites.find((s) => f.draftScope[0] === s.code);
  const earliest = first?.vendorEarliest ?? first?.firstStored ?? null;
  const preset = (from: string, to: string) => f.setDraft({ from, to });
  const year = today.slice(0, 4);
  return (
    <section className="rounded-xl bg-slate-900/90 border border-slate-800 p-3 space-y-2.5" data-testid="shared-filter-bar" aria-label="Solar Command Centre filters">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-1 p-0.5 rounded-xl bg-slate-950/50 border border-slate-800" role="group" aria-label="Data mode">
          <button className={seg(!period)} aria-pressed={!period} onClick={() => f.setMode('latest')} title="Latest captured values, as before">Latest Snapshot</button>
          <button className={seg(period)} aria-pressed={period} onClick={() => f.setMode('period')} title="KPIs, tables and charts use the From/To dates below">Historical Period</button>
        </div>
        <div className="flex items-center gap-1 p-0.5 rounded-xl bg-slate-950/50 border border-slate-800" role="group" aria-label="Location type">
          {LOC_TYPES.map((t) => <button key={t.id} className={seg(draft.locType === t.id)} aria-pressed={draft.locType === t.id} onClick={() => f.setDraft({ locType: t.id, sites: draft.sites.filter((c) => inType(sites.find((s) => s.code === c)!, t.id)) })}>{t.label}</button>)}
        </div>
        <span className="text-[10px] text-slate-500">{f.draftScope.length} of {sites.length} locations selected · reporting timezone Asia/Kolkata</span>
        {f.diskGiB != null && <span className="ml-auto"><Chip tone={f.diskGiB < 2 ? 'warn' : 'mute'} title="Free disk on the host running the app">{f.diskGiB} GiB free</Chip></span>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5" data-testid="location-picker">
        <button onClick={() => f.setDraft({ sites: [] })} aria-pressed={draft.sites.length === 0} className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${draft.sites.length === 0 ? 'bg-amber-500 text-slate-950 border-amber-500' : 'border-slate-700 text-slate-400 hover:text-white'}`}>{draft.locType === 'all' ? 'All' : `All ${draft.locType === 'plants' ? 'plants' : 'stations'}`}</button>
        {pool.map((s) => { const on = draft.sites.includes(s.code); return (
          <button key={s.code} onClick={() => toggle(s.code)} aria-pressed={on} title={`${s.name} · ${s.vendor}${s.firstStored ? ` · stored ${toDMY(s.firstStored)} → ${toDMY(s.lastStored!)}` : ' · nothing stored yet'}`}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${on ? 'bg-amber-500 text-slate-950 border-amber-500' : 'border-slate-700 text-slate-400 hover:text-white'}`}>{s.code}</button>); })}
      </div>
      <div className={`flex flex-wrap items-end gap-3 ${period ? '' : 'opacity-60'}`} title={period ? undefined : 'Dates apply in Historical Period mode and on the Historical tab'}>
        <DateField label="From (DD/MM/YYYY)" value={draft.from} max={today} onChange={(iso) => f.setDraft({ from: iso })} />
        <DateField label="To (DD/MM/YYYY)" value={draft.to} max={today} onChange={(iso) => f.setDraft({ to: iso })} />
        <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex flex-col gap-1">Resolution
          <select value={draft.resolution} onChange={(e) => f.setDraft({ resolution: e.target.value })} aria-label="Resolution" className="glass-input px-2 py-1.5 rounded-lg text-xs" title="Finer than daily is not stored; it is shown daily with a note, never estimated">
            <option value="auto">Auto (by range)</option><option value="native">Native (5-min)</option><option value="hour">Hourly</option><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option><option value="year">Yearly</option></select></label>
        <button onClick={f.apply} disabled={!!f.formErr} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500 text-slate-950 disabled:opacity-40 flex items-center gap-1.5"><Search className="w-3.5 h-3.5" />Apply</button>
        <button onClick={f.reset} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-700 text-slate-300 flex items-center gap-1.5"><RotateCcw className="w-3.5 h-3.5" />Reset</button>
        <button onClick={f.syncMissing} disabled={f.sync.running || f.scope.length === 0} title="Fetch only the missing days from the vendors for the APPLIED range and locations"
          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-500 text-slate-950 disabled:opacity-40 flex items-center gap-1.5">{f.sync.running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CloudDownload className="w-3.5 h-3.5" />}Sync missing data</button>
        {f.sync.running && <button onClick={f.cancelSync} className="px-2 py-1.5 rounded-lg text-xs font-semibold border border-rose-500/40 text-rose-300 flex items-center gap-1"><Ban className="w-3 h-3" />Cancel</button>}
        {f.dirty && <span className="text-[10px] text-amber-300" data-testid="unapplied">Changes not applied yet</span>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
        <span className="uppercase font-bold text-slate-500">Presets</span>
        {([['Today', today, today], ['Yesterday', addDays(today, -1), addDays(today, -1)], ['Last 7 days', addDays(today, -7), addDays(today, -1)], ['Last 30 days', addDays(today, -30), addDays(today, -1)], ['This year', `${year}-01-01`, addDays(today, -1)]] as const).map(([l, a, b]) => (
          <button key={l} onClick={() => preset(a, b)} className="px-2 py-0.5 rounded border border-slate-700 text-slate-400 hover:text-white">{l}</button>))}
        <button disabled={!earliest} onClick={() => earliest && preset(earliest, addDays(today, -1))} title={first?.vendorEarliest ? 'Earliest vendor-verified date for the first selected location' : earliest ? 'Earliest stored date (vendor earliest not yet discovered)' : 'Run "Discover earliest" on the Historical tab first'}
          className="px-2 py-0.5 rounded border border-amber-500/50 text-amber-300 disabled:opacity-40">Earliest available{first?.vendorEarliest ? ` (${toDMY(first.vendorEarliest)})` : earliest ? ' (stored)' : ''}</button>
        {f.sitesError && <span className="text-rose-400">{f.sitesError}</span>}
      </div>
      {f.formErr && <div className="text-[11px] text-rose-400" role="alert">{f.formErr}</div>}
      {(f.sync.lines.length > 0 || f.sync.message) && (
        <div className="text-[11px] flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="sync-status">
          {f.sync.lines.map((l) => <span key={l.site} className="flex items-center gap-1.5"><Chip tone={l.tone}>{l.site}</Chip><span className="text-slate-400">{l.text}</span></span>)}
          {f.sync.message && <span className="text-slate-300 font-semibold">{f.sync.message}</span>}
        </div>)}
      {period && <div className="text-[11px] text-slate-400" data-testid="applied-summary">Applied: <b className="text-slate-200">{toDMY(applied.from)} → {toDMY(applied.to)}</b> · {f.scope.length} location{f.scope.length === 1 ? '' : 's'} · resolution {applied.resolution === 'auto' ? 'auto' : applied.resolution}</div>}
    </section>
  );
}
