import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { authHeaders } from './session';

// ---- dates. User-facing dates are DD/MM/YYYY inclusive Asia/Kolkata calendar days; the API takes ISO.
export const parseDMY = (s: string): string | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s.trim()); if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`; return new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso ? iso : null;
};
export const toDMY = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const istToday = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

export async function hapi<T = any>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`/api/solar/history${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(init?.headers ?? {}) } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body?.error ?? `HTTP ${r.status}`);
  return body as T;
}

export type Mode = 'latest' | 'period';
export type LocType = 'all' | 'plants' | 'bess';
export interface Filters { mode: Mode; locType: LocType; sites: string[]; from: string; to: string; resolution: string }
export interface SiteInfo { code: string; name: string; vendor: 'esenz' | 'studer'; kind: string; firstStored: string | null; lastStored: string | null; vendorEarliest: string | null; syncAvailable: boolean; syncBlockedReason: string | null }
export interface SyncStatus { running: boolean; lines: { site: string; text: string; tone: 'ok' | 'warn' | 'bad' | 'info' }[]; message: string | null }

const KEY = 'pmhbl_solar_filters_v2';
const defaults = (today: string): Filters => ({ mode: 'latest', locType: 'all', sites: [], from: addDays(today, -30), to: addDays(today, -1), resolution: 'auto' });
const load = (): Filters | null => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && v.from && v.to ? v : null; } catch { return null; } };

