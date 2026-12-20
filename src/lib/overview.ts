// Kennzahlen und „Als Nächstes“ der Übersichten. Rein und ohne Oberfläche, damit sie sich testen lassen
import type { ThreadSummary } from '../db/store';
import { canPartnerEdit, isOverdue } from './acceptance';
import type { Acceptance } from './acceptance';
import type { MasterCall } from './help';
import type { InstalledMachine } from './machines';
import type { SealStatus } from './seal';

// eigene Reparaturen des Technikers auf diesem Gerät, die neueste zuerst. Kachel und Liste nutzen diese eine Funktion.
// Einträge aus dem Ausgangsstand der Werkstätten gehören nicht dazu
export const ownRepairs = <T extends { createdAt: string; seeded?: boolean }>(completions: T[]): T[] =>
  completions.filter((c) => !c.seeded).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

// was eine Werkstatt jetzt tun muss: Anfragen ohne Antwort (älteste zuerst), Kontrollen zum Ergänzen, Kontrollen beim Meister
export interface PartnerWork {
  unread: ThreadSummary[];
  todo: Acceptance[];
  waiting: Acceptance[];
}

export function partnerWork(threads: ThreadSummary[], acceptances: Acceptance[]): PartnerWork {
  return {
    unread: threads.filter((x) => x.last.from === 'user').sort((a, b) => a.last.createdAt.localeCompare(b.last.createdAt)),
    todo: acceptances.filter(canPartnerEdit).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    waiting: acceptances.filter((a) => a.status === 'submitted'),
  };
}

export const sealCount = (statuses: SealStatus[]): { valid: number; total: number } => ({ valid: statuses.filter((s) => s === 'valid').length, total: statuses.length });

// Warteschlange des Meisters: älteste Anfrage zuerst, dazu wie viele die 24 Stunden überschritten haben
export function masterQueue(acceptances: Acceptance[], now: Date): { queue: Acceptance[]; overdue: number } {
  const queue = acceptances.filter((a) => a.status === 'submitted').sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''));
  return { queue, overdue: queue.filter((a) => isOverdue(a, now)).length };
}

// Maschinen, deren Garantie in den nächsten Tagen endet (heute eingeschlossen), die früheste zuerst
export function warrantyDue(machines: Pick<InstalledMachine, 'serial' | 'warrantyUntil'>[], now: Date, days = 90): Pick<InstalledMachine, 'serial' | 'warrantyUntil'>[] {
  const today = now.toISOString().slice(0, 10);
  const limit = new Date(now.getTime() + days * 86_400_000).toISOString().slice(0, 10);
  return machines.filter((m) => m.warrantyUntil >= today && m.warrantyUntil <= limit).sort((a, b) => a.warrantyUntil.localeCompare(b.warrantyUntil));
}

// anstehende Calls (gebucht, noch nicht beendet), der früheste zuerst. Kachel „Gebuchte Calls“ und Liste in den Terminen
export const upcomingCalls = (calls: MasterCall[]): MasterCall[] => calls.filter((c) => c.status !== 'done').sort((a, b) => a.start.localeCompare(b.start));

// Kennzahlen des Herstellers aus den Daten der App (Balanced Scorecard, Case Study Task 4a).
// Erstlösungsquote (P1): abgeschlossene Reparaturen ohne Meister-Call in derselben Sitzung.
// Reparaturzeit (C1): Mittel von Beginn der Sitzung bis zum Abschluss. Ohne abgeschlossene Reparatur gibt es keinen Wert
export interface FieldKpis {
  closed: number;
  firstFix: number | null;
  mttrHours: number | null;
}
export function fieldKpis(
  completions: { sessionId?: string; createdAt: string; status?: string }[],
  sessions: { id: string; startedAt: string }[],
  calls: { topic: { sessionId?: string } }[],
): FieldKpis {
  const closed = completions.filter((c) => c.status === undefined || c.status === 'done' || c.status === 'accepted');
  if (closed.length === 0) return { closed: 0, firstFix: null, mttrHours: null };
  const helped = new Set(calls.map((c) => c.topic.sessionId).filter(Boolean));
  const firstFix = closed.filter((c) => !c.sessionId || !helped.has(c.sessionId)).length / closed.length;
  const durations = closed.flatMap((c) => {
    const s = sessions.find((x) => x.id === c.sessionId);
    return s ? [(new Date(c.createdAt).getTime() - new Date(s.startedAt).getTime()) / 3_600_000] : [];
  });
  const mttrHours = durations.length > 0 ? durations.reduce((a, b) => a + b, 0) / durations.length : null;
  return { closed: closed.length, firstFix, mttrHours };
}

// vorgeschlagene Anleitungen, die der Meister noch aufnehmen muss, die älteste zuerst
export const toRecord = (calls: MasterCall[]): MasterCall[] => calls.filter((c) => c.proposed && !c.recordedAt).sort((a, b) => a.start.localeCompare(b.start));
