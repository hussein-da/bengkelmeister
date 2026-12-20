import { PARTNERS } from '../data/partners';
import { PLANTS } from '../data/plants';
import { storedGet, storedSet } from '../i18n';
import { certNumber } from '../lib/certnumber';
import { parseLearning } from '../lib/learning';
import { certCheckId, sealCheckId } from '../lib/seal';
import type { L10n, Level } from '../lib/types';

export interface DemoCertificate {
  id: string;
  issuedAt: string;
  // leer, solange im pass kein name steht
  name: string;
}

function once(key: string, create: () => string): string {
  const existing = storedGet(key);
  if (existing) return existing;
  const value = create();
  storedSet(key, value);
  return value;
}

// tag der ausstellung: bestandene stufe im lernpfad, sonst die vorgabe der demo
export const levelIssuedAt = (cert: DemoCertificate, level: Level): string => parseLearning(storedGet('bm.learning')).levels[level] ?? cert.issuedAt;

// für die prüfseite: nur ein schon ausgestelltes zertifikat, ohne eines anzulegen
export function existingCertificate(): DemoCertificate | null {
  const id = storedGet('bm.cert');
  const issuedAt = storedGet('bm.certDate');
  return id && issuedAt ? { id, issuedAt, name: (storedGet('bm.name') ?? '').trim() } : null;
}

// zertifikat des demo-technikers auf diesem gerät, nummer und datum entstehen einmal
export const demoCertificate = (): DemoCertificate => ({
  id: once('bm.cert', () => Math.random().toString(36).slice(2, 10)),
  issuedAt: once('bm.certDate', () => new Date().toISOString()),
  name: (storedGet('bm.name') ?? '').trim(),
});

// zertifizierte techniker, die der hersteller sieht: die person auf diesem gerät und die techniker der partner-werkstätten.
// die kachel „zertifizierte techniker“ zählt genau diese liste
export interface CertifiedPerson {
  key: string;
  name: L10n | string;
  // werk oder werkstatt
  where: L10n;
  level: Level;
  k3?: boolean;
  // prüfseite: zertifikat der person oder siegel ihrer werkstatt
  checkId: string;
  // nummer des zertifikats, nur für die person auf diesem gerät bekannt
  number?: string;
  issuedAt?: string;
}

export function certifiedPeople(deviceLevel: Level, deviceName: string): CertifiedPerson[] {
  const cert = demoCertificate();
  const issuedAt = levelIssuedAt(cert, deviceLevel);
  const own: CertifiedPerson = {
    key: `device-${cert.id}`,
    name: cert.name || deviceName,
    where: PLANTS[0].name,
    level: deviceLevel,
    checkId: certCheckId(cert.id, deviceLevel),
    number: certNumber(cert.id, deviceLevel, issuedAt),
    issuedAt,
  };
  const partners = PARTNERS.flatMap((p) =>
    p.technicians.map((x): CertifiedPerson => ({ key: `${p.id}-${x.id}`, name: x.name, where: p.name, level: x.level, k3: x.k3, checkId: sealCheckId(p.id) })),
  );
  return [own, ...partners];
}
