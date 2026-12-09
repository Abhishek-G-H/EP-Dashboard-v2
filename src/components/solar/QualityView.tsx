import React, { useState } from 'react';
import { Card, Chip, ErrorBox, Loading, Td, Th, fmtTime, age, useSolar, type Tone } from './ui';

const SEV: Record<string, Tone> = { error: 'bad', warning: 'warn', info: 'info' };
export function QualityView() {
  const q = useSolar<any>('/quality'), h = useSolar<any>('/health');
  const [sev, setSev] = useState<string>('warning');
  if (q.error) return <ErrorBox error={q.error} retry={q.reload} />;
  if (!q.data || !h.data) return <Loading what="data quality" />;
  const recs = q.data.records.filter((r: any) => sev === 'all' || r.severity === sev);
  const count = (s: string) => q.data.records.filter((r: any) => r.severity === s).length;
  return (
    <div className="space-y-4">
      <Card title="Collection runs" right={<Chip tone="info">{h.data.mode}</Chip>} className="overflow-hidden">
        <div className="-m-4 overflow-x-auto"><table className="w-full min-w-[760px]"><thead className="bg-slate-950/40"><tr><Th>Run</Th><Th>Source</Th><Th>Input</Th><Th>Captured</Th><Th>Capture-time basis</Th><Th right>Imports</Th><Th>Status</Th></tr></thead>
          <tbody className="divide-y divide-slate-800/70">{h.data.runs.map((r: any) => (
            <tr key={r.id}><Td mono>#{r.id}</Td><Td>{r.source}</Td><Td className="text-slate-400 max-w-[260px] truncate" >{r.label}</Td><Td>{fmtTime(r.capturedAt)}<div className="text-[10px] text-slate-500">{age(r.ageMinutes)}</div></Td><Td className="text-[10px] text-slate-500 max-w-[220px]">{r.basis}</Td><Td right>{r.importCount}</Td>
              <Td><Chip tone={r.status === 'succeeded' ? 'ok' : r.status === 'failed' ? 'bad' : 'warn'}>{r.status}</Chip></Td></tr>))}</tbody></table></div>
      </Card>

      <Card title="Vendor-reported equipment events" right={<Chip tone="mute">none confirmed by an engineer</Chip>}>
        <table className="w-full"><thead><tr><Th>Type</Th><Th>System</Th><Th>Message</Th><Th>Observed</Th><Th>Confirmation</Th></tr></thead>
          <tbody className="divide-y divide-slate-800/70">{q.data.faults.map((f: any, i: number) => (
            <tr key={i}><Td><Chip tone={f.type === 'communication_error' ? 'bad' : 'warn'}>{f.type.replace('_', ' ')}</Chip></Td><Td>{f.system?.replace('DEV-', '')}</Td><Td>{f.message}{f.code && <span className="font-mono text-slate-500"> [{f.code}]</span>}</Td><Td>{fmtTime(f.observedAt)}</Td><Td><Chip tone="mute">{f.confirmation}</Chip></Td></tr>))}</tbody></table>
      </Card>

      <Card title="Data-quality findings" right={<div className="flex gap-1">{(['warning', 'error', 'info', 'all'] as const).map((s) => (
        <button key={s} onClick={() => setSev(s)} className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${sev === s ? 'bg-amber-500 text-slate-950 border-amber-500' : 'border-slate-700 text-slate-400'}`}>{s}{s !== 'all' ? ` ${count(s)}` : ''}</button>))}</div>}>
        <ul className="divide-y divide-slate-800/70">{recs.map((r: any, i: number) => (
          <li key={i} className="py-2 flex items-start gap-3 text-xs"><Chip tone={SEV[r.severity]}>{r.severity}</Chip>
            <div className="min-w-0"><div className="text-slate-200">{r.message}</div><div className="text-[10px] text-slate-500 font-mono">{r.rule} · {r.site ?? '—'}{r.system ? ` · ${r.system}` : ''} · {r.subject}</div></div></li>))}</ul>
        {recs.length === 0 && <p className="text-xs text-slate-500">No findings at this severity.</p>}
      </Card>
    </div>
  );
}
