// neue version der app zuverlässig laden. die app ist als pwa installiert: beim neuladen zeigt der service worker
// zuerst die alte version und holt die neue im hintergrund. ohne hilfe sieht man die neue erst beim übernächsten laden,
// auf der quest blieb so tagelang ein alter stand (unscharf, ohne controller, ohne ton)

let xrActive = false;
let pending = false;

// während einer vr-sitzung nicht neu laden, sondern erst danach
export function setXrActive(on: boolean): void {
  xrActive = on;
  if (!on && pending) location.reload();
}

function reloadWhenIdle(): void {
  if (xrActive) pending = true;
  else location.reload();
}

// ?update=1: zwischengespeicherte app verwerfen und frisch laden. daten auf dem gerät (lernstand, reparaturen) bleiben
export async function freshStart(): Promise<boolean> {
  const q = new URLSearchParams(location.search);
  if (q.get('update') !== '1') return false;
  q.delete('update');
  const rest = q.toString();
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations()) ?? [];
    await Promise.all(regs.map((r) => r.unregister()));
    if ('caches' in window) await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  } catch {
    // dann eben nur neu laden
  }
  location.replace(`${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
  return true;
}

export function installAppUpdate(): void {
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
  if (!sw) return;
  // der erste service worker übernimmt nur, die seite ist schon aktuell. jeder weitere bringt eine neue version
  let controlled = Boolean(sw.controller);
  sw.addEventListener('controllerchange', () => {
    if (!controlled) {
      controlled = true;
      return;
    }
    reloadWhenIdle();
  });
  // beim zurückkehren in den tab (quest: browser wieder geöffnet) nach einer neuen version fragen
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    void sw.getRegistration().then((r) => r?.update().catch(() => undefined));
  });
}