interface Ctx {
  sites: SiteInfo[]; today: string; diskGiB: number | null; sitesError: string | null;
  applied: Filters; draft: Filters; setDraft: (f: Partial<Filters>) => void; apply: () => void; reset: () => void; setMode: (m: Mode) => void;
  formErr: string | null; dirty: boolean;
  /** Location codes the applied filters select (empty selection = every location of the chosen type). */
  scope: string[]; draftScope: string[];
  version: number; bump: () => void;
  sync: SyncStatus; syncMissing: () => Promise<void>; cancelSync: () => void;
}
const FilterCtx = createContext<Ctx | null>(null);
export const useFilters = () => { const c = useContext(FilterCtx); if (!c) throw new Error('useFilters outside SolarFilterProvider'); return c; };
export const inType = (s: SiteInfo, t: LocType) => t === 'all' || (t === 'plants' ? s.vendor === 'esenz' : s.vendor === 'studer');
export const scopeOf = (sites: SiteInfo[], f: Filters) => { const pool = sites.filter((s) => inType(s, f.locType)).map((s) => s.code); return f.sites.length ? pool.filter((c) => f.sites.includes(c)) : pool; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function SolarFilterProvider({ children }: { children: React.ReactNode }) {
  const [sites, setSites] = useState<SiteInfo[]>([]);
  const [today, setToday] = useState(istToday());
  const [diskGiB, setDiskGiB] = useState<number | null>(null);
  const [sitesError, setSitesError] = useState<string | null>(null);
  const initial = useMemo(() => load() ?? defaults(istToday()), []);
  const [applied, setApplied] = useState<Filters>(initial);
  const [draft, setDraftState] = useState<Filters>(initial);
  const [version, setVersion] = useState(0);
  const [sync, setSync] = useState<SyncStatus>({ running: false, lines: [], message: null });
  const cancelRef = useRef(false);

  useEffect(() => {
    const c = new AbortController();
    hapi('/sites', { signal: c.signal }).then((d) => { setSites(d.sites); setToday(d.today); setDiskGiB(d.diskFreeGiB); setSitesError(null); }).catch((e) => !c.signal.aborted && setSitesError(e.message));
    return () => c.abort();
  }, []);

  const persist = (f: Filters) => { try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* storage unavailable: filters just won't persist */ } };
  const setDraft = useCallback((p: Partial<Filters>) => setDraftState((d) => ({ ...d, ...p })), []);
  const draftScope = useMemo(() => scopeOf(sites, draft), [sites, draft]);
  const scope = useMemo(() => scopeOf(sites, applied), [sites, applied]);

  const formErr = useMemo(() => {
    if (!draft.from || !draft.to) return 'From and To dates must be real dates in DD/MM/YYYY.';
    if (draft.from > draft.to) return 'From date must not be after To date.';
    if (draft.to > today) return `To date cannot be in the future (today is ${toDMY(today)} IST).`;
    if (draftScope.length === 0) return 'No location matches the current selection.';
    return null;
  }, [draft, today, draftScope]);
  const dirty = useMemo(() => JSON.stringify({ ...draft, mode: 0 }) !== JSON.stringify({ ...applied, mode: 0 }), [draft, applied]);

  const apply = useCallback(() => { if (formErr) return; const f = { ...draft };
    setApplied(f); persist(f); setVersion((v) => v + 1); }, [formErr, draft]);
  const reset = useCallback(() => { const f = defaults(today); setDraftState(f); setApplied(f); persist(f); setVersion((v) => v + 1); }, [today]);
  const setMode = useCallback((m: Mode) => { setDraftState((d) => ({ ...d, mode: m })); setApplied((a) => { const f = { ...a, mode: m }; persist(f); return f; }); }, []);
  const bump = useCallback(() => setVersion((v) => v + 1), []);

  // Sync missing data for every selected location, one location at a time, only when the user presses the button.
  const syncMissing = useCallback(async () => {
    if (sync.running) return;
    cancelRef.current = false; setSync({ running: true, lines: [], message: null });
    const push = (site: string, text: string, tone: SyncStatus['lines'][number]['tone']) => setSync((s) => ({ ...s, lines: [...s.lines.filter((l) => l.site !== site), { site, text, tone }] }));
    for (const code of scope) {
      if (cancelRef.current) break;
      const info = sites.find((s) => s.code === code);
      if (info?.syncAvailable === false) { push(code, info.syncBlockedReason ?? 'Sync is not available for this location.', 'warn'); continue; }
      try {
        const cov = await hapi(`/coverage?site=${encodeURIComponent(code)}&from=${applied.from}&to=${applied.to}`);
        if (!cov.syncable) { push(code, 'Nothing missing in this range.', 'ok'); continue; }
        push(code, `Syncing ${cov.totals.missing} missing days…`, 'info');
        let job = (await hapi('/sync', { method: 'POST', body: JSON.stringify({ site: code, from: applied.from, to: applied.to }) })).job;
        while (job.status === 'queued' || job.status === 'running') {
          await sleep(2000);
          if (cancelRef.current) { await hapi(`/jobs/${job.id}/cancel`, { method: 'POST' }).catch(() => undefined); }
          job = await hapi(`/jobs/${job.id}`); push(code, `${job.chunksDone}/${job.chunksTotal} requests · ${job.rowsUpserted} rows saved`, 'info');
        }
        push(code, job.status === 'succeeded' ? `Done · ${job.rowsUpserted} rows saved` : `${job.status}${job.error ? `: ${job.error}` : ''}`, job.status === 'succeeded' ? 'ok' : job.status === 'cancelled' ? 'warn' : 'bad');
      } catch (e: any) { push(code, e.message, 'bad'); }
    }
    setSync((s) => ({ ...s, running: false, message: cancelRef.current ? 'Synchronization cancelled.' : 'Synchronization finished.' })); setVersion((v) => v + 1);
  }, [sync.running, scope, sites, applied.from, applied.to]);
  const cancelSync = useCallback(() => { cancelRef.current = true; }, []);

  const value: Ctx = { sites, today, diskGiB, sitesError, applied, draft, setDraft, apply, reset, setMode, formErr, dirty, scope, draftScope, version, bump, sync, syncMissing, cancelSync };
  return <FilterCtx.Provider value={value}>{children}</FilterCtx.Provider>;
}

/** Fetch from the history API for the applied filters; refetches when they are applied or data changes, aborts obsolete requests. */
export function useHistoryQuery<T = any>(path: ((f: Filters, scope: string[]) => string | null) | null, extraDeps: unknown[] = []) {
  const { applied, scope, version } = useFilters();
  const [data, setData] = useState<T | null>(null); const [error, setError] = useState<string | null>(null); const [loading, setLoading] = useState(false);
  const url = path ? path(applied, scope) : null;
  useEffect(() => {
    if (!url) { setData(null); return; }
    const c = new AbortController(); setLoading(true); setError(null);
    hapi<T>(url, { signal: c.signal }).then((d) => { if (!c.signal.aborted) setData(d); }).catch((e) => { if (!c.signal.aborted) { setError(e.message); setData(null); } }).finally(() => { if (!c.signal.aborted) setLoading(false); });
    return () => c.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, version, ...extraDeps]);
  return { data, error, loading };
}
