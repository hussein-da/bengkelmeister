import { validateCert } from '../lib/certRegistry';
import type { CertRecord } from '../lib/certRegistry';
import { withBase } from '../router';
import { currentTest } from './testmode';

// meldet das zertifikat dieses geräts an den server, damit die prüfseite auch auf anderen geräten antwortet (befund d2).
// gleiche angaben gehen nur einmal hinaus. im testmodus nie, dort gibt es keine namen auf dem server
const sent = new Set<string>();
export function publishCertificate(cert: CertRecord): void {
  if (currentTest()) return;
  const key = JSON.stringify(cert);
  if (sent.has(key)) return;
  sent.add(key);
  void fetch(withBase('/api/certs'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: key,
    signal: AbortSignal.timeout(5000),
  }).then(
    (r) => !r.ok && sent.delete(key),
    () => sent.delete(key),
  );
}

// fragt den server nach einem zertifikat, das nicht auf diesem gerät liegt. ohne netz oder server: null
export async function fetchCertificate(checkId: string): Promise<CertRecord | null> {
  try {
    const r = await fetch(withBase(`/api/certs/${encodeURIComponent(checkId)}`), { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!r.ok) return null;
    const c = validateCert(await r.json());
    return c && c.checkId === checkId ? c : null;
  } catch {
    return null;
  }
}
