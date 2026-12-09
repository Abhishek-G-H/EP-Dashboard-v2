import React, { useState } from 'react';
import { Card, Chip, ErrorBox, Loading, fmtTime, nf, useSolar } from './ui';
import type { Nav } from './CommandCentre';

export function StringView({ nav }: { nav: Nav }) {
  const [zeroOnly, setZeroOnly] = useState(false);
  const q = useSolar<any>(nav.system ? `/strings?system=${encodeURIComponent(nav.system)}` : '/strings');
  if (q.error) return <ErrorBox error={q.error} retry={q.reload} />;
  if (!q.data) return <Loading what="strings" />;
  const { strings, groups } = q.data;
  const systems = [...new Set<string>(groups.map((g: any) => g.system))];
  const shown = strings.filter((s: any) => !zeroOnly || s.zeroReading);
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 px-4 py-2.5 text-[11px] text-sky-200">{q.data.note} Every record carries vendor inverter number 0, so strings are <b>not</b> attributed to individual inverters.</div>
      <div className="flex flex-wrap items-center gap-2">
        <select value={nav.system ?? ''} onChange={(e) => nav.go('strings', e.target.value || null)} className="bg-slate-900 border border-slate-700 text-xs text-white rounded-lg px-2 py-1.5">
          <option value="">All systems</option>{systems.map((s) => <option key={s} value={s}>{s.replace('DEV-', 'System ')}</option>)}
        </select>
        <label className="flex items-center gap-1.5 text-xs text-slate-300"><input type="checkbox" checked={zeroOnly} onChange={(e) => setZeroOnly(e.target.checked)} />Zero readings only</label>
        <span className="text-[11px] text-slate-500">{shown.length} of {strings.length} strings</span>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">{groups.map((g: any) => (
        <button key={g.system} onClick={() => nav.go('strings', nav.system === g.system ? null : g.system)} className={`text-left rounded-xl border p-3 ${nav.system === g.system ? 'border-amber-500 bg-amber-500/5' : 'border-slate-800 bg-slate-900/90'}`}>
          <div className="text-[10px] uppercase font-bold text-slate-500">System {g.system.replace('DEV-', '')}</div>
          <div className="text-xl font-black text-white tabular-nums">{g.total}<span className="text-xs text-slate-400 font-medium"> strings</span></div>
          <div className="text-[11px] text-slate-400">{g.zeroReadings} zero · mean non-zero {nf(g.meanNonZero, 0)} mA</div>
        </button>))}</div>
      {systems.filter((s) => !nav.system || s === nav.system).map((sysCode) => (
        <React.Fragment key={sysCode}><Card title={`System ${sysCode.replace('DEV-', '')}`} right={<Chip tone="mute">{shown.filter((s: any) => s.system === sysCode).length} shown</Chip>}>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-1.5">
            {shown.filter((s: any) => s.system === sysCode).map((s: any) => (
              <div key={s.ref} title={`${s.name}\nreported ${s.value === null ? 'no value' : `${s.value} ${s.unit}`}\nvendor percent ${s.percent ?? '—'}\nmeasured ${fmtTime(s.measuredAt)}\nvendor para id ${s.paraId}`}
                className={`rounded-md border px-1.5 py-1 ${s.zeroReading ? 'border-dashed border-slate-600 bg-slate-950/40' : s.value === null ? 'border-rose-500/40' : 'border-slate-800 bg-slate-900'}`}>
                <div className="text-[9px] text-slate-500 truncate font-mono">{s.name.replace(/_mA$/, '')}</div>
                <div className={`text-xs font-bold tabular-nums ${s.zeroReading ? 'text-slate-500' : 'text-slate-100'}`}>{s.value === null ? 'no data' : nf(s.value, 0)}<span className="text-[9px] font-normal text-slate-500"> {s.unit}</span></div>
                <div className="h-1 rounded bg-slate-800 mt-0.5"><div className="h-1 rounded bg-amber-500/70" style={{ width: `${Math.min(100, s.percent ?? 0)}%` }} /></div>
              </div>))}
          </div>
        </Card></React.Fragment>))}
      <p className="text-[11px] text-slate-600">Dashed tiles are zero readings, stored as reported. A zero reading is not by itself a diagnosed fault; the bar shows the vendor's own percent figure.</p>
    </div>
  );
}
