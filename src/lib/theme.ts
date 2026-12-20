import { useCallback, useEffect, useState } from 'react';

// darstellung: system folgt dem handy, hell und dunkel sind feste wahl. gespeichert unter bm.theme.
// die seite trägt data-mode="dark" oder "light", index.css wählt danach. public/theme-init.js setzt es schon vor dem ersten bild
export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

const KEY = 'bm.theme';
const EVENT = 'bm:theme';
// farbe der browserleiste am handy, passend zur kopfleiste
const BAR = { light: '#0f2250', dark: '#08112b' } as const;

export const isTheme = (v: unknown): v is Theme => typeof v === 'string' && (THEMES as readonly string[]).includes(v);

export function storedTheme(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    return isTheme(v) ? v : 'system';
  } catch {
    return 'system';
  }
}

const systemDark = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;

export const resolveMode = (theme: Theme): 'light' | 'dark' => (theme === 'dark' || (theme === 'system' && systemDark()) ? 'dark' : 'light');

export function applyTheme(theme: Theme): void {
  const mode = resolveMode(theme);
  document.documentElement.dataset.mode = mode;
  // die meta-angaben haben je eine medienabfrage, bei fester wahl müssen beide dasselbe zeigen
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.setAttribute('content', BAR[mode]);
}

export function setTheme(theme: Theme): void {
  try {
    if (theme === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // speicher gesperrt: die wahl gilt dann nur bis zum neuladen
  }
  applyTheme(theme);
  window.dispatchEvent(new Event(EVENT));
}

// beim start: wählen und bei „system“ dem handy folgen, wenn es nachts umschaltet
export function initTheme(): void {
  applyTheme(storedTheme());
  if (typeof matchMedia !== 'function') return;
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (storedTheme() === 'system') applyTheme('system');
  });
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setState] = useState<Theme>(storedTheme);
  useEffect(() => {
    const sync = () => setState(storedTheme());
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return [theme, useCallback((t: Theme) => setTheme(t), [])];
}
