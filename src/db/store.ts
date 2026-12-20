import { deleteDB, openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';
import { withLockout } from '../data/lockout';
import { BUILTIN_MACHINES, canonicalMachineId, LEGACY_SERIALS } from '../data/machines';
import {
  DEMO_ACCEPTANCES,
  DEMO_ACCEPTANCE_IDS,
  DEMO_THREADS,
  DEMO_THREAD_IDS,
  LEGACY_DEMO_ACCEPTANCE_IDS,
  isDemoAcceptanceId,
  demoAcceptanceRecords,
  demoCalls,
  demoFieldReports,
  demoMessageTime,
  demoThreadId,
  freeSlot,
  isDemoCall,
  isDemoThread,
  isSeedDay,
  pastSlot,
  shiftAcceptance,
  shiftCall,
  shiftCompletion,
  shiftMessage,
  shiftSession,
} from '../data/partnerDemo';
import { EXPERTS } from '../data/mock';
import { canonicalPartnerId } from '../data/partners';
import { suggestSlots } from '../lib/time';
import { openAcceptance, rejection, transition } from '../lib/acceptance';
import type { Acceptance, AcceptanceEvent, AcceptanceStatus, CorrectionNote, Submission } from '../lib/acceptance';
import { parseInstruction } from '../lib/instruction';
import type { Instruction } from '../lib/instruction';
import { parseThreadId } from '../lib/help';
import type { ChatMessage, MasterCall, NewMessage, Visit } from '../lib/help';
import type { InstalledMachine, MachineModel } from '../lib/machines';
import { finishStatus, missingSteps } from '../lib/proof';
import type { CompletionStatus, StepProof } from '../lib/proof';
import { proofKey } from '../lib/session';
import type { RepairSession } from '../lib/session';

export const CAUSES = ['moisture', 'dust', 'voltage', 'wear', 'other'] as const;
export type Cause = (typeof CAUSES)[number];

// bedingungen im werk, mehrfachauswahl im feldbericht
export const CONDITIONS = ['heat', 'humidity', 'dust', 'voltage', 'other'] as const;
export type Condition = (typeof CONDITIONS)[number];

export interface FieldReport {
  cause: Cause;
  conditions: Condition[];
  // freitext zu „sonstiges“, pflicht, wenn sonstiges gewählt ist
  conditionOther?: string;
  solution: string;
  photo?: Blob;
  // audionachricht des technikers, abspielbar beim meister und hersteller
  audio?: Blob;
}

export interface FeedbackRecord {
  id?: number;
  createdAt: string;
  instructionId: string;
  // leer bei wartungsaufgaben ohne fehlercode
  errorCode: string;
  // sitzung, maschine und bedingungen fehlen in älteren berichten
  sessionId?: string;
  machineId?: string;
  conditions?: Condition[];
  conditionOther?: string;
  cause: Cause;
  solution: string;
  photo?: Blob;
  audio?: Blob;
  // rückmeldung aus der live-demo, kennung gegen doppelte einträge
  liveId?: string;
  // feldbericht aus dem ausgangsstand der werkstätten, zählt nicht für das team-abzeichen des technikers
  seeded?: boolean;
  // der hersteller hat die lokale lösung in die anleitung übernommen
  adoptedAt?: string;
  synced: boolean;
}

// no-blame-meldung: beschreibt maschine und schritt, nie die person (nfr06)
export interface FailedStepRecord {
  id?: number;
  createdAt: string;
  // fehlt nur in meldungen aus datenbankversion 1
  machineId?: string;
  instructionId: string;
  stepId: string;
  synced: boolean;
}

export interface CompletionRecord {
  id?: number;
  createdAt: string;
  instructionId: string;
  // sitzung und maschine fehlen nur in einträgen aus datenbankversion 1
  sessionId?: string;
  machineId?: string;
  // fehlt in älteren einträgen, dann abgeschlossen
  status?: CompletionStatus;
  // gehört zum ausgangsstand der werkstätten, nicht zu den reparaturen dieses technikers
  seeded?: boolean;
  synced: boolean;
}

// nachweis eines schritts, gehört zu genau einer reparatursitzung
export interface ProofRecord extends StepProof {
  key: string;
  sessionId: string;
  // fehlt bei abzeichnungen
  blob?: Blob;
  // nach der reparatur für die abnahme ergänzt
  addedLater?: boolean;
  synced: boolean;
}

export type NewProof =
  | { kind: 'photo'; stepId: string; deviceNumber?: string; blob: Blob }
  | { kind: 'signoff'; stepId: string; signedBy: string };

// eintrag im servicebuch der maschine
export interface ServiceLogEntry {
  id: number;
  createdAt: string;
  instructionId: string;
  status: CompletionStatus;
  report?: Omit<FieldReport, 'photo' | 'audio'>;
  // antwort des herstellers auf die lokale lösung
  adoptedAt?: string;
  // abnahme durch den meister
  acceptedAt?: string;
  // der meister bittet darum, die arbeit zu wiederholen
  rejectedNotes?: CorrectionNote[];
  // stand der kontrolle, solange die reparatur darauf wartet (befund c4). ohne gespeicherte kontrolle ergänzt der partner noch
  acceptanceStatus?: AcceptanceStatus;
  photos: number;
  signoffs: number;
}

// vom meister gesperrter slot
export interface BlockedSlot {
  key: string;
  masterId: string;
  start: string;
}

interface Schema extends DBSchema {
  recordings: { key: string; value: Instruction };
  feedback: { key: number; value: FeedbackRecord };
  failedSteps: { key: number; value: FailedStepRecord };
  completions: { key: number; value: CompletionRecord };
  sessions: { key: string; value: RepairSession; indexes: { instruction: string } };
  proofs: { key: string; value: ProofRecord; indexes: { session: string } };
  messages: { key: number; value: ChatMessage; indexes: { thread: string } };
  visits: { key: number; value: Visit };
  calls: { key: number; value: MasterCall };
  blockedSlots: { key: string; value: BlockedSlot };
  models: { key: string; value: MachineModel };
  machines: { key: string; value: InstalledMachine };
  acceptances: { key: string; value: Acceptance };
  meta: { key: string; value: string };
}

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;

function db(): Promise<IDBPDatabase<Schema>> {
  dbPromise ??= openDB<Schema>('bengkelmeister', 5, {
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        d.createObjectStore('recordings', { keyPath: 'id' });
        d.createObjectStore('feedback', { keyPath: 'id', autoIncrement: true });
        d.createObjectStore('failedSteps', { keyPath: 'id', autoIncrement: true });
        d.createObjectStore('completions', { keyPath: 'id', autoIncrement: true });
        d.createObjectStore('meta');
      }
      if (oldVersion < 2) {
        // fotos aus version 1 lassen sich keiner reparatur zuordnen und werden entfernt
        const old = d as unknown as IDBPDatabase;
        if (old.objectStoreNames.contains('photos')) old.deleteObjectStore('photos');
        d.createObjectStore('sessions', { keyPath: 'id' }).createIndex('instruction', 'instructionId');
        d.createObjectStore('proofs', { keyPath: 'key' }).createIndex('session', 'sessionId');
      }
      if (oldVersion < 3) {
        d.createObjectStore('messages', { keyPath: 'id', autoIncrement: true }).createIndex('thread', 'threadId');
        d.createObjectStore('visits', { keyPath: 'id', autoIncrement: true });
        d.createObjectStore('calls', { keyPath: 'id', autoIncrement: true });
        d.createObjectStore('blockedSlots', { keyPath: 'key' });
      }
      if (oldVersion < 4) {
        d.createObjectStore('models', { keyPath: 'id' });
        d.createObjectStore('machines', { keyPath: 'serial' });
      }
      if (oldVersion < 5) {
        d.createObjectStore('acceptances', { keyPath: 'id' });
      }
    },
    // ältere offene tabs geben die datenbank für den umstieg frei
    blocking(_current, _blocked, event) {
      (event.target as IDBDatabase).close();
      dbPromise = null;
    },
  });
  return dbPromise;
}

