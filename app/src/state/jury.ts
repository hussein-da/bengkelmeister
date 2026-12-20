import { deviceKind } from '../lib/testResult';
import type { DeviceKind } from '../lib/testResult';
import { validateJuryRun } from '../lib/juryResult';
import type { JuryRun } from '../lib/juryResult';
import { withBase } from '../router';

// läufe des vr-testmodus (/uji): sofort an den server, ohne netz in eine warteschlange auf dem gerät.
// der server antwortet mit der kennung (J01, J02 …)

const QUEUE = 'bm.juryQueue';

function readQueue(): JuryRun[] {
  try {
    const raw = JSON.parse(localStorage.getItem(QUEUE) ?? '[]') as unknown[];
    return Array.isArray(raw) ? raw.flatMap((r) => validateJuryRun(r) ?? []) : [];
  } catch {
    return [];
  }
}

function writeQueue(list: JuryRun[]): void {
  try {
    if (list.length) localStorage.setItem(QUEUE, JSON.stringify(list));
    else localStorage.removeItem(QUEUE);
  } catch {
    // speicher voll oder gesperrt
  }
}

export const juryDevice = (): DeviceKind => {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return deviceKind(navigator.userAgent, coarse, Math.min(screen.width, screen.height));
};

// zufällige kennung des laufs, nur kleinbuchstaben und ziffern
export const newRunId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('');

async function post(run: JuryRun): Promise<string | null> {
  try {
    const r = await fetch(withBase('/api/jury-results'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(run) });
    if (!r.ok) return null;
    const body = (await r.json()) as { code?: unknown };
    return typeof body.code === 'string' ? body.code : null;
  } catch {
    return null;
  }
}

// lauf speichern: erst die älteren aus der warteschlange, dann diesen. gibt die kennung zurück, ohne netz null
export async function saveJuryRun(run: JuryRun): Promise<string | null> {
  const ok = validateJuryRun(run);
  if (!ok) return null;
  writeQueue([...readQueue().filter((r) => r.run !== ok.run), ok]);
  let code: string | null = null;
  for (const r of readQueue()) {
    const c = await post(r);
    if (c === null) break;
    writeQueue(readQueue().filter((x) => x.run !== r.run));
    if (r.run === ok.run) code = c;
  }
  return code;
}

// offene läufe erneut senden, sobald das netz wieder da ist
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    const [first] = readQueue();
    if (first) void saveJuryRun(first);
  });
}
