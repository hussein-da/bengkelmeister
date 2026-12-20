import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { validateCert } from '../src/lib/certRegistry.ts';
import type { CertRecord } from '../src/lib/certRegistry.ts';

// zertifikate für die öffentliche prüfseite, als eine json-datei in DATA_DIR. nur, was auf dem zertifikat steht
export const CERTS_FILE = 'certificates.json';
const MAX_CERTS = 5000;

async function readAll(dir: string): Promise<Record<string, CertRecord>> {
  try {
    const raw: unknown = JSON.parse(await readFile(join(dir, CERTS_FILE), 'utf8'));
    if (typeof raw !== 'object' || raw === null) return {};
    return Object.fromEntries(Object.values(raw).flatMap((x) => {
      const c = validateCert(x);
      return c ? [[c.checkId, c]] : [];
    }));
  } catch {
    return {};
  }
}

// legt an oder ersetzt (neuer name, erneuerung). schreibt erst in eine temporäre datei, dann umbenennen
let queue: Promise<unknown> = Promise.resolve();
export function saveCert(dir: string, body: unknown): Promise<CertRecord | null> {
  const cert = validateCert(body);
  if (!cert) return Promise.resolve(null);
  const job = queue.then(async () => {
    const all = await readAll(dir);
    if (!(cert.checkId in all) && Object.keys(all).length >= MAX_CERTS) return null;
    all[cert.checkId] = cert;
    await mkdir(dir, { recursive: true });
    const tmp = join(dir, `${CERTS_FILE}.tmp`);
    await writeFile(tmp, JSON.stringify(all), 'utf8');
    await rename(tmp, join(dir, CERTS_FILE));
    return cert;
  });
  queue = job.catch(() => undefined);
  return job;
}

export const readCert = async (dir: string, checkId: string): Promise<CertRecord | null> => (await readAll(dir))[checkId] ?? null;
