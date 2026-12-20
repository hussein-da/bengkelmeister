import type { Acceptance, Measurement } from '../lib/acceptance';
import type { MasterCall } from '../lib/help';
import { suggestSlots } from '../lib/time';
import { EXPERTS } from './mock';
import { DEMO_PLANT_ID } from '../lib/plant';
import { SG_PLANT_ID } from './sg4';
import type { NewMessage } from '../lib/help';
import { parseThreadId, partnerThreadId } from '../lib/help';
import { canonicalPartnerId } from './partners';
import { BS1_SERIAL } from './bs1';
import { LC_SERIAL } from './lc3015';
import { DEFAULT_SERIAL } from './machines';
import { RA_SERIAL } from './robot';
import { SG_SERIAL } from './sg4';

// Ausgangsstand der Partner-Rolle: jede Werkstatt hat 1–2 Anfragen und 1–2 Kontrollen, damit keine Liste leer beginnt.
// Alles ist erfunden. Die Einträge sind echte Datensätze und lassen sich wie eigene bearbeiten.

const HOUR = 3_600_000;

interface DemoThread {
  partnerId: string;
  machineId: string;
  instructionId: string;
  stepId: string;
  // ältester Eintrag zuerst, die Stunden zählen rückwärts ab jetzt
  messages: [NewMessage, number][];
}

const asked = (hours: number): [NewMessage, number][] => [
  [{ from: 'user', key: 'context' }, hours + 1],
  [{ from: 'partner', key: 'greeting' }, hours + 0.9],
  [{ from: 'partner', key: 'explain' }, hours + 0.8],
];

export const DEMO_THREADS: DemoThread[] = [
  // wartet auf Antwort: die letzte Nachricht kommt vom Techniker
  { partnerId: 'cv-teknik-maju', machineId: BS1_SERIAL, instructionId: 'bs-1-belt', stepId: 's3', messages: [...asked(3), [{ from: 'user', key: 'visitAsk' }, 0.5]] },
  { partnerId: 'cv-teknik-maju', machineId: LC_SERIAL, instructionId: 'lc-3015-slat', stepId: 's2', messages: [...asked(26), [{ from: 'user', key: 'explained' }, 25], [{ from: 'partner', key: 'explainedReply' }, 24.9]] },
  { partnerId: 'cv-sinar-servis', machineId: SG_SERIAL, instructionId: 'sg-4-battery', stepId: 's3', messages: [...asked(5), [{ from: 'user', key: 'visitAsk' }, 1.5]] },
  { partnerId: 'cv-mitra-mandiri', machineId: RA_SERIAL, instructionId: 'ra-6-gripper', stepId: 's2', messages: [...asked(8), [{ from: 'user', key: 'visitAsk' }, 2]] },
];

export const demoThreadId = (d: DemoThread): string => partnerThreadId({ machineId: d.machineId, instructionId: d.instructionId, stepId: d.stepId }, d.partnerId);

interface DemoAcceptance {
  id: string;
  partnerId: string;
  // aufgabe der kategorie c und maschine im werk dieser werkstatt
  instructionId: string;
  machineId: string;
  measurements: Measurement[];
  parts: string[];
  k3: string;
  // correction liegt bei der Werkstatt, submitted beim Meister
  status: 'correction' | 'submitted';
  note?: NonNullable<Acceptance['history'][number]['notes']>[number];
  // Stunden seit der Reparatur
  hours: number;
}

// kontrollen gibt es nur bei aufgaben der kategorie c: heizelement der vm-200 (cikarang, teknik maju), motorschütz der bs-1 (bandung, teknik maju) und
// haltebremse der ra-6 (bekasi, mitra mandiri). in karawang (sinar servis) steht keine maschine mit kat.-c-aufgabe
const HEATING = { instructionId: 'vm-200-heating', machineId: DEFAULT_SERIAL, parts: ['VM200-HE-01'], measurements: [{ key: 'jawTemperature', value: '182', unit: '°C' }, { key: 'elementResistance', value: '52', unit: 'Ω' }] as Measurement[] };
const CONTACTOR = { instructionId: 'bs-1-contactor', machineId: BS1_SERIAL, parts: ['BS1-K1-24'], measurements: [{ key: 'insulation', value: '85', unit: 'MΩ' }, { key: 'earthResistance', value: '0,12', unit: 'Ω' }] as Measurement[] };
const BRAKE = { instructionId: 'ra-6-brake', machineId: RA_SERIAL, parts: ['RA6-BR-A2'], measurements: [{ key: 'brakeCurrent', value: '0,9', unit: 'A' }, { key: 'insulation', value: '120', unit: 'MΩ' }] as Measurement[] };

