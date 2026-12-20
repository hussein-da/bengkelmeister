import { describe, expect, it } from 'vitest';
import { PARTNERS } from '../data/partners';
import {
  AcceptanceError,
  canPartnerEdit,
  countsForWarranty,
  isClosed,
  isOverdue,
  lastCorrection,
  openAcceptance,
  parseMeasured,
  rejection,
  submissionGaps,
  transition,
} from './acceptance';
import type { Acceptance, AcceptanceEvent, AcceptanceStatus, Submission } from './acceptance';
import { canRenew, certCheckId, sealAllowsWork, checkUrl, parseCheckId, parseRenewals, rejections, renew, sealCheckId, sealState, validUntil, withdrawnAt } from './seal';

const at = '2026-11-29T06:00:00.000Z';
const base = openAcceptance({ id: 's', instructionId: 'vm-200-heating', machineId: '200-2023-00417', createdAt: '2026-11-29T05:00:00.000Z' });
const submission: Submission = {
  partnerId: 'cv-teknik-maju',
  measurements: [
    { key: 'jawTemperature', value: '148,5', unit: '°C' },
    { key: 'elementResistance', value: '46', unit: 'Ω' },
  ],
  parts: ['VM200-HE-01'],
  k3LicenceNumber: 'K3-DEMO-0001',
};
const submit: AcceptanceEvent = { type: 'submit', submission };
const correct: AcceptanceEvent = { type: 'correct', notes: [{ key: 'photo', step: 4 }] };
const accept: AcceptanceEvent = { type: 'accept' };
const reject: AcceptanceEvent = { type: 'reject', notes: [{ key: 'redoStep', step: 2 }] };
const inState = (status: AcceptanceStatus): Acceptance => ({ ...base, status });

describe('übergänge der abnahme', () => {
  it('läuft von offen über korrektur bis angenommen', () => {
    let a = transition(base, submit, '2026-11-29T06:00:00.000Z');
    expect(a).toMatchObject({ status: 'submitted', submittedAt: '2026-11-29T06:00:00.000Z', submission });
    a = transition(a, correct, '2026-11-29T07:00:00.000Z');
    expect(a.status).toBe('correction');
    expect(canPartnerEdit(a)).toBe(true);
    expect(lastCorrection(a)?.notes).toEqual([{ key: 'photo', step: 4 }]);
    a = transition(a, submit, '2026-11-29T08:00:00.000Z');
    expect(a).toMatchObject({ status: 'submitted', submittedAt: '2026-11-29T08:00:00.000Z' });
    a = transition(a, accept, '2026-11-29T09:00:00.000Z');
    expect(a).toMatchObject({ status: 'accepted', acceptedAt: '2026-11-29T09:00:00.000Z' });
    expect(a.history.map((h) => h.action)).toEqual(['submit', 'correction', 'submit', 'accept']);
    expect(canPartnerEdit(a)).toBe(false);
  });

  // jede kombination aus zustand und ereignis
  const allowed: Record<AcceptanceStatus, AcceptanceEvent['type'][]> = {
    open: ['submit'],
    submitted: ['correct', 'accept', 'reject'],
    correction: ['submit'],
    accepted: [],
    rejected: [],
  };
  for (const status of Object.keys(allowed) as AcceptanceStatus[]) {
    for (const event of [submit, correct, accept, reject]) {
      const ok = allowed[status].includes(event.type);
      it(`${status}: ${event.type} ist ${ok ? 'erlaubt' : 'nicht erlaubt'}`, () => {
        if (ok) expect(transition(inState(status), event, at).status).not.toBe(status);
        else expect(() => transition(inState(status), event, at)).toThrow(AcceptanceError);
      });
    }
  }

  it('beendet eine abgelehnte abnahme mit begründung', () => {
    const a = transition(transition(base, submit, at), reject, at);
    expect(a.status).toBe('rejected');
    expect(isClosed(a)).toBe(true);
    expect(canPartnerEdit(a)).toBe(false);
    expect(rejection(a)?.notes).toEqual([{ key: 'redoStep', step: 2 }]);
    expect(rejection(transition(base, submit, at))).toBeUndefined();
  });

  it('verlangt für eine ablehnung eine begründung', () => {
    const s = inState('submitted');
    for (const notes of [[], [{ key: 'free' as const, text: ' ' }], [{ key: 'redoStep' as const }]]) expect(() => transition(s, { type: 'reject', notes }, at)).toThrow(/begründung/);
    expect(transition(s, { type: 'reject', notes: [{ key: 'redoPart' }] }, at).status).toBe('rejected');
  });

  it('ändert die ursprüngliche abnahme nicht', () => {
    transition(base, submit, at);
    expect(base).toMatchObject({ status: 'open', history: [] });
  });

  it('verlangt für eine korrektur eine begründung', () => {
    const s = inState('submitted');
    expect(() => transition(s, { type: 'correct', notes: [] }, at)).toThrow(/begründung/);
    expect(() => transition(s, { type: 'correct', notes: [{ key: 'free', text: '  ' }] }, at)).toThrow(/begründung/);
    expect(() => transition(s, { type: 'correct', notes: [{ key: 'photo' }] }, at)).toThrow(/begründung/);
    expect(transition(s, { type: 'correct', notes: [{ key: 'free', text: 'Bitte ergänzen' }] }, at).status).toBe('correction');
  });
});

