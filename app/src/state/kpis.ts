import { useEffect, useState } from 'react';
import { DATA_EVENT, listAllCalls, listCompletions, listSessions } from '../db/store';
import { fieldKpis } from '../lib/overview';
import type { FieldKpis } from '../lib/overview';

// kennzahlen des herstellers aus den daten dieses geräts. null, solange geladen wird
export function useFieldKpis(): FieldKpis | null {
  const [kpis, setKpis] = useState<FieldKpis | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      void Promise.all([listCompletions(), listSessions(), listAllCalls()]).then(
        ([c, s, k]) => alive && setKpis(fieldKpis(c, s, k)),
        () => alive && setKpis(fieldKpis([], [], [])),
      );
    load();
    window.addEventListener(DATA_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(DATA_EVENT, load);
    };
  }, []);
  return kpis;
}