export const DEMO_ACCEPTANCES: DemoAcceptance[] = [
  { id: 'demo-tm-1', partnerId: 'cv-teknik-maju', ...HEATING, k3: 'K3-2025-0412', status: 'correction', note: { key: 'measurement' }, hours: 20 },
  // beim meister: motorschütz der bs-1 (bandung), teknik maju ist die werkstatt, die der hersteller vorsieht
  { id: 'demo-tm-2', partnerId: 'cv-teknik-maju', ...CONTACTOR, k3: 'K3-2025-0412', status: 'submitted', hours: 3 },
  { id: 'demo-mm-1', partnerId: 'cv-mitra-mandiri', ...BRAKE, k3: 'K3-2024-0177', status: 'correction', note: { key: 'part' }, hours: 44 },
];

// frühere einträge des ausgangsstands, die beim ersetzen mit wegfallen
export const LEGACY_DEMO_ACCEPTANCE_IDS: readonly string[] = ['demo-ss-1'];

// Datensätze der Kontrollen: Sitzung, Abschluss und Kontrolle gehören zusammen
export function demoAcceptanceRecords(d: DemoAcceptance, at: number) {
  const iso = (hoursAgo: number) => new Date(at - hoursAgo * HOUR).toISOString();
  const created = iso(d.hours);
  const sent = iso(d.hours - 0.5);
  const history: Acceptance['history'] = [{ at: sent, action: 'submit' }];
  if (d.status === 'correction') history.push({ at: iso(d.hours - 4), action: 'correction', notes: d.note ? [d.note] : [] });
  const acceptance: Acceptance = {
    id: d.id,
    instructionId: d.instructionId,
    machineId: d.machineId,
    status: d.status,
    submission: {
      partnerId: d.partnerId,
      measurements: d.measurements,
      parts: d.parts,
      k3LicenceNumber: d.k3,
    },
    submittedAt: sent,
    history,
    createdAt: created,
    synced: true,
  };
  return {
    session: { id: d.id, instructionId: d.instructionId, machineId: d.machineId, startedAt: iso(d.hours + 2), state: 'awaitingAcceptance' as const },
    completion: { sessionId: d.id, instructionId: d.instructionId, machineId: d.machineId, status: 'awaitingAcceptance' as const, createdAt: created, seeded: true, synced: true },
    acceptance,
  };
}

export const demoMessageTime = (hoursAgo: number, at: number): string => new Date(at - hoursAgo * HOUR).toISOString();

// Calls des Meisters: einer steht noch an, einer ist vorbei und hat eine neue Anleitung vorgeschlagen (Messerwechsel an der VM-200)
export function demoCalls(at: Date, unavailable: ReadonlySet<string> = new Set()): Omit<MasterCall, 'id'>[] {
  const master = EXPERTS[0].id;
  const later = freeSlot(at, unavailable) ?? new Date(at.getTime() + 2 * 86_400_000);
  const held = pastSlot(at);
  return [
    {
      masterId: master,
      plantId: DEMO_PLANT_ID,
      start: held.toISOString(),
      topic: { machineId: DEFAULT_SERIAL, instructionId: 'vm-200-knife', stepId: 's2' },
      status: 'done',
      proposed: true,
      endedAt: new Date(held.getTime() + 25 * 60_000).toISOString(),
      endedBy: 'master',
      seeded: true,
      createdAt: new Date(held.getTime() - 3 * HOUR).toISOString(),
      synced: true,
    },
    {
      masterId: master,
      plantId: SG_PLANT_ID,
      start: later.toISOString(),
      topic: { machineId: SG_SERIAL, instructionId: 'sg-4-battery', stepId: 's3' },
      status: 'booked',
      seeded: true,
      createdAt: at.toISOString(),
      synced: true,
    },
  ];
}

// ---- ausgangsstand altert nicht ----
// wurde er an einem früheren tag angelegt, rücken alle seine zeiten um denselben abstand auf heute.
// änderungen aus der probe bleiben erhalten, nichts wird gelöscht. ein gebuchter call bekommt wieder einen gültigen slot

// letzter gültiger slot, der mindestens einen tag zurückliegt: auch der beendete call lag in einer sprechzeit
export function pastSlot(at: Date): Date {
  const until = at.getTime() - 24 * HOUR;
  for (let back = 1; back <= 10; back++) {
    const from = new Date(at.getTime() - back * 24 * HOUR);
    const slots = suggestSlots(new Date(from.getTime() - 24 * HOUR), { days: 2 }).filter((s) => s.start.getTime() <= until);
    const last = slots.at(-1);
    if (last) return last.start;
  }
  return new Date(until);
}

export const isSeedDay = (seededAt: string, now: Date): boolean => new Date(seededAt).toDateString() === now.toDateString();

