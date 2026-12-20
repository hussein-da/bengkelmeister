import { useSyncExternalStore } from 'react';
import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from 'react';

// kleiner router mit der history-api, damit kein zusatzpaket nötig ist
const EVENT = 'bm:navigate';

// unterpfad der veröffentlichung, zum beispiel auf github pages
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
export const withBase = (to: string): string => `${BASE}${to}`;
const stripBase = (path: string): string => (BASE && path.startsWith(BASE) ? path.slice(BASE.length) || '/' : path);
// adresse dieser seite für links und qr-codes
export const pageOrigin = (): string => `${location.origin}${BASE}`;

export function navigate(to: string, replace = false): void {
  const full = withBase(to);
  if (full === location.pathname) return;
  if (replace) history.replaceState(null, '', full);
  else history.pushState(null, '', full);
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener('popstate', cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener('popstate', cb);
    window.removeEventListener(EVENT, cb);
  };
}

const currentPath = () => stripBase(location.pathname);

export const usePath = (): string => useSyncExternalStore(subscribe, currentPath, currentPath);

interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string;
  children: ReactNode;
}

export function Link({ to, children, onClick, ...rest }: LinkProps) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(to);
  };
  return (
    <a href={withBase(to)} onClick={handle} {...rest}>
      {children}
    </a>
  );
}

// pfad wie /guide/:id gegen ein muster prüfen
export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean);
  const b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith(':')) {
      if (a[i] !== b[i]) return null;
      continue;
    }
    try {
      params[a[i].slice(1)] = decodeURIComponent(b[i]);
    } catch {
      // kaputte kodierung, zum beispiel ein abgeschnittener link
      return null;
    }
  }
  return params;
}