export const DATA_EVENT = 'bm:data';
// befund i3: andere fenster derselben app hören mit, sonst zeigt ein zweiter tab alte daten
const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('bm-data');
// in node (tests) hält der kanal den prozess sonst offen
(tabs as unknown as { unref?: () => void } | null)?.unref?.();
if (tabs) tabs.onmessage = () => window.dispatchEvent(new Event(DATA_EVENT));
const changed = () => {
  window.dispatchEvent(new Event(DATA_EVENT));
  tabs?.postMessage(1);
};
const now = () => new Date().toISOString();

export async function saveRecording(ins: Instruction): Promise<void> {
  await (await db()).put('recordings', ins);
  changed();
}

export async function listRecordings(): Promise<Instruction[]> {
  const all = await (await db()).getAll('recordings');
  // alte oder kaputte einträge werden übersprungen
  const ok: Instruction[] = [];
  for (const r of all) {
    try {
      // ältere aufnahmen bekommen den lockout beim laden
      ok.push(withLockout(parseInstruction(r)));
    } catch {
      // überspringen
    }
  }
  return ok.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listFeedback(): Promise<FeedbackRecord[]> {
  return (await db()).getAll('feedback');
}

// rückmeldung aus der live-demo, kommt über den relay auf mehreren geräten an und zählt je gerät einmal
export async function saveLiveFeedback(entry: { id: string; at: string; errorCode: string; cause: Cause; solution: string; instructionId: string; machineId: string }): Promise<void> {
  const tx = (await db()).transaction('feedback', 'readwrite');
  const known = (await tx.store.getAll()).some((f) => f.liveId === entry.id);
  const { id, at, ...rest } = entry;
  if (!known) await tx.store.add({ ...rest, liveId: id, createdAt: at, conditions: [], synced: false });
  await tx.done;
  if (!known) changed();
}

// der hersteller übernimmt eine lokale lösung in die anleitung (uc5), zurücknehmen ist möglich
export async function setSolutionAdopted(feedbackId: number, adopted: boolean): Promise<void> {
  const tx = (await db()).transaction('feedback', 'readwrite');
  const f = await tx.store.get(feedbackId);
  if (f) {
    const { adoptedAt: _old, ...rest } = f;
    await tx.store.put({ ...rest, ...(adopted ? { adoptedAt: now() } : {}), synced: false });
  }
  await tx.done;
  changed();
}

export async function saveFailedStep(report: { machineId: string; instructionId: string; stepId: string }): Promise<void> {
  // felder einzeln übernehmen, damit nie mehr als maschine und schritt gespeichert wird
  const { machineId, instructionId, stepId } = report;
  await (await db()).add('failedSteps', { machineId, instructionId, stepId, createdAt: now(), synced: false });
  changed();
}

export async function listFailedSteps(): Promise<FailedStepRecord[]> {
  return (await db()).getAll('failedSteps');
}

// ---- maschinen ----

// speichert ein modell mit seinen maschinen, schon vergebene seriennummern lehnt der speicher ab
export async function saveModel(model: MachineModel, machines: InstalledMachine[]): Promise<void> {
  const tx = (await db()).transaction(['models', 'machines'], 'readwrite');
  for (const m of machines) {
    // alte nummern zählen als vergeben, der scan leitet sie auf die bekannte maschine um
    const taken = BUILTIN_MACHINES.some((b) => b.serial === m.serial) || m.serial in LEGACY_SERIALS || (await tx.objectStore('machines').get(m.serial)) !== undefined;
    if (taken) {
      tx.abort();
      await tx.done.catch(() => undefined);
      throw new Error('seriennummer ist schon vergeben');
    }
    await tx.objectStore('machines').add(m);
  }
  await tx.objectStore('models').add(model);
  await tx.done;
  changed();
}

export async function listModels(): Promise<MachineModel[]> {
  return (await (await db()).getAll('models')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function listMachines(): Promise<InstalledMachine[]> {
  return (await (await db()).getAll('machines')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

// ---- reparatursitzungen ----

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const sameMachine = (a: string, b: string) => canonicalMachineId(a) === canonicalMachineId(b);

// offene reparatur dieser anleitung an genau dieser maschine
export async function findOpenSession(instructionId: string, machineId: string): Promise<RepairSession | undefined> {
  const all = await (await db()).getAllFromIndex('sessions', 'instruction', instructionId);
  return all.find((s) => s.state === 'open' && sameMachine(s.machineId, machineId));
}

// laufende reparaturen, neueste zuerst
export async function listOpenSessions(): Promise<RepairSession[]> {
  const all = await (await db()).getAll('sessions');
  return all.filter((s) => s.state === 'open').sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

// offene reparaturen mit fortschritt (mindestens ein nachweis), die neueste zuerst. nur anschauen ist keine reparatur:
// wer eine anleitung öffnet und wieder schließt, bekommt kein „reparatur fortsetzen“
export async function listResumableSessions(): Promise<RepairSession[]> {
  const d = await db();
  const open = await listOpenSessions();
  const withProof = await Promise.all(open.map(async (s) => ((await d.getAllKeysFromIndex('proofs', 'session', s.id)).length > 0 ? s : null)));
  return withProof.filter((s): s is RepairSession => s !== null);
}

export async function getSession(id: string): Promise<RepairSession | undefined> {
  return (await db()).get('sessions', id);
}

// beginnt eine neue reparatur und bricht eine noch offene derselben anleitung an derselben maschine ab
export async function startSession(
  instructionId: string,
  machineId: string,
  // regel des werks, sie gilt für die ganze sitzung
  plant: { plantId?: string; phoneBan: boolean } = { phoneBan: false },
): Promise<RepairSession> {
  const session: RepairSession = { id: newId(), instructionId, machineId, startedAt: now(), state: 'open', ...plant };
  const tx = (await db()).transaction('sessions', 'readwrite');
  for (const s of await tx.store.index('instruction').getAll(instructionId)) {
    if (s.state === 'open' && sameMachine(s.machineId, machineId)) await tx.store.put({ ...s, state: 'aborted' });
  }
  await tx.store.add(session);
  await tx.done;
  return session;
}

// schließt die sitzung ab und trägt sie ein, jede sitzung zählt nur einmal und nur mit allen nachweisen
export async function saveCompletion(sessionId: string, ins: Instruction, report: FieldReport): Promise<CompletionStatus> {
  const tx = (await db()).transaction(['sessions', 'proofs', 'completions', 'feedback'], 'readwrite');
  const session = await tx.objectStore('sessions').get(sessionId);
  const proofs = (await tx.objectStore('proofs').index('session').getAll(sessionId)).map(normalizeProof);
  if (session?.state !== 'open' || session.instructionId !== ins.id) {
    await tx.done;
    throw new Error('sitzung ist nicht offen');
  }
  if (missingSteps(ins, proofs).length > 0) {
    await tx.done;
    throw new Error('nachweise fehlen');
  }
  const { instructionId, machineId } = session;
  const status = finishStatus(ins);
  const createdAt = now();
  await tx.objectStore('sessions').put({ ...session, state: status === 'done' ? 'done' : 'awaitingAcceptance' });
  await tx.objectStore('completions').add({ sessionId, instructionId, machineId, status, createdAt, synced: false });
  await tx.objectStore('feedback').add({
    sessionId,
    instructionId,
    machineId,
    errorCode: ins.errorCode ?? '',
    ...report,
    createdAt,
    synced: false,
  });
  await tx.done;
  changed();
  return status;
}

// fotos aus der zeit vor den werksregeln haben keine art und gelten als normales foto
const normalizeProof = (p: ProofRecord): ProofRecord => ({ ...p, kind: p.kind ?? 'photo', phoneBan: p.phoneBan ?? false });

// ein nachweis zählt nur für die offene sitzung, in der er entstanden ist
export async function saveProof(sessionId: string, proof: NewProof): Promise<StepProof> {
  const tx = (await db()).transaction(['sessions', 'proofs'], 'readwrite');
  const session = await tx.objectStore('sessions').get(sessionId);
  if (session?.state !== 'open') {
    await tx.done;
    throw new Error('sitzung ist nicht offen');
  }
  const record: ProofRecord = {
    ...proof,
    key: proofKey(sessionId, proof.stepId),
    sessionId,
    // die regel kommt aus der sitzung, nicht aus der aktuellen einstellung
    phoneBan: session.phoneBan ?? false,
    createdAt: now(),
    synced: false,
  };
  await tx.objectStore('proofs').put(record);
  await tx.done;
  changed();
  return record;
}

export async function listProofs(sessionId: string): Promise<ProofRecord[]> {
  return (await (await db()).getAllFromIndex('proofs', 'session', sessionId)).map(normalizeProof);
}

// servicebuch einer maschine samt einträgen, die noch auf die abnahme warten, neueste zuerst
export async function listServiceLog(machineId: string): Promise<ServiceLogEntry[]> {
  const d = await db();
  const [completions, feedback, acceptances] = await Promise.all([d.getAll('completions'), d.getAll('feedback'), d.getAll('acceptances')]);
  const sameMachineOnly = completions.filter((c) => c.sessionId !== undefined && sameMachine(c.machineId ?? '', machineId));
  // eine abgelehnte arbeit entfällt, sobald sie wiederholt wurde
  const own = sameMachineOnly.filter(
    (c) => c.status !== 'rejected' || !sameMachineOnly.some((x) => x.instructionId === c.instructionId && x.createdAt > c.createdAt),
  );
  const entries = await Promise.all(
    own.map(async (c): Promise<ServiceLogEntry> => {
      const proofs = await listProofs(c.sessionId!);
      const f = feedback.find((x) => x.sessionId === c.sessionId);
      const acceptance = acceptances.find((a) => a.id === c.sessionId);
      return {
        id: c.id!,
        createdAt: c.createdAt,
        instructionId: c.instructionId,
        status: c.status ?? 'done',
        report: f && { cause: f.cause, conditions: f.conditions ?? [], conditionOther: f.conditionOther, solution: f.solution },
        adoptedAt: f?.adoptedAt,
        acceptedAt: acceptance?.acceptedAt,
        rejectedNotes: acceptance && rejection(acceptance)?.notes,
        acceptanceStatus: c.status === 'awaitingAcceptance' ? (acceptance?.status ?? 'open') : undefined,
        photos: proofs.filter((p) => p.kind === 'photo').length,
        signoffs: proofs.filter((p) => p.kind === 'signoff').length,
      };
    }),
  );
  return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listCompletions(): Promise<CompletionRecord[]> {
  return (await db()).getAll('completions');
}

// ---- fernabnahme (uc7) ----

// alle reparaturen, die eine abnahme brauchen. ohne angaben des partners sind sie offen
export async function listAcceptances(): Promise<Acceptance[]> {
  const d = await db();
  const [completions, stored] = await Promise.all([d.getAll('completions'), d.getAll('acceptances')]);
  return completions
    .filter((c) => c.sessionId !== undefined && (c.status === 'awaitingAcceptance' || c.status === 'accepted' || c.status === 'rejected'))
    .map(
      (c) =>
        stored.find((a) => a.id === c.sessionId) ??
        openAcceptance({ id: c.sessionId!, instructionId: c.instructionId, machineId: canonicalMachineId(c.machineId), createdAt: c.createdAt }),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ein übergang der abnahme, abschluss und sitzung wandern bei annahme und ablehnung mit
async function advance(id: string, event: AcceptanceEvent): Promise<void> {
  const tx = (await db()).transaction(['acceptances', 'completions', 'sessions'], 'readwrite');
  try {
    const completion = (await tx.objectStore('completions').getAll()).find((c) => c.sessionId === id);
    if (!completion || completion.status !== 'awaitingAcceptance') throw new Error('wartet nicht auf eine abnahme');
    const current =
      (await tx.objectStore('acceptances').get(id)) ??
      openAcceptance({ id, instructionId: completion.instructionId, machineId: canonicalMachineId(completion.machineId), createdAt: completion.createdAt });
    const next = transition(current, event, now());
    await tx.objectStore('acceptances').put(next);
    if (next.status === 'accepted' || next.status === 'rejected') {
      await tx.objectStore('completions').put({ ...completion, status: next.status, synced: false });
      const session = await tx.objectStore('sessions').get(id);
      if (session) await tx.objectStore('sessions').put({ ...session, state: next.status === 'accepted' ? 'done' : 'rejected' });
    }
  } catch (e) {
    tx.abort();
    await tx.done.catch(() => undefined);
    throw e;
  }
  await tx.done;
  changed();
}

export const submitAcceptance = (id: string, submission: Submission): Promise<void> => advance(id, { type: 'submit', submission });
export const requestCorrection = (id: string, notes: CorrectionNote[]): Promise<void> => advance(id, { type: 'correct', notes });
export const rejectRepair = (id: string, notes: CorrectionNote[]): Promise<void> => advance(id, { type: 'reject', notes });
export const acceptRepair = (id: string): Promise<void> => advance(id, { type: 'accept' });

// der partner ergänzt ein foto, solange die anfrage bei ihm liegt. nachweise der reparatur bleiben unverändert
export async function addAcceptancePhoto(id: string, stepId: string, blob: Blob, deviceNumber?: string): Promise<void> {
  const tx = (await db()).transaction(['sessions', 'acceptances', 'proofs'], 'readwrite');
  const session = await tx.objectStore('sessions').get(id);
  const status = (await tx.objectStore('acceptances').get(id))?.status ?? 'open';
  const phoneBan = session?.phoneBan ?? false;
  const allowed = session?.state === 'awaitingAcceptance' && (status === 'open' || status === 'correction') && (!phoneBan || Boolean(deviceNumber));
  if (!allowed) {
    await tx.done;
    throw new Error('ergänzung ist nicht möglich');
  }
  await tx.objectStore('proofs').put({
    key: `${proofKey(id, stepId)}:${newId()}`,
    sessionId: id,
    stepId,
    kind: 'photo',
    phoneBan,
    deviceNumber,
    blob,
    addedLater: true,
    createdAt: now(),
    synced: false,
  });
  await tx.done;
  changed();
}

// ---- hilfe: chat, besuch und meister-call ----

// legt die ersten nachrichten nur an, wenn der verlauf noch leer ist
export async function openThread(threadId: string, opening: NewMessage[]): Promise<ChatMessage[]> {
  const tx = (await db()).transaction('messages', 'readwrite');
  if ((await tx.store.index('thread').count(threadId)) === 0) {
    for (const m of opening) await tx.store.add({ ...m, threadId, createdAt: now() });
  }
  const all = await tx.store.index('thread').getAll(threadId);
  await tx.done;
  return all;
}

export async function addMessage(threadId: string, message: NewMessage): Promise<void> {
  await (await db()).add('messages', { ...message, threadId, createdAt: now() });
  changed();
}

// verlauf in der übersicht des partners
export interface ThreadSummary {
  threadId: string;
  last: ChatMessage;
  escalated: boolean;
}

// verläufe an diese werkstatt, der neueste zuerst
export async function listThreads(partnerId: string): Promise<ThreadSummary[]> {
  const threads = new Map<string, ThreadSummary>();
  for (const m of await (await db()).getAll('messages')) {
    const owner = parseThreadId(m.threadId)?.partnerId;
    if (owner === undefined || canonicalPartnerId(owner) !== partnerId) continue;
    const old = threads.get(m.threadId);
    threads.set(m.threadId, { threadId: m.threadId, last: m, escalated: (old?.escalated ?? false) || m.key === 'escalated' });
  }
  return [...threads.values()].sort((a, b) => b.last.createdAt.localeCompare(a.last.createdAt));
}

export async function listMessages(threadId: string): Promise<ChatMessage[]> {
  return (await db()).getAllFromIndex('messages', 'thread', threadId);
}

// ein besuch je verlauf, ein weiterer aufruf liefert den vorhandenen
export async function bookVisit(visit: Omit<Visit, 'id' | 'createdAt' | 'synced'>): Promise<Visit> {
  const tx = (await db()).transaction('visits', 'readwrite');
  const existing = (await tx.store.getAll()).find((v) => v.threadId === visit.threadId);
  if (existing) {
    await tx.done;
    return existing;
  }
  const record: Visit = { ...visit, createdAt: now(), synced: false };
  const id = await tx.store.add(record);
  await tx.done;
  changed();
  return { ...record, id };
}

export async function listVisits(machineId: string): Promise<Visit[]> {
  const all = await (await db()).getAll('visits');
  return all.filter((v) => sameMachine(v.machineId, machineId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const slotId = (masterId: string, start: string) => `${masterId}:${start}`;

// bucht einen slot, gesperrte und schon gebuchte lehnt der speicher ab
export async function bookCall(call: Pick<MasterCall, 'masterId' | 'plantId' | 'start' | 'topic' | 'threadId'>): Promise<MasterCall> {
  const tx = (await db()).transaction(['calls', 'blockedSlots'], 'readwrite');
  const isBlocked = (await tx.objectStore('blockedSlots').get(slotId(call.masterId, call.start))) !== undefined;
  const taken = (await tx.objectStore('calls').getAll()).some((c) => c.masterId === call.masterId && c.start === call.start);
  if (isBlocked || taken) {
    await tx.done;
    throw new Error('slot ist nicht frei');
  }
  const record: MasterCall = { ...call, status: 'booked', createdAt: now(), synced: false };
  const id = await tx.objectStore('calls').add(record);
  await tx.done;
  changed();
  return { ...record, id };
}

export async function updateCall(id: number, patch: Partial<Pick<MasterCall, 'status' | 'rating' | 'proposed' | 'recordedAt' | 'endedAt' | 'endedBy'>>): Promise<void> {
  const tx = (await db()).transaction('calls', 'readwrite');
  const call = await tx.store.get(id);
  if (call) await tx.store.put({ ...call, ...patch, synced: false });
  await tx.done;
  changed();
}

// nach beginn sortiert
export async function getCall(id: number): Promise<MasterCall | undefined> {
  return (await db()).get('calls', id);
}

// beendete calls zu einer maschine, für das servicebuch
export async function listCallsForMachine(machineId: string): Promise<MasterCall[]> {
  const all = await (await db()).getAll('calls');
  return all.filter((c) => c.status === 'done' && c.topic.machineId !== undefined && sameMachine(c.topic.machineId, machineId));
}

// alle calls aller meister, für die kennzahlen des herstellers
export async function listAllCalls(): Promise<MasterCall[]> {
  return (await db()).getAll('calls');
}

export async function listSessions(): Promise<RepairSession[]> {
  return (await db()).getAll('sessions');
}

export async function listCalls(masterId: string): Promise<MasterCall[]> {
  const all = await (await db()).getAll('calls');
  return all.filter((c) => c.masterId === masterId).sort((a, b) => a.start.localeCompare(b.start));
}

// ein gebuchter slot lässt sich nicht mehr sperren
export async function setSlotBlocked(masterId: string, start: string, blocked: boolean): Promise<void> {
  const tx = (await db()).transaction(['calls', 'blockedSlots'], 'readwrite');
  const key = slotId(masterId, start);
  const taken = (await tx.objectStore('calls').getAll()).some((c) => c.masterId === masterId && c.start === start);
  if (!blocked) await tx.objectStore('blockedSlots').delete(key);
  else if (!taken) await tx.objectStore('blockedSlots').put({ key, masterId, start });
  await tx.done;
  changed();
}

export async function listBlockedSlots(masterId: string): Promise<string[]> {
  const all = await (await db()).getAll('blockedSlots');
  return all.filter((b) => b.masterId === masterId).map((b) => b.start);
}

// demo zurücksetzen: schließt und löscht die ganze datenbank, der nächste zugriff legt sie leer an
export async function resetDatabase(): Promise<void> {
  (await dbPromise)?.close();
  dbPromise = null;
  await deleteDB('bengkelmeister');
}

// Ausgangsstand der Partner-Rolle: jede Werkstatt hat 1–2 Anfragen und 1–2 Kontrollen. Einmal je Datenbank, nach dem Zurücksetzen wieder
// v4: kontrollen nur im werk der eigenen werkstatt (haltebremse der ra-6), ältere fassungen werden einmal ersetzt
const SEED_PARTNERS = 'seed.partners.v7';
const OLD_PARTNER_SEEDS = ['seed.partners.v1', 'seed.partners.v2', 'seed.partners.v3', 'seed.partners.v4', 'seed.partners.v5', 'seed.partners.v6'];
const SEED_MASTER = 'seed.master.v2';

// Ausgangsstand der Werkstätten. Einmal je Datenbank angelegt; an einem späteren Tag rücken seine Zeiten auf heute,
// damit nichts über Nacht „überfällig“ wird. Änderungen aus einer Probe bleiben dabei erhalten
export async function ensurePartnerDemo(): Promise<void> {
  const tx = (await db()).transaction(['meta', 'messages', 'sessions', 'completions', 'acceptances', 'feedback'], 'readwrite');
  const meta = tx.objectStore('meta');
  const seededAt = (await meta.get(SEED_PARTNERS)) as string | undefined;
  const now = new Date();
  if (seededAt && isSeedDay(seededAt, now)) {
    await tx.done;
    return;
  }
  const messages = tx.objectStore('messages');
  const sessions = tx.objectStore('sessions');
  const completions = tx.objectStore('completions');
  const acceptances = tx.objectStore('acceptances');
  const feedback = tx.objectStore('feedback');
  if (seededAt) {
    const ms = now.getTime() - new Date(seededAt).getTime();
    for (const m of await messages.getAll()) if (DEMO_THREAD_IDS.has(m.threadId)) await messages.put(shiftMessage(m, ms));
    for (const id of DEMO_ACCEPTANCE_IDS) {
      const a = await acceptances.get(id);
      if (a) await acceptances.put(shiftAcceptance(a, ms));
      const session = await sessions.get(id);
      if (session) await sessions.put(shiftSession(session, ms));
    }
    for (const c of await completions.getAll()) if (c.sessionId && DEMO_ACCEPTANCE_IDS.has(c.sessionId)) await completions.put(shiftCompletion({ ...c, seeded: true }, ms));
    for (const f of await feedback.getAll()) if (f.seeded) await feedback.put(shiftCompletion(f, ms));
  } else {
    // frühere fassungen des ausgangsstands entfernen, dann neu anlegen
    const old = (await Promise.all(OLD_PARTNER_SEEDS.map((k) => meta.get(k)))).some((v) => v !== undefined);
    if (old) {
      for (const m of await messages.getAll()) if (isDemoThread(m.threadId) && m.id !== undefined) await messages.delete(m.id);
      for (const c of await completions.getAll()) if (c.sessionId && isDemoAcceptanceId(c.sessionId) && c.id !== undefined) await completions.delete(c.id);
      for (const id of [...DEMO_ACCEPTANCE_IDS, ...LEGACY_DEMO_ACCEPTANCE_IDS]) {
        await acceptances.delete(id);
        await sessions.delete(id);
      }
      for (const f of await feedback.getAll()) if (f.seeded && f.id !== undefined) await feedback.delete(f.id);
      for (const k of OLD_PARTNER_SEEDS) await meta.delete(k);
    }
    const at = now.getTime();
    for (const d of DEMO_THREADS) {
      for (const [message, hoursAgo] of d.messages) await messages.add({ ...message, threadId: demoThreadId(d), createdAt: demoMessageTime(hoursAgo, at) });
    }
    for (const f of demoFieldReports(at)) await feedback.add(f);
    for (const d of DEMO_ACCEPTANCES) {
      const r = demoAcceptanceRecords(d, at);
      await sessions.put(r.session);
      await completions.add(r.completion);
      await acceptances.put(r.acceptance);
    }
  }
  await meta.put(now.toISOString(), SEED_PARTNERS);
  await tx.done;
  changed();
}

// Ausgangsstand des Meisters: ein gebuchter Call und ein beendeter Call mit vorgeschlagener Anleitung, die noch aufzunehmen ist.
// Der gebuchte Call liegt immer auf einem freien, gültigen Slot
export async function ensureMasterDemo(): Promise<void> {
  const tx = (await db()).transaction(['meta', 'calls', 'blockedSlots'], 'readwrite');
  const meta = tx.objectStore('meta');
  const seededAt = (await meta.get(SEED_MASTER)) as string | undefined;
  const now = new Date();
  if (seededAt && isSeedDay(seededAt, now)) {
    await tx.done;
    return;
  }
  const calls = tx.objectStore('calls');
  const master = EXPERTS[0].id;
  const blocked = new Set((await tx.objectStore('blockedSlots').getAllKeys()).map(String).filter((k) => k.startsWith(`${master}:`)).map((k) => k.slice(master.length + 1)));
  const all = await calls.getAll();
  if (seededAt) {
    const ms = now.getTime() - new Date(seededAt).getTime();
    const taken = new Set([...blocked, ...all.filter((c) => !c.seeded && c.masterId === master).map((c) => c.start)]);
    for (const c of all.filter((x) => x.seeded)) {
      const next = shiftCall(c, ms);
      // ein beendeter call bleibt in einer vergangenen sprechzeit
      if (next.status === 'done') {
        const held = pastSlot(now);
        next.start = held.toISOString();
        next.endedAt = new Date(held.getTime() + 25 * 60_000).toISOString();
      }
      // ein gebuchter call muss auf einem gültigen, freien slot liegen
      if (next.status === 'booked' && !suggestSlots(now, { unavailable: taken }).some((x) => x.start.toISOString() === next.start)) {
        next.start = (freeSlot(now, taken) ?? new Date(next.start)).toISOString();
      }
      taken.add(next.start);
      await calls.put(next);
    }
  } else {
    if (await meta.get('seed.master.v1')) {
      for (const c of all) if (c.synced && isDemoCall(c) && c.id !== undefined) await calls.delete(c.id);
      await meta.delete('seed.master.v1');
    }
    const taken = new Set([...blocked, ...all.filter((c) => c.masterId === master && !isDemoCall(c)).map((c) => c.start)]);
    for (const call of demoCalls(now, taken)) await calls.add(call);
  }
  await meta.put(now.toISOString(), SEED_MASTER);
  await tx.done;
  changed();
}

export async function getMeta(key: string): Promise<string | undefined> {
  return (await db()).get('meta', key);
}

export async function setMeta(key: string, value: string): Promise<void> {
  await (await db()).put('meta', value, key);
  changed();
}

// speicher mit einträgen, die auf die synchronisierung warten
const SYNCED = ['feedback', 'failedSteps', 'completions', 'proofs', 'visits', 'calls', 'acceptances'] as const;

export async function pendingCount(): Promise<number> {
  const d = await db();
  const all = await Promise.all(SYNCED.map((name) => d.getAll(name)));
  return all.flat().filter((r) => !r.synced).length;
}

// demo: markiert alles als synchronisiert, ein backend gibt es nicht
export async function markAllSynced(): Promise<void> {
  const d = await db();
  const tx = d.transaction(SYNCED, 'readwrite');
  for (const name of SYNCED) {
    let cursor = await tx.objectStore(name).openCursor();
    while (cursor) {
      if (!cursor.value.synced) await cursor.update({ ...cursor.value, synced: true });
      cursor = await cursor.continue();
    }
  }
  await tx.done;
  changed();
}
