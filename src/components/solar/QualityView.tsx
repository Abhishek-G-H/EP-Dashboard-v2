import React, { useState } from 'react';
import { Card, Chip, ErrorBox, Loading, Td, Th, fmtTime, age, shortSys, useSolar, type Tone } from './ui';

const SEV: Record<string, Tone> = { error: 'bad', warning: 'warn', info: 'info' };
const CATS: Record<string, { label: string; hint: string }> = {
  missing_measurements: { label: 'Missing measurements', hint: 'Channels with no value, disabled sensors, absent series' },
  stale_telemetry: { label: 'Stale telemetry', hint: 'Systems whose last report is long before the capture' },
  communication: { label: 'Communication failures', hint: 'Vendor-reported non-communication and its cross-checks' },
  energy_reconciliation: { label: 'Energy reconciliation', hint: 'Totals that disagree, negative counters, coverage above 100%' },
  other: { label: 'Other', hint: 'Inventory, timezone, mapping and vendor diagnostics' },
};
export function QualityView() {
  const [plant, setPlant] = useState<string>('');
  const q = useSolar<any>(`/quality${plant ? `?plant=${plant}` : ''}`), h = useSolar<any>('/health'), pl = useSolar<any>('/plants');
  const [sev, setSev] = useState<string>('warning');
  const [cat, setCat] = useState<string>('all');
  if (q.error) return <ErrorBox error={q.error} retry={q.reload} />;
  if (!q.data || !h.data || !pl.data) return <Loading what="data quality" />;
  const recs = q.data.records.filter((r: any) => (sev === 'all' || r.severity === sev) && (cat === 'all' || r.category === cat));
  const count = (s: string) => q.data.records.filter((r: any) => r.severity === s).length;
  const catCount = (c: string) => q.data.records.filter((r: any) => (sev === 'all' || r.severity === sev) && r.category === c).length;
  const runs = h.data.runs.filter((r: any) => !plant || r.site === plant);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {['', ...pl.data.plants.map((p: any) => p.code)].map((c) => (
          <button key={c || 'all'} onClick={() => setPlant(c)} className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${plant === c ? 'bg-amber-500 text-slate-950 border-amber-500' : 'border-slate-700 text-slate-400 hover:text-slate-200'}`}>{c ? pl.data.plants.find((p: any) => p.code === c).name : 'All locations'}</button>))}
        <span className="text-[10px] text-slate-500">Plant filter applies to findings and events; Studer stations appear under “All locations”.</span>
      </div>

      <Card title="Collection status per plant" right={<Chip tone="info">{h.data.mode}</Chip>}>
        <div className="grid sm:grid-cols-3 gap-3">{pl.data.plants.filter((p: any) => !plant || p.code === plant).map((p: any) => (
          <div key={p.code} className="rounded-lg border border-slate-800 p-3 text-xs space-y-1">
            <div className="flex items-center justify-between"><b className="text-white">{p.name}</b><Chip tone={p.collection.lastRunStatus === 'succeeded' ? 'ok' : 'bad'}>{p.collection.lastRunStatus ?? 'never collected'}</Chip></div>
            <div className="text-slate-400">Captured {fmtTime(p.collection.capturedAt)} <span className="text-slate-500">({age(p.collection.ageMinutes)})</span></div>
            <div className="text-slate-400">Newest system report {fmtTime(p.asOf)} <Chip tone={p.freshness.stale ? 'warn' : 'ok'}>{p.freshness.stale ? 'Stale' : 'Fresh'} · {age(p.freshness.ageMinutes)}</Chip></div>
          </div>))}</div>
      </Card>

      <Card title="Collection runs" className="overflow-hidden">
        <div className="-m-4 overflow-x-auto"><table className="w-full min-w-[820px]"><thead className="bg-slate-950/40"><tr><Th>Run</Th><Th>Source</Th><Th>Location</Th><Th>Input</Th><Th>Captured</Th><Th>Capture-time basis</Th><Th right>Imports</Th><Th>Status</Th></tr></thead>
          <tbody className="divide-y divide-slate-800/70">{runs.map((r: any) => (
            <tr key={r.id}><Td mono>#{r.id}</Td><Td>{r.source}</Td><Td>{r.site ?? '—'}</Td><Td className="text-slate-400 max-w-[240px] truncate">{r.label}</Td><Td>{fmtTime(r.capturedAt)}<div className="text-[10px] text-slate-500">{age(r.ageMinutes)}</div></Td><Td className="text-[10px] text-slate-500 max-w-[200px]">{r.basis}</Td><Td right>{r.importCount}</Td>
              <Td><Chip tone={r.status === 'succeeded' ? 'ok' : r.status === 'failed' ? 'bad' : 'warn'}>{r.status}</Chip></Td></tr>))}</tbody></table></div>
      </Card>

      <Card title="Vendor-reported equipment events" right={<Chip tone="mute">none confirmed by an engineer</Chip>}>
        <div className="max-h-72 overflow-y-auto"><table className="w-full"><thead><tr><Th>Type</Th><Th>Plant</Th><Th>System</Th><Th>Message</Th><Th>Observed</Th><Th>Confirmation</Th></tr></thead>
          <tbody className="divide-y divide-slate-800/70">{q.data.faults.map((f: any, i: number) => (
            <tr key={i}><Td><Chip tone={f.type === 'communication_error' ? 'bad' : 'warn'}>{f.type.replace('_', ' ')}</Chip></Td><Td>{f.site ?? '—'}</Td><Td>{f.system ? shortSys(f.system) : ''}</Td><Td>{f.message}{f.code && <span className="font-mono text-slate-500"> [{f.code}]</span>}</Td><Td className="whitespace-nowrap">{fmtTime(f.observedAt)}</Td><Td><Chip tone="mute">{f.confirmation}</Chip></Td></tr>))}</tbody></table></div>
      </Card>

      <Card title="Data-quality findings" right={<div className="flex gap-1">{(['warning', 'error', 'info', 'all'] as const).map((s) => (
        <button key={s} onClick={() => setSev(s)} className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${sev === s ? 'bg-amber-500 text-slate-950 border-amber-500' : 'border-slate-700 text-slate-400'}`}>{s}{s !== 'all' ? ` ${count(s)}` : ''}</button>))}</div>}>
        <div className="flex flex-wrap gap-1.5 mb-3">
          <button onClick={() => setCat('all')} className={`px-2 py-0.5 rounded text-[11px] border ${cat === 'all' ? 'bg-slate-200 text-slate-900 border-slate-200' : 'border-slate-700 text-slate-400'}`}>All categories</button>
          {Object.entries(CATS).map(([k, c]) => <button key={k} title={c.hint} onClick={() => setCat(k)} className={`px-2 py-0.5 rounded text-[11px] border ${cat === k ? 'bg-slate-200 text-slate-900 border-slate-200' : 'border-slate-700 text-slate-400'}`}>{c.label} {catCount(k)}</button>)}
        </div>
        <ul className="divide-y divide-slate-800/70 max-h-[520px] overflow-y-auto">{recs.map((r: any, i: number) => (
          <li key={i} className="py-2 flex items-start gap-3 text-xs"><Chip tone={SEV[r.severity]}>{r.severity}</Chip>
            <div className="min-w-0"><div className="text-slate-200">{r.message}</div><div className="text-[10px] text-slate-500 font-mono">{CATS[r.category]?.label} · {r.rule} · {r.site ?? '—'}{r.system ? ` · ${shortSys(r.system)}` : ''} · {r.subject}</div></div></li>))}</ul>
        {recs.length === 0 && <p className="text-xs text-slate-500">No findings at this severity and category.</p>}
      </Card>
    </div>
  );
}