describe('angaben des partners', () => {
  it('sind vollständig mit messwert, teilenummer und k3-lizenz', () => {
    expect(submissionGaps(submission)).toEqual([]);
    expect(submissionGaps({ partnerId: 'p', measurements: [], parts: [' '], k3LicenceNumber: ' ' })).toEqual(['measurements', 'parts', 'k3']);
    expect(() => transition(base, { type: 'submit', submission: { ...submission, k3LicenceNumber: '' } }, at)).toThrow(/angaben/);
  });

  it('prüfen messwerte auf zahl, einheit und name', () => {
    const m = (over: object) => submissionGaps({ ...submission, measurements: [{ key: 'custom', label: 'Strom', value: '3', unit: 'A', ...over }] });
    expect(m({})).toEqual([]);
    for (const bad of [{ value: 'viel' }, { unit: '' }, { label: ' ' }]) expect(m(bad)).toEqual(['measurements']);
    // leere zeilen zählen nicht und werden nicht mitgeschickt
    const withEmpty = { ...submission, measurements: [...submission.measurements, { key: 'custom' as const, label: '', value: '', unit: '' }] };
    expect(submissionGaps(withEmpty)).toEqual([]);
    expect(transition(base, { type: 'submit', submission: withEmpty }, at).submission!.measurements).toHaveLength(2);
  });

  it('lesen zahlen mit komma und punkt', () => {
    expect([parseMeasured('148,5'), parseMeasured('148.5'), parseMeasured(' -3 ')]).toEqual([148.5, 148.5, -3]);
    for (const bad of ['', '1,2,3', '12 °C', 'abc']) expect(parseMeasured(bad)).toBeNull();
  });
});

describe('zeit und garantie', () => {
  it('gilt nach mehr als 24 stunden beim meister als überfällig', () => {
    const a = transition(base, submit, at);
    expect(isOverdue(a, new Date('2026-11-30T06:00:00.000Z'))).toBe(false);
    expect(isOverdue(a, new Date('2026-11-30T06:01:00.000Z'))).toBe(true);
    expect(isOverdue({ ...a, status: 'correction' }, new Date('2026-12-30T06:00:00.000Z'))).toBe(false);
  });

  it('zählt nur innerhalb der garantiezeit', () => {
    expect(countsForWarranty('2027-06-30T20:00:00.000Z', '2027-06-30')).toBe(true);
    expect(countsForWarranty('2027-07-01T00:00:00.000Z', '2027-06-30')).toBe(false);
  });
});

