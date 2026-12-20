// eine reparatursitzung hält alle nachweise genau einer reparatur zusammen

export interface RepairSession {
  id: string;
  instructionId: string;
  machineId: string;
  startedAt: string;
  // regel des werks beim beginn, fehlt in älteren sitzungen
  plantId?: string;
  phoneBan?: boolean;
  // abgebrochene sitzungen bleiben stehen, ihre nachweise gelten nie für eine andere
  // wartet: rote linie ohne meisterabnahme. abgelehnt: die arbeit beginnt mit einer neuen sitzung
  state: 'open' | 'done' | 'awaitingAcceptance' | 'rejected' | 'aborted';
}

// schlüssel eines nachweises: ohne sitzung gäbe es verwechslungen mit früheren reparaturen
export const proofKey = (sessionId: string, stepId: string): string => `${sessionId}:${stepId}`;

export type EntryDecision = 'resume' | 'ask' | 'start';

// was beim öffnen einer anleitung passiert, wenn es vielleicht noch eine offene sitzung gibt
export function decideEntry(open: RepairSession | undefined, activeId: string | null, proofCount: number): EntryDecision {
  if (!open) return 'start';
  // dieselbe reparatur im selben fenster, zum beispiel nach einem call oder neuladen
  if (open.id === activeId) return 'resume';
  // ältere offene sitzung: mit nachweisen entscheidet der mensch, ohne nachweise neu beginnen
  return proofCount > 0 ? 'ask' : 'start';
}
