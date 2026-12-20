import { useCallback, useEffect, useState } from 'react';
import { DATA_EVENT, listBlockedSlots, listCalls } from '../db/store';
import type { MasterCall } from '../lib/help';

export interface MasterCalendar {
  calls: MasterCall[];
  blocked: string[];
}

// gebuchte calls und gesperrte slots eines meisters, aktualisiert sich bei änderungen
export function useMasterCalendar(masterId: string): MasterCalendar | null {
  const [data, setData] = useState<MasterCalendar | null>(null);
  const load = useCallback(
    () => Promise.all([listCalls(masterId), listBlockedSlots(masterId)]).then(([calls, blocked]) => ({ calls, blocked })),
    [masterId],
  );
  useEffect(() => {
    let alive = true;
    const refresh = () =>
      void load().then(
        (d) => alive && setData(d),
        () => alive && setData({ calls: [], blocked: [] }),
      );
    refresh();
    window.addEventListener(DATA_EVENT, refresh);
    return () => {
      alive = false;
      window.removeEventListener(DATA_EVENT, refresh);
    };
  }, [load]);
  return data;
}
