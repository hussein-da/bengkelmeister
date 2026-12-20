import { useEffect, useState } from 'react';
import { withBase } from '../router';

// adresse, unter der andere geräte im lokalen netz diese seite erreichen
export function useLanBase(): string {
  const [base, setBase] = useState(() => `${location.origin}${withBase('')}`);
  useEffect(() => {
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    // im statischen build gibt es keinen server, der die adresse kennt
    if (!local || import.meta.env.VITE_STATIC === '1') return;
    let alive = true;
    fetch(withBase('/api/network'))
      .then((r) => (r.ok ? r.json() : null))
      .then((info: { addresses?: string[]; port?: number } | null) => {
        const address = info?.addresses?.[0];
        if (alive && address && info?.port) setBase(`${location.protocol}//${address}:${info.port}${withBase('')}`);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return base;
}
