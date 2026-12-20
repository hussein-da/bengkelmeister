import type { Level } from './types';

// zertifikat, wie es auf dem zertifikat steht. liegt zusätzlich auf dem server, damit die prüfseite auf jedem gerät
// antwortet, nicht nur auf dem, das es ausgestellt hat (befund d2 in docs/logik.md)
export interface CertRecord {
  // kennung der prüfseite, z. b. cert-ab12cd34-L3
  checkId: string;
  // nummer auf dem zertifikat (BM-…)
  number: string;
  level: Level;
  // name wie auf dem zertifikat, leer, solange unter „meine zertifikate“ keiner steht
  name: string;
  issuedAt: string;
  // maschine, für die die stufe gilt (bei stufe 3 die maschine der praxisprüfung)
  modelId: string;
}

const CHECK_ID = /^cert-([a-z0-9]{4,32})-L([1-3])$/;

// prüft einen eingang vom netz oder aus der datei. alles andere fällt weg
export function validateCert(raw: unknown): CertRecord | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const m = typeof r.checkId === 'string' ? CHECK_ID.exec(r.checkId) : null;
  if (!m) return null;
  const level = Number(m[2]) as Level;
  if (r.level !== level) return null;
  if (typeof r.number !== 'string' || !/^[A-Z0-9-]{4,40}$/.test(r.number)) return null;
  if (typeof r.name !== 'string' || r.name.length > 80) return null;
  if (typeof r.issuedAt !== 'string' || Number.isNaN(Date.parse(r.issuedAt))) return null;
  if (typeof r.modelId !== 'string' || !/^[a-z0-9-]{1,40}$/.test(r.modelId)) return null;
  return { checkId: r.checkId as string, number: r.number, level, name: r.name.trim(), issuedAt: r.issuedAt, modelId: r.modelId };
}

export const isCertCheckId = (id: string): boolean => CHECK_ID.test(id);
