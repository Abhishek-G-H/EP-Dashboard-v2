import React, { useEffect, useState } from 'react';
import { Ban, CloudDownload, History } from 'lucide-react';
import { hapi, toDMY, useFilters, useHistoryQuery } from '../../lib/solarFilters';
import { Card, Chip, Loading, Stat, Td, Th, nf } from './ui';
import { PeriodChart } from './PeriodChart';

/** Historical tab: coverage, adaptive chart and per-location synchronization for the APPLIED global filters (dates and locations live in the shared bar). */
export function HistoricalView() {
  const { applied, scope, sites, bump, version } = useFilters();
  const sel = scope.slice(0, 13);
  const series = useHistoryQuery<any>((f) => (sel.length ? `/series?sites=${encodeURIComponent(sel.join(','))}&from=${f.from}&to=${f.to}&resolution=${f.resolution}` : null), [sel.join(',')]);
  const [cov, setCov] = useState<Record<string, any>>({});
  const [jobs, setJobs] = useState<Record<string, any>>({});
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const c = new AbortController(); setCov({});
    Promise.all(sel.map((code) => hapi(`/coverage?site=${encodeURIComponent(code)}&from=${applied.from}&to=${applied.to}`, { signal: c.signal }))).then((r) => !c.signal.aborted && setCov(Object.fromEntries(r.map((x: any) => [x.site, x])))).catch((e) => !c.signal.aborted && setToast(e.message));
    return () => c.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel.join(','), applied.from, applied.to, version]);

  // Per-location jobs. Polling runs ONLY while a job is active, then stops.
  const startJob = async (kind: 'sync' | 'discover', code: string) => {
    try { const d = await hapi(kind === 'sync' ? '/sync' : '/discover', { method: 'POST', body: JSON.stringify({ site: code, from: applied.from, to: applied.to }) }); setJobs((j) => ({ ...j, [code]: d.job })); setToast(null); } catch (e: any) { setToast(`${code}: ${e.message}`); }
  };
  const act = async (code: string, id: number, what: 'cancel' | 'retry') => { try { const d = await hapi(`/jobs/${id}/${what}`, { method: 'POST' }); setJobs((j) => ({ ...j, [code]: d.job })); } catch (e: any) { setToast(`${code}: ${e.message}`); } };
  const activeKey = Object.entries(jobs as Record<string, any>).filter(([, j]) => j && (j.status === 'queued' || j.status === 'running')).map(([k, j]) => `${k}:${j.id}`).join('|');
  useEffect(() => {
    if (!activeKey) return;
    const t = setInterval(async () => {
      for (const part of activeKey.split('|')) {
        const [code, id] = part.split(':');
        try { const j = await hapi(`/jobs/${id}`); setJobs((x) => ({ ...x, [code]: j })); if (j.status !== 'queued' && j.status !== 'running') bump(); } catch { /* transient: the next tick retries while the job is active */ }
      }
    }, 2000);
    return () => clearInterval(t);
  }, [activeKey, bump]);

  const res = series.data?.resolution;
  const chart = series.data ? series.data.series.map((s: any) => ({ key: s.site, name: s.site, points: s.points })) : [];
  return (
    <div className="space-y-4" data-testid="historical-view">
      {applied.mode === 'latest' && <div className="rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-2 text-[11px] text-slate-400">The mode is Latest Snapshot, so other pages show the latest capture. This tab always shows the applied dates and locations from the filter bar above.</div>}
      {toast && <div className="text-[11px] text-rose-400" role="alert">{toast}</div>}
      {series.error && <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 text-xs text-rose-300">{series.error}</div>}
      {series.loading && !series.data && <Loading what="history" />}
      {series.data && (<>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {series.data.series.slice(0, 4).map((s: any) => { const c = cov[s.site]; const tot = s.points.reduce((a: number, p: any) => a + (p.kwh ?? 0), 0); const any = s.points.some((p: any) => p.kwh !== null);
            return <React.Fragment key={s.site}><Stat label={`${s.site} · energy in range`} value={any ? nf(tot, 0) : 'no data'} unit={any ? 'kWh' : undefined}
              sub={c ? `${c.totals.stored} stored · ${c.totals.missing} missing${c.totals.confirmedAbsent ? ` · ${c.totals.confirmedAbsent} vendor-absent` : ''}` : '…'} tone={c?.totals.missing ? 'warn' : undefined} /></React.Fragment>; })}
        </div>
        <Card title={<span className="flex items-center gap-2"><History className="w-3.5 h-3.5" />Energy generated · {toDMY(applied.from)} → {toDMY(applied.to)}</span>}
          right={res && <Chip tone="info" title={res.auto ? 'Chosen automatically from the length of the range' : 'Chosen by you'}>{res.effective} resolution{res.auto ? ' (auto)' : ''}</Chip>}>
          {res?.note && <div className="mb-2 text-[11px] text-amber-300/90" data-testid="resolution-note">{res.note}</div>}
          <div data-testid="historical-chart"><PeriodChart series={chart} resolution={res?.effective} /></div>
          <div className="mt-2 text-[10px] text-slate-500">Gaps are real gaps: a period with no stored data is never drawn as 0. One unit (kWh), one axis. Energy is summed from non-overlapping daily totals only. Hollow dot = incomplete period (missing days, or a week/month/year cut by the selected dates).</div>
        </Card>

        <Card title="Local coverage and synchronization (database-first)">
          <div className="overflow-x-auto"><table className="w-full min-w-[820px]" data-testid="coverage-table">
            <thead><tr className="text-left"><Th>Location</Th><Th right>Stored days</Th><Th right>Missing</Th><Th right>Vendor-absent or carried-forward</Th><Th right>Coverage</Th><Th>Stored span</Th><Th>Sync</Th></tr></thead>
            <tbody>{sel.map((code) => { const c = cov[code]; const j = jobs[code]; const site = sites.find((s) => s.code === code); const active = j && (j.status === 'queued' || j.status === 'running');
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
