import { useEffect, useState } from 'react';
import type { XRStore } from '@react-three/xr';
import { setXrActive } from '../lib/appUpdate';

// ob dieser browser eine immersive vr-sitzung anbietet, und ob gerade eine läuft
export function useVr(store: XRStore): { supported: boolean; inVr: boolean } {
  const [supported, setSupported] = useState(false);
  const [inVr, setInVr] = useState(false);
  useEffect(() => {
    let alive = true;
    // der emulator (?emulate=1) wird erst nach dem start eingebunden, ein headset kann später verbunden werden:
    // darum noch zweimal nachfragen und bei „devicechange“
    type Xr = EventTarget & { isSessionSupported: (m: string) => Promise<boolean> };
    const check = () => {
      const xr = (navigator as Navigator & { xr?: Xr }).xr;
      xr?.isSessionSupported('immersive-vr').then(
        (ok) => alive && ok && setSupported(true),
        () => undefined,
      );
      return xr;
    };
    const xr = check();
    const timers = [setTimeout(check, 1000), setTimeout(check, 3000)];
    xr?.addEventListener?.('devicechange', check);
    const stop = store.subscribe((s) => {
      setInVr(Boolean(s.session));
      // keine neue version laden, solange die sitzung läuft
      setXrActive(Boolean(s.session));
    });
    return () => {
      alive = false;
      timers.forEach(clearTimeout);
      xr?.removeEventListener?.('devicechange', check);
      stop();
    };
  }, [store]);
  return { supported, inVr };
}
