import { withBase } from '../router';

// öffentlicher stun-server, wenn der server nichts anderes sagt (statischer build, server nicht erreichbar)
export const FALLBACK_ICE: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302'] }];

let cached: Promise<RTCIceServer[]> | null = null;

// der server liest STUN_URLS, so lässt sich der stun-server ohne neuen build ändern
export function iceServers(): Promise<RTCIceServer[]> {
  cached ??=
    import.meta.env.VITE_STATIC === '1'
      ? Promise.resolve(FALLBACK_ICE)
      : fetch(withBase('/api/config'), { signal: AbortSignal.timeout(3000) })
          .then((r) => (r.ok ? r.json() : null))
          .then((c: { iceServers?: RTCIceServer[] } | null) => (Array.isArray(c?.iceServers) ? c.iceServers : FALLBACK_ICE))
          .catch(() => FALLBACK_ICE);
  return cached;
}
