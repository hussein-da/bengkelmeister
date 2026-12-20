import { useSyncExternalStore } from 'react';

// eine uhr für alle anzeigen der 24-std.-frist (befund c5): zeile, wartezeit, hinweis und übersichten lesen denselben
// zeitpunkt. vorher hatte jede ihre eigene, dann stand „vor 25 std.“ neben einer zeile ohne „über 24 std.“
const TICK_MS = 60_000;
let current = new Date();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function tick() {
  current = new Date();
  for (const l of listeners) l();
}

export function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  timer ??= setInterval(tick, TICK_MS);
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

// war die seite lange ohne uhr, gilt beim nächsten lesen die echte zeit
export function snapshot(): Date {
  if (Date.now() - current.getTime() >= TICK_MS) current = new Date();
  return current;
}

export function useMinuteClock(): Date {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
