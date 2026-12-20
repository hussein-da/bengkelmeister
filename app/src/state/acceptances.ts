import { useEffect, useState } from 'react';
import { PARTNERS, partnerById, canonicalPartnerId } from '../data/partners';
import type { Partner } from '../data/partners';
import { DATA_EVENT, ensureMasterDemo, ensurePartnerDemo, listAcceptances } from '../db/store';
import { storedGet, storedSet } from '../i18n';
import type { Acceptance } from '../lib/acceptance';
import { parseRenewals, rejections, renew, sealState } from '../lib/seal';
import type { Renewals } from '../lib/seal';
import type { SealState } from '../lib/seal';

// alle abnahmen dieses geräts, null solange geladen wird
export function useAcceptances(): Acceptance[] | null {
  const [list, setList] = useState<Acceptance[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      void listAcceptances().then(
        (a) => alive && setList(a),
        () => alive && setList([]),
      );
    load();
    window.addEventListener(DATA_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(DATA_EVENT, load);
    };
  }, []);
  return list;
}

// kontrollen mit alter kennung der werkstatt zählen für die neue
const withCanonicalPartner = (a: Acceptance): Acceptance =>
  a.submission ? { ...a, submission: { ...a.submission, partnerId: canonicalPartnerId(a.submission.partnerId) } } : a;

// gespeicherte erneuerungen, alte kennungen der werkstätten zählen für die neuen
const renewals = (): Renewals => {
  const out: Renewals = {};
  for (const [id, list] of Object.entries(parseRenewals(storedGet('bm.renewals')))) {
    const key = canonicalPartnerId(id);
    out[key] = [...(out[key] ?? []), ...list];
  }
  return out;
};

export const sealOf = (partner: Partner, acceptances: Acceptance[], now = new Date()): SealState =>
  sealState({ issuedAt: partner.seal.issuedAt, renewals: renewals()[partner.id], rejected: rejections(acceptances.map(withCanonicalPartner), partner.id) }, now);

// nach dem auffrischungsmodul, wahr wenn das siegel erneuert wurde
export function renewSeal(partner: Partner, acceptances: Acceptance[]): boolean {
  const now = new Date();
  const before = renewals();
  const after = renew(before, partner.id, sealOf(partner, acceptances, now).status, now.toISOString());
  if (after === before) return false;
  storedSet('bm.renewals', JSON.stringify(after));
  return true;
}

export const ALL_PARTNERS = 'all';

// die demo hat keine anmeldung: welche werkstatt die partner-rolle gerade zeigt, vorbelegt mit „alle“ (nur Anfragen, Kontrollen, Übersicht).
// wer eine einzelne werkstatt wählt, arbeitet danach auch im Siegel und im Lernpfad als diese werkstatt
export function usePartnerFilter(): [string, (id: string) => void] {
  const [id, setId] = useState(() => storedGet('bm.partner') ?? ALL_PARTNERS);
  return [
    id === ALL_PARTNERS || partnerById(id) ? id : ALL_PARTNERS,
    (next) => {
      storedSet('bm.partner', next);
      if (partnerById(next)) setSealPartner(next);
      setId(next);
    },
  ];
}

// die werkstatt für Siegel und Lernpfad (immer genau eine): zuletzt gewählt, sonst die einzeln gewählte aus der Liste, sonst die erste
const SEAL_PARTNER = 'bm.sealPartner';
export const sealPartnerId = (): string => (partnerById(storedGet(SEAL_PARTNER) ?? '') ?? partnerById(storedGet('bm.partner') ?? '') ?? PARTNERS[0]).id;
export const setSealPartner = (id: string): void => {
  if (partnerById(id)) storedSet(SEAL_PARTNER, id);
};

// eine einzelne werkstatt für Siegel und Lernpfad
export function useCurrentPartner(): [Partner, (id: string) => void] {
  const [id, setId] = useState(sealPartnerId);
  return [
    partnerById(id) ?? PARTNERS[0],
    (next) => {
      setSealPartner(next);
      setId(next);
    },
  ];
}

// legt den Ausgangsstand an, damit keine Werkstatt mit leeren Listen beginnt
export function useEnsurePartnerDemo(): void {
  useEffect(() => {
    void ensurePartnerDemo().catch(() => undefined);
    void ensureMasterDemo().catch(() => undefined);
  }, []);
}
