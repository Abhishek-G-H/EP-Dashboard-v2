import React, { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { hapi, toDMY, useFilters, useHistoryQuery } from '../../lib/solarFilters';
import { Card, Chip, Loading, Td, Th, nf } from './ui';
import { useRange } from './PeriodPanels';

const KIND: Record<string, string> = { repeat_run: 'Repeated daily value', single_vs_range: 'Single-day vs range report', capacity_mismatch: 'Capacity difference' };
const TONE: Record<string, 'ok' | 'warn' | 'bad' | 'info' | 'mute'> = { carried_forward: 'warn', genuine_repeat: 'ok', unverified: 'warn', unresolved: 'bad', open: 'bad' };

/** Historical integrity: nothing here changes a vendor value. Unresolved items stay listed until the vendor or an engineer settles them. */
export function IntegrityCard() {
  const { scope, sites, applied, bump } = useFilters();
  const q = useHistoryQuery<any>(() => '/integrity');
  const r = useRange(scope);
  const [busy, setBusy] = useState<string | null>(null); const [msg, setMsg] = useState<string | null>(null);
  const plants = scope.filter((c) => sites.find((s) => s.code === c)?.vendor === 'esenz');
  const verify = async (site: string) => {
    setBusy(site); setMsg(null);
    try { const v = await hapi('/verify-repeats', { method: 'POST', body: JSON.stringify({ site }) }); setMsg(`${site}: checked ${v.checked} run(s) with ${v.requests} vendor request(s): ${v.carriedForward} carried-forward, ${v.genuineRepeat} genuine, ${v.unverified} still unverified${v.remaining ? `, ${v.remaining} left for the next run` : ''}.`); bump(); }
    catch (e: any) { setMsg(`${site}: ${e.message}`); } finally { setBusy(null); }
  };
  const d = q.data; const open = d ? d.findings.filter((f: any) => f.classification === 'open' || f.classification === 'unresolved' || f.classification === 'unverified') : [];
  return (
    <Card title={<span className="flex items-center gap-2"><ShieldAlert className="w-3.5 h-3.5" />Historical data integrity</span>} right={<Chip tone="info">Read-only: vendor values are never edited</Chip>}>
      <div className="space-y-4" data-testid="integrity-card">
        {applied.mode === 'period' && <div className="text-[11px] text-slate-400">Coverage below is for the selected range <b className="text-slate-200">{toDMY(applied.from)} → {toDMY(applied.to)}</b>.</div>}
        <div className="overflow-x-auto"><table className="w-full min-w-[640px]" data-testid="integrity-coverage">
          <thead><tr><Th>Location</Th><Th right>Stored days</Th><Th right>Missing</Th><Th right>Vendor-absent / carried-forward</Th><Th right>Coverage</Th></tr></thead>
          <tbody>{!r.data ? <tr><Td>{r.loading ? 'Loading…' : r.error ?? '—'}</Td></tr> : r.data.sites.map((s: any) => (
            <tr key={s.code} className="border-t border-slate-800"><Td><b className="text-white">{s.code}</b></Td><Td right mono>{s.coverage.stored}</Td><Td right mono><span className={s.coverage.missing ? 'text-amber-300' : ''}>{s.coverage.missing}</span></Td><Td right mono>{s.coverage.confirmedAbsent}</Td><Td right mono>{s.coverage.coveragePct === null ? 'n/a' : `${s.coverage.coveragePct}%`}</Td></tr>))}</tbody></table></div>
        {!d ? (q.error ? <div className="text-xs text-rose-300">{q.error}</div> : <Loading what="integrity findings" />) : (<>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="text-slate-400">Repeated values:</span>
            {Object.entries(d.counts.repeat_run ?? {}).map(([k, n]) => <React.Fragment key={k}><Chip tone={TONE[k] ?? 'mute'}>{k.replace('_', ' ')} · {String(n)} run(s)</Chip></React.Fragment>)}
            {d.staleDays.map((s: any) => <React.Fragment key={s.site}><Chip tone="warn" title="Excluded from totals and coverage; the raw value is kept in the database">{s.site}: {s.n} excluded days</Chip></React.Fragment>)}
            {d.suspectDays.map((s: any) => <React.Fragment key={s.site}><Chip tone="info" title="Kept in totals but flagged">{s.site}: {s.n} suspect days kept</Chip></React.Fragment>)}
            {plants.map((p) => <button key={p} disabled={busy !== null} onClick={() => verify(p)} title="Asks the vendor for single-day reports on sampled days of each unverified run (bounded, user-triggered)" className="px-2 py-1 rounded-lg text-[11px] font-semibold border border-slate-700 text-slate-300 disabled:opacity-40">{busy === p ? 'Verifying…' : `Verify repeated values · ${p}`}</button>)}
          </div>
          {msg && <div className="text-[11px] text-slate-300" data-testid="verify-msg">{msg}</div>}
          <p className="text-[10px] text-slate-500">A repeated value is never rejected for being identical. It is excluded only when the vendor itself returns no report for the sampled days of the run.</p>
          <div className="overflow-x-auto"><table className="w-full min-w-[820px]" data-testid="integrity-findings">
            <thead><tr><Th>Finding</Th><Th>System</Th><Th>Period</Th><Th>Status</Th><Th>Detail</Th></tr></thead>
            <tbody>{open.length === 0 ? <tr><Td>No open findings.</Td></tr> : open.slice(0, 60).map((f: any, i: number) => (
              <tr key={i} className="border-t border-slate-800 align-top"><Td>{KIND[f.kind] ?? f.kind}</Td><Td>{f.system}</Td><Td mono>{f.from === f.to ? toDMY(f.from) : `${toDMY(f.from)} → ${toDMY(f.to)}`}</Td><Td><Chip tone={TONE[f.classification] ?? 'mute'}>{f.classification.replace('_', ' ')}</Chip></Td><Td className="text-slate-400 max-w-[460px]">{f.summary}</Td></tr>))}</tbody></table></div>
          {d.findings.filter((x: any) => x.classification === 'open' || x.classification === 'unresolved' || x.classification === 'unverified').length > 60 && <div className="text-[10px] text-slate-500">Showing the first 60 findings.</div>}
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Year-to-date: vendor counter vs stored daily reports (unreconciled)</div>
            <table className="w-full min-w-[640px]" data-testid="ytd-recon"><thead><tr><Th>Plant</Th><Th right>Vendor YTD kWh</Th><Th right>Stored daily sum kWh</Th><Th right>Stored days</Th><Th right>Difference kWh</Th></tr></thead>
              <tbody>{d.ytdReconciliation.map((x: any) => <tr key={x.site} className="border-t border-slate-800"><Td><b className="text-white">{x.site}</b> <span className="text-slate-500 text-[10px]">through {toDMY(x.capturedThrough)}</span></Td><Td right mono>{nf(x.snapshotYtdKwh, 0)}</Td><Td right mono>{nf(x.storedDailySumKwh, 0)}</Td><Td right mono>{x.storedDays}</Td><Td right mono><span className={x.differenceKwh ? 'text-amber-300' : ''}>{x.differenceKwh > 0 ? '+' : ''}{nf(x.differenceKwh, 0)}</span></Td></tr>)}</tbody></table>
            <p className="text-[10px] text-slate-500 mt-1">Neither figure is adjusted. The vendor counter may include days or corrections the daily report does not; the gap stays visible until it is explained.</p>
          </div>
        </>)}
      </div>
    </Card>
  );
}