describe('siegel', () => {
  const issuedAt = '2026-03-01';
  const now = new Date('2026-11-29T00:00:00.000Z');
  const history = (action: 'reject' | 'correction', ...days: string[]) => days.map((d) => ({ at: `${d}T00:00:00.000Z`, action, notes: [] }));
  // abnahmen eines partners mit ablehnung an diesen tagen
  const rejected = (...days: string[]): Acceptance[] => days.map((d, i) => ({ ...base, id: `s${i}`, submission, history: history('reject', d) }));
  const times = (...days: string[]) => rejections(rejected(...days), 'cv-teknik-maju');
  const status = (rejectedAt: string[], renewals: string[] = [], at = now) => sealState({ issuedAt, rejected: rejectedAt, renewals }, at).status;

  it('gilt zwei jahre', () => {
    expect(validUntil(issuedAt)).toBe('2028-03-01');
    expect(status([], [], new Date('2028-03-01T10:00:00Z'))).toBe('valid');
    expect(status([], [], new Date('2028-03-02T10:00:00Z'))).toBe('expired');
  });

  it('wird bei drei abgelehnten abnahmen in 90 tagen entzogen', () => {
    expect(status(times('2026-09-01', '2026-10-01'))).toBe('valid');
    expect(status(times('2026-09-01', '2026-10-01', '2026-11-30'))).toBe('withdrawn');
    // genau 90 tage zählen noch, 91 nicht mehr
    expect(withdrawnAt(times('2026-09-01', '2026-10-01', '2026-11-30'))).toBe('2026-11-30T00:00:00.000Z');
    expect(withdrawnAt(times('2026-08-31', '2026-10-01', '2026-11-30'))).toBeNull();
  });

  it('zählt korrekturanforderungen nicht', () => {
    const corrections: Acceptance[] = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'].map((d, i) => ({ ...base, id: `k${i}`, submission, history: history('correction', d) }));
    expect(rejections(corrections, 'cv-teknik-maju')).toEqual([]);
    // korrektur und danach ablehnung derselben arbeit zählt einmal
    const both: Acceptance = { ...base, submission, history: [...history('correction', '2026-11-01'), ...history('reject', '2026-11-02')] };
    expect(rejections([both], 'cv-teknik-maju')).toEqual(['2026-11-02T00:00:00.000Z']);
  });

  it('zählt nur die ablehnungen des eigenen partners', () => {
    expect(rejections(rejected('2026-11-01', '2026-11-02'), 'cv-sinar-servis')).toEqual([]);
  });

  it('bleibt entzogen, bis es erneuert wird', () => {
    expect(status(times('2026-03-01', '2026-03-02', '2026-03-03'))).toBe('withdrawn');
  });

  it('gilt nach der erneuerung wieder zwei jahre und zählt von vorn', () => {
    const list = times('2026-09-01', '2026-09-02', '2026-09-03');
    const renewals = ['2026-11-01T00:00:00.000Z'];
    expect(sealState({ issuedAt, rejected: list, renewals }, now)).toEqual({
      status: 'valid',
      issuedAt: renewals[0],
      validUntil: '2028-11-01',
      withdrawnAt: null,
      counted: 0,
    });
    // zwei neue ablehnungen reichen nicht, auch wenn die alten im zeitraum liegen
    const two = [...list, ...times('2026-11-10', '2026-11-11')];
    expect(sealState({ issuedAt, rejected: two, renewals }, now)).toMatchObject({ status: 'valid', counted: 2 });
    expect(status([...two, ...times('2026-11-12')], renewals)).toBe('withdrawn');
  });

  // befund d4: der zähler neben „gültig“ nennt nur ablehnungen im fenster von 90 tagen, die für den entzug zählen
  it('zählt nur ablehnungen der letzten 90 tage', () => {
    const old = times('2026-01-05', '2026-02-05');
    const recent = times('2026-11-20');
    expect(sealState({ issuedAt, rejected: [...old, ...recent] }, now)).toMatchObject({ status: 'valid', counted: 1 });
  });

  it('lässt sich nach ablauf oder entzug erneuern, sonst nicht', () => {
    expect((['valid', 'expired', 'withdrawn'] as const).map(canRenew)).toEqual([false, true, true]);
    const at = '2026-11-29T00:00:00.000Z';
    expect(renew({}, 'p', 'valid', at)).toEqual({});
    expect(renew({ p: ['2024-01-01'] }, 'p', 'expired', at)).toEqual({ p: ['2024-01-01', at] });
    expect(renew({ a: ['2024-01-01'] }, 'p', 'withdrawn', at)).toEqual({ a: ['2024-01-01'], p: [at] });
  });

  it('liest gespeicherte erneuerungen und verwirft kaputte', () => {
    expect(parseRenewals(null)).toEqual({});
    expect(parseRenewals('{kaputt')).toEqual({});
    expect(parseRenewals('{"p":["2026-11-01T00:00:00.000Z",5,"x"],"q":3}')).toEqual({ p: ['2026-11-01T00:00:00.000Z'] });
  });

  it('hat in den demo-daten gültige und abgelaufene beispiele', () => {
    const states = PARTNERS.map((p) => sealState({ issuedAt: p.seal.issuedAt }, now).status);
    expect(states).toContain('valid');
    expect(states).toContain('expired');
  });
});

