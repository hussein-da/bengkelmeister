// fernabnahme durch einen meister (uc7), vier-augen-prinzip

export type AcceptanceStatus =
  // der partner muss noch angaben ergänzen
  | 'open'
  // liegt beim meister
  | 'submitted'
  // der meister hat um eine ergänzung gebeten, die abnahme bleibt offen
  | 'correction'
  | 'accepted'
  // die arbeit muss wiederholt werden, diese abnahme ist beendet
  | 'rejected';

export interface Measurement {
  // vorgabe mit übersetztem namen oder freier name
  key: 'jawTemperature' | 'elementResistance' | 'brakeCurrent' | 'insulation' | 'earthResistance' | 'custom';
  label?: string;
  value: string;
  unit: string;
}

// was der partner zur abnahme ergänzt
export interface Submission {
  partnerId: string;
  measurements: Measurement[];
  parts: string[];
  k3LicenceNumber: string;
}

// bitte des meisters, als vorlage in jeder sprache lesbar. sie nennt, was fehlt, nie wer etwas falsch gemacht hat
export interface CorrectionNote {
  key: 'photo' | 'measurement' | 'part' | 'k3' | 'redoStep' | 'redoPart' | 'redoMeasure' | 'free';
  // nummer des schritts ab 0
  step?: number;
  text?: string;
}

export interface HistoryEntry {
  at: string;
  action: 'submit' | 'correction' | 'accept' | 'reject';
  notes?: CorrectionNote[];
}

export interface Acceptance {
  // gleich der reparatursitzung
  id: string;
  instructionId: string;
  machineId: string;
  status: AcceptanceStatus;
  submission?: Submission;
  submittedAt?: string;
  acceptedAt?: string;
  history: HistoryEntry[];
  // ende der reparatur
  createdAt: string;
  synced: boolean;
}

export type AcceptanceEvent =
  | { type: 'submit'; submission: Submission }
  | { type: 'correct'; notes: CorrectionNote[] }
  | { type: 'accept' }
  // ablehnung: die arbeit muss wiederholt werden. nur sie zählt für den entzug des siegels
  | { type: 'reject'; notes: CorrectionNote[] };

export class AcceptanceError extends Error {}

// offene abnahme, solange der partner noch nichts geschickt hat
export const openAcceptance = (a: Pick<Acceptance, 'id' | 'instructionId' | 'machineId' | 'createdAt'>): Acceptance => ({
  ...a,
  status: 'open',
  history: [],
  synced: true,
});

// ---- angaben prüfen ----

// zahl mit punkt oder komma, je nach gewohnheit
export function parseMeasured(value: string): number | null {
  const v = value.trim().replace(',', '.');
  return /^-?[0-9]+(\.[0-9]+)?$/.test(v) ? Number(v) : null;
}

export type SubmissionGap = 'measurements' | 'parts' | 'k3';

const named = (m: Measurement) => m.key !== 'custom' || Boolean(m.label?.trim());
const filledRow = (m: Measurement) => Boolean(m.value.trim());

// nur ausgefüllte zeilen gehen an den meister
export const cleanSubmission = (s: Submission): Submission => ({
  ...s,
  measurements: s.measurements.filter(filledRow).map((m) => ({ ...m, value: m.value.trim(), label: m.label?.trim() })),
  parts: s.parts.map((p) => p.trim()).filter(Boolean),
  k3LicenceNumber: s.k3LicenceNumber.trim(),
});

// was vor dem abschicken noch fehlt
export function submissionGaps(input: Submission): SubmissionGap[] {
  const s = cleanSubmission(input);
  const gaps: SubmissionGap[] = [];
  if (s.measurements.length === 0 || s.measurements.some((m) => !named(m) || parseMeasured(m.value) === null || !m.unit.trim())) gaps.push('measurements');
  if (s.parts.length === 0) gaps.push('parts');
  if (!s.k3LicenceNumber) gaps.push('k3');
  return gaps;
}

const validNotes = (notes: CorrectionNote[]) =>
  notes.length > 0 && notes.every((n) => (n.key === 'free' ? Boolean(n.text?.trim()) : (n.key !== 'photo' && n.key !== 'redoStep') || n.step !== undefined));

// ---- übergänge ----

// partner: offen oder korrektur -> beim meister. meister: beim meister -> korrektur, angenommen oder abgelehnt. sonst nichts
export function transition(a: Acceptance, event: AcceptanceEvent, at: string): Acceptance {
  switch (event.type) {
    case 'submit': {
      if (a.status !== 'open' && a.status !== 'correction') throw new AcceptanceError('liegt schon beim meister oder ist abgenommen');
      if (submissionGaps(event.submission).length > 0) throw new AcceptanceError('angaben fehlen');
      return {
        ...a,
        status: 'submitted',
        submission: cleanSubmission(event.submission),
        submittedAt: at,
        history: [...a.history, { at, action: 'submit' }],
        synced: false,
      };
    }
    case 'correct':
      if (a.status !== 'submitted') throw new AcceptanceError('liegt nicht beim meister');
      if (!validNotes(event.notes)) throw new AcceptanceError('begründung fehlt');
      return { ...a, status: 'correction', history: [...a.history, { at, action: 'correction', notes: event.notes }], synced: false };
    case 'reject':
      if (a.status !== 'submitted') throw new AcceptanceError('liegt nicht beim meister');
      if (!validNotes(event.notes)) throw new AcceptanceError('begründung fehlt');
      return { ...a, status: 'rejected', history: [...a.history, { at, action: 'reject', notes: event.notes }], synced: false };
    case 'accept':
      if (a.status !== 'submitted') throw new AcceptanceError('liegt nicht beim meister');
      return { ...a, status: 'accepted', acceptedAt: at, history: [...a.history, { at, action: 'accept' }], synced: false };
  }
}

// der partner darf ergänzen, solange die anfrage bei ihm liegt
export const canPartnerEdit = (a: Acceptance): boolean => a.status === 'open' || a.status === 'correction';

// ---- zeit seit eingang ----

export const OVERDUE_HOURS = 24;

export const minutesSince = (from: string, now: Date): number => Math.max(0, Math.floor((now.getTime() - new Date(from).getTime()) / 60000));

// der meister prüft innerhalb von 24 stunden
export const isOverdue = (a: Acceptance, now: Date): boolean =>
  a.status === 'submitted' && a.submittedAt !== undefined && minutesSince(a.submittedAt, now) > OVERDUE_HOURS * 60;

// letzte bitte des meisters
export const lastCorrection = (a: Acceptance): HistoryEntry | undefined => a.history.filter((h) => h.action === 'correction').at(-1);

// begründung der ablehnung
export const rejection = (a: Acceptance): HistoryEntry | undefined => a.history.find((h) => h.action === 'reject');

// beendet, es gibt nichts mehr zu tun
export const isClosed = (a: Acceptance): boolean => a.status === 'accepted' || a.status === 'rejected';

// zählt die reparatur für die garantie: abgenommen und innerhalb der garantiezeit beendet
export const countsForWarranty = (repairedAt: string, warrantyUntil: string): boolean => repairedAt.slice(0, 10) <= warrantyUntil;
