import { useCallback, useEffect, useState } from 'react';
import { DATA_EVENT, markAllSynced, pendingCount } from '../db/store';

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

// zählt wartende einträge und simuliert die synchronisierung bei verbindung
export function useSync() {
  const online = useOnline();
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const refresh = useCallback(() => {
    pendingCount().then(setPending, () => setPending(0));
  }, []);

  useEffect(() => {
    refresh();
    window.addEventListener(DATA_EVENT, refresh);
    return () => window.removeEventListener(DATA_EVENT, refresh);
  }, [refresh]);

  const syncNow = useCallback(async () => {
    if (!navigator.onLine) return;
    setSyncing(true);
    await new Promise((r) => setTimeout(r, 900));
    await markAllSynced();
    setSyncing(false);
  }, []);

  // sobald die verbindung da ist und etwas wartet, wird automatisch synchronisiert
  useEffect(() => {
    if (online && pending > 0 && !syncing) {
      const timer = setTimeout(() => void syncNow(), 1200);
      return () => clearTimeout(timer);
    }
  }, [online, pending, syncing, syncNow]);

  return { online, pending, syncing, syncNow };
}