// eine werkstatt hilft und meldet kontrollen nur mit gültigem siegel (befund d1, 08.12.)
describe('siegel und arbeit der werkstatt', () => {
  const now = new Date('2026-12-08T10:00:00Z');
  it('lässt nur mit gültigem siegel arbeiten', () => {
    expect(sealAllowsWork('valid')).toBe(true);
    expect(sealAllowsWork('expired')).toBe(false);
    expect(sealAllowsWork('withdrawn')).toBe(false);
  });
  it('sperrt nach ablauf und gibt nach der erneuerung wieder frei', () => {
    const expired = sealState({ issuedAt: '2024-09-01' }, now);
    expect(sealAllowsWork(expired.status)).toBe(false);
    expect(sealAllowsWork(sealState({ issuedAt: '2024-09-01', renewals: ['2026-12-08T09:00:00Z'] }, now).status)).toBe(true);
  });
  it('sperrt nach drei ablehnungen in 90 tagen, auch bei gültigem datum', () => {
    const rejected = ['2026-10-01T08:00:00Z', '2026-10-20T08:00:00Z', '2026-11-15T08:00:00Z'];
    expect(sealAllowsWork(sealState({ issuedAt: '2026-03-01', rejected }, now).status)).toBe(false);
    // zwei ablehnungen sperren nicht
    expect(sealAllowsWork(sealState({ issuedAt: '2026-03-01', rejected: rejected.slice(1) }, now).status)).toBe(true);
  });
});

describe('alte kennungen der werkstätten', () => {
  it('führen alte qr-codes und einträge zur neuen werkstatt, ohne „contoh“ in neuen adressen', async () => {
    const { partnerById, PARTNERS, LEGACY_PARTNER_IDS } = await import('../data/partners');
    expect(partnerById('cv-contoh-lama')?.id).toBe('cv-mitra-mandiri');
    expect(partnerById('cv-contoh-servis')?.id).toBe('cv-sinar-servis');
    const target = parseCheckId('seal-cv-contoh-lama');
    expect(target?.kind === 'seal' && partnerById(target.partnerId)?.id).toBe('cv-mitra-mandiri');
    for (const p of PARTNERS) expect(p.id).not.toMatch(/contoh|muster|beispiel|demo/);
    expect(Object.values(LEGACY_PARTNER_IDS).every((id) => partnerById(id))).toBe(true);
  });
});

describe('prüfseite', () => {
  it('erkennt siegel und zertifikate', () => {
    expect(parseCheckId(sealCheckId('cv-teknik-maju'))).toEqual({ kind: 'seal', partnerId: 'cv-teknik-maju' });
    expect(parseCheckId(certCheckId('7oxh682v', 2))).toEqual({ kind: 'cert', certId: '7oxh682v', level: 2 });
    for (const bad of ['', 'seal-', 'cert-abc-L4', 'cert-abc', 'x', 'seal-<script>']) expect(parseCheckId(bad)).toBeNull();
    expect(checkUrl('https://demo.local', sealCheckId('a'))).toBe('https://demo.local/check/seal-a');
  });
});