const moved = (iso: string, ms: number): string => new Date(new Date(iso).getTime() + ms).toISOString();
// nur vorhandene felder verschieben, fehlende bleiben weg
const shiftFields = <T extends object>(record: T, keys: (keyof T)[], ms: number): T => {
  const next = { ...record };
  for (const k of keys) if (typeof next[k] === 'string') next[k] = moved(next[k] as string, ms) as T[keyof T];
  return next;
};

export const shiftMessage = <T extends { createdAt: string }>(m: T, ms: number): T => shiftFields(m, ['createdAt'], ms);
export const shiftSession = <T extends { startedAt: string }>(s: T, ms: number): T => shiftFields(s, ['startedAt'], ms);
export const shiftCompletion = <T extends { createdAt: string }>(c: T, ms: number): T => shiftFields(c, ['createdAt'], ms);
export const shiftAcceptance = (a: Acceptance, ms: number): Acceptance => ({
  ...shiftFields(a, ['createdAt', 'submittedAt', 'acceptedAt'], ms),
  history: a.history.map((h) => ({ ...h, at: moved(h.at, ms) })),
});
export const shiftCall = <T extends Omit<MasterCall, 'id'>>(c: T, ms: number): T => shiftFields(c, ['start', 'createdAt', 'endedAt', 'recordedAt'], ms);

// vierter freier slot ab jetzt (nicht gesperrt, nicht gebucht), sonst der letzte freie
export function freeSlot(at: Date, unavailable: ReadonlySet<string>): Date | undefined {
  const slots = suggestSlots(at, { unavailable });
  return (slots[3] ?? slots.at(-1))?.start;
}

// einträge des ausgangsstands erkennen, auch aus der ersten fassung ohne kennzeichen
export const DEMO_ACCEPTANCE_IDS: ReadonlySet<string> = new Set(DEMO_ACCEPTANCES.map((d) => d.id));
const REMOVABLE_IDS: ReadonlySet<string> = new Set([...DEMO_ACCEPTANCE_IDS, ...LEGACY_DEMO_ACCEPTANCE_IDS]);
export const isDemoAcceptanceId = (id: string): boolean => REMOVABLE_IDS.has(id);
export const DEMO_THREAD_IDS: ReadonlySet<string> = new Set(DEMO_THREADS.map(demoThreadId));
// auch mit alter kennung der werkstatt (ausgangsstand vor dem 08.12.2026, 20 uhr)
export const isDemoThread = (threadId: string): boolean => {
  const parsed = parseThreadId(threadId);
  return parsed !== null && DEMO_THREAD_IDS.has(partnerThreadId(parsed.topic, canonicalPartnerId(parsed.partnerId)));
};
export const isDemoCall = (c: Pick<MasterCall, 'seeded' | 'masterId' | 'topic'>): boolean =>
  c.seeded === true || (c.masterId === EXPERTS[0].id && (c.topic.instructionId === 'vm-200-knife' || c.topic.instructionId === 'sg-4-battery') && c.topic.sessionId === undefined);

// feldberichte der werkstätten: ursache, bedingungen und eine lokale lösung, die der hersteller vormerken kann.
// die lösung ist freitext des technikers, hier auf englisch (gemeinsame arbeitssprache mit dem hersteller), sie wird nicht übersetzt
export function demoFieldReports(at: number) {
  const iso = (hoursAgo: number) => new Date(at - hoursAgo * HOUR).toISOString();
  return [
    { createdAt: iso(76), instructionId: 'bs-1-belt', errorCode: '', machineId: BS1_SERIAL, cause: 'dust' as const, conditions: ['dust' as const], solution: 'Metal dust sticks to the feed rollers. A dry brush at the end of each shift keeps the sheet from slipping.', seeded: true, synced: true },
    { createdAt: iso(28), instructionId: 'bs-1-belt', errorCode: '', machineId: BS1_SERIAL, cause: 'voltage' as const, conditions: ['voltage' as const], solution: 'The motor stops when the plant voltage drops in the afternoon. We restart only after the controller shows a stable supply.', seeded: true, synced: true },
    { createdAt: iso(52), instructionId: 'bs-1-belt', errorCode: '', machineId: BS1_SERIAL, cause: 'wear' as const, conditions: ['humidity' as const, 'heat' as const], solution: 'The belt slips after the rainy season. We check the tension every week and tighten it a little.', seeded: true, synced: true },
    { createdAt: iso(30), instructionId: 'sg-4-battery', errorCode: '', machineId: SG_SERIAL, cause: 'moisture' as const, conditions: ['humidity' as const], solution: 'The terminals corrode in the wet season. Clean them and put a thin layer of grease on them after each change.', seeded: true, synced: true },
    { createdAt: iso(9), instructionId: 'lc-3015-slat', errorCode: '', machineId: LC_SERIAL, cause: 'dust' as const, conditions: ['dust' as const, 'heat' as const], solution: 'Slag builds up on the slats. Turning each slat round once doubles its life.', seeded: true, synced: true },
  ];
}
