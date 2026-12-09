import { useSyncExternalStore } from 'react';

/** Theme preference: 'system' follows the OS. Persisted in localStorage (survives refresh, sign-out, sign-in). */
export type ThemePref = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
export const THEME_KEY = 'pmhbl_theme';

const mq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const listeners = new Set<() => void>();

export function readPref(): ThemePref {
  try { const v = localStorage.getItem(THEME_KEY); if (v === 'light' || v === 'dark' || v === 'system') return v; } catch { /* storage blocked */ }
  return 'system';
}
export function resolve(pref: ThemePref): ResolvedTheme {
  return pref === 'system' ? (mq?.matches === false ? 'light' : 'dark') : pref;
}
export function applyTheme(pref: ThemePref = readPref()) {
  const r = resolve(pref), el = document.documentElement;
  el.dataset.theme = r; el.dataset.themePref = pref; el.style.colorScheme = r;
}
export function setThemePref(pref: ThemePref) {
  try { localStorage.setItem(THEME_KEY, pref); } catch { /* ignore */ }
  applyTheme(pref); listeners.forEach(l => l());
}
// OS change only matters while following system; cross-tab changes via the storage event.
mq?.addEventListener?.('change', () => { if (readPref() === 'system') { applyTheme('system'); listeners.forEach(l => l()); } });
if (typeof window !== 'undefined') window.addEventListener('storage', e => { if (e.key === THEME_KEY) { applyTheme(); listeners.forEach(l => l()); } });

const sub = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useThemePref = () => useSyncExternalStore(sub, readPref, () => 'system' as ThemePref);
export const useResolvedTheme = (): ResolvedTheme => useSyncExternalStore(sub, () => resolve(readPref()), () => 'dark' as ResolvedTheme);
