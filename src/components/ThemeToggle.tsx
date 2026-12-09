import React from 'react';
import { Sun, Moon, Monitor } from 'lucide-react';
import { setThemePref, useThemePref, ThemePref } from '../lib/theme';

const OPTS: { v: ThemePref; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { v: 'light', label: 'Light', Icon: Sun },
  { v: 'dark', label: 'Dark', Icon: Moon },
  { v: 'system', label: 'System default', Icon: Monitor },
];

/** Light / Dark / System selector. Preference persists in localStorage (key pmhbl_theme). */
export const ThemeToggle: React.FC<{ className?: string }> = ({ className = '' }) => {
  const pref = useThemePref();
  return (
    <div role="radiogroup" aria-label="Theme" className={`flex items-center p-0.5 rounded-xl border border-slate-700 bg-slate-950/80 ${className}`}>
      {OPTS.map(({ v, label, Icon }) => (
        <button key={v} type="button" role="radio" aria-checked={pref === v} aria-label={`${label} theme`} title={`${label} theme`}
          onClick={() => setThemePref(v)}
          className={`p-1.5 rounded-lg transition-colors ${pref === v ? 'bg-indigo-600 !text-white shadow' : 'text-slate-400 hover:text-slate-100'}`}>
          <Icon className="w-3.5 h-3.5" />
        </button>
      ))}
    </div>
  );
};
