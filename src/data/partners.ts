import { fictional } from '../lib/fictional';
import { DEMO_PLANT_ID } from '../lib/plant';
import type { L10n, Level } from '../lib/types';

// alle firmen und personen sind erfunden
export interface PartnerTechnician {
  id: string;
  name: L10n;
  level: Level;
  k3: boolean;
}

export interface Partner {
  id: string;
  name: L10n;
  level: Level;
  technicians: PartnerTechnician[];
  // ausstellung des siegels als kalendertag
  seal: { issuedAt: string };
  // ungefähre lage nahe dem industriegebiet (keine straßenadresse, die werkstätten sind erfunden), siehe components/PartnerMap.tsx
  geo: { lat: number; lng: number };
  // whatsapp der werkstatt, nur ziffern mit ländervorwahl. erfundene nummern für den prototyp
  whatsapp: string;
}

// werk zu partnerwerkstatt
export type Assignments = Record<string, string>;

export interface Distributor {
  id: string;
  name: L10n;
  assignments: Assignments;
}

export const PARTNERS: Partner[] = [
  {
    id: 'cv-teknik-maju',
    name: fictional('CV Teknik Maju, Cikarang'),
    level: 3,
    technicians: [
      { id: 'agus', name: fictional('Agus P.'), level: 3, k3: true },
      { id: 'sari', name: fictional('Sari W.'), level: 2, k3: false },
    ],
    seal: { issuedAt: '2026-03-01' },
    // bei kota jababeka
    geo: { lat: -6.29, lng: 107.17 },
    whatsapp: '6281234567801',
  },
  {
    id: 'cv-sinar-servis',
    name: fictional('CV Sinar Servis, Karawang'),
    level: 3,
    technicians: [
      { id: 'dian', name: fictional('Dian R.'), level: 3, k3: true },
      { id: 'eko', name: fictional('Eko S.'), level: 2, k3: false },
    ],
    seal: { issuedAt: '2026-06-15' },
    // bei kiic
    geo: { lat: -6.36, lng: 107.274 },
    whatsapp: '6281234567802',
  },
  {
    // beispiel für ein abgelaufenes siegel
    id: 'cv-mitra-mandiri',
    name: fictional('CV Mitra Mandiri, Bekasi'),
    level: 3,
    technicians: [{ id: 'rini', name: fictional('Rini K.'), level: 3, k3: true }],
    seal: { issuedAt: '2024-09-01' },
    // bei mm2100, cikarang barat
    geo: { lat: -6.273, lng: 107.103 },
    whatsapp: '6281234567803',
  },
];

// zuordnung zu beginn, das werk in bekasi hat noch keinen partner
export const DISTRIBUTOR: Distributor = {
  id: 'pt-mesin-jaya',
  name: fictional('PT Mesin Jaya, Jakarta'),
  assignments: { [DEMO_PLANT_ID]: 'cv-teknik-maju', 'plant-karawang': 'cv-sinar-servis' },
};

// alte kennungen (bis 08.12.2026) → neue. „contoh“ heißt „beispiel“, das stand in prüf-adressen und qr-codes.
// einzige stelle der zuordnung, gespeicherte einträge und alte qr-codes bleiben gültig
export const LEGACY_PARTNER_IDS: Record<string, string> = { 'cv-contoh-servis': 'cv-sinar-servis', 'cv-contoh-lama': 'cv-mitra-mandiri' };
export const canonicalPartnerId = (id: string): string => LEGACY_PARTNER_IDS[id] ?? id;

export const partnerById = (id: string | undefined): Partner | undefined => (id === undefined ? undefined : PARTNERS.find((p) => p.id === canonicalPartnerId(id)));

// die zuordnung des distributors geht vor, sonst gilt der partner des maschinenmodells
export const partnerFor = (plantId: string, assignments: Assignments = DISTRIBUTOR.assignments, modelPartnerId?: string): Partner | undefined =>
  partnerById(assignments[plantId]) ?? partnerById(modelPartnerId);

// gespeicherte zuordnung, unbekannte partner werden verworfen
export function parseAssignments(json: string | undefined): Assignments {
  if (json === undefined) return DISTRIBUTOR.assignments;
  try {
    const raw: unknown = JSON.parse(json);
    if (typeof raw !== 'object' || raw === null) return DISTRIBUTOR.assignments;
    return Object.fromEntries(
      Object.entries(raw as Record<string, unknown>)
        .filter((e): e is [string, string] => typeof e[1] === 'string' && partnerById(e[1]) !== undefined)
        .map(([plant, id]) => [plant, canonicalPartnerId(id)]),
    );
  } catch {
    return DISTRIBUTOR.assignments;
  }
}
