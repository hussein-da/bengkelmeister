import { useCallback, useEffect, useState } from 'react';
import { withBase } from '../router';

// fotos, videos und 3d-modell einer maschine für die arbeit ohne netz.
// gleicher cache wie die regel im service worker (vite.config.ts, runtimeCaching „bm-media“)
export const MEDIA_CACHE = 'bm-media';

export interface Asset {
  src: string;
  bytes: number;
}

type Status = 'unknown' | 'missing' | 'loading' | 'ready' | 'failed' | 'unsupported';

const urlOf = (a: Asset) => withBase(`/${a.src}`);

export function useOfflineAssets(assets: Asset[]) {
  const [status, setStatus] = useState<Status>('unknown');
  const [done, setDone] = useState(0);
  const key = assets.map((a) => a.src).join('|');

  useEffect(() => {
    let alive = true;
    if (assets.length === 0) return;
    if (typeof caches === 'undefined') {
      setStatus('unsupported');
      return;
    }
    void (async () => {
      const cache = await caches.open(MEDIA_CACHE);
      const have = (await Promise.all(assets.map((a) => cache.match(urlOf(a))))).filter(Boolean).length;
      if (!alive) return;
      setDone(have);
      setStatus(have === assets.length ? 'ready' : 'missing');
    })().catch(() => alive && setStatus('unsupported'));
    return () => {
      alive = false;
    };
    // die liste ändert sich nur mit einem neuen build
  }, [key]);

  const load = useCallback(async () => {
    if (typeof caches === 'undefined') return;
    setStatus('loading');
    let ok = 0;
    try {
      const cache = await caches.open(MEDIA_CACHE);
      for (const a of assets) {
        const url = urlOf(a);
        if (!(await cache.match(url))) {
          const res = await fetch(url, { cache: 'no-cache' });
          if (!res.ok) throw new Error(url);
          await cache.put(url, res);
        }
        ok++;
        setDone(ok);
      }
      setStatus('ready');
    } catch {
      setStatus('failed');
    }
  }, [key]);

  const bytes = assets.reduce((s, a) => s + a.bytes, 0);
  return { status, done, total: assets.length, bytes, load };
}
