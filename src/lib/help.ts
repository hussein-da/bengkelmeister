// hilfe in drei stufen: anleitung, lokaler partner, meister

// worum es geht, wandert vom schritt über den chat bis zum call mit
export interface HelpTopic {
  machineId: string;
  instructionId?: string;
  stepId?: string;
  // nummer des schritts ab 0
  step?: number;
  sessionId?: string;
}

// ein verlauf je reparatur und schritt, ohne reparatur ein allgemeiner verlauf je maschine
export const threadIdOf = (t: HelpTopic): string => [t.machineId, t.instructionId ?? '-', t.stepId ?? '-', t.sessionId ?? '-'].join('|');

// verlauf mit einer werkstatt, die kennung trägt alles, was der partner zur anzeige braucht
export const partnerThreadId = (t: HelpTopic, partnerId: string): string => `${threadIdOf(t)}|${partnerId}`;

export function parseThreadId(id: string): { topic: HelpTopic; partnerId: string } | null {
  const parts = id.split('|');
  if (parts.length !== 5) return null;
  const [machineId, instructionId, stepId, sessionId, partnerId] = parts;
  const value = (v: string) => (v === '-' ? undefined : v);
  return { topic: { machineId, instructionId: value(instructionId), stepId: value(stepId), sessionId: value(sessionId) }, partnerId };
}

// vorbereitete nachrichten, gespeichert wird der schlüssel, damit sie der sprache des nutzers folgen
export const CHAT_KEYS = [
  'context',
  'greeting',
  'explain',
  'askGeneral',
  'photoSent',
  'photoReply',
  'explained',
  'explainedReply',
  'visitAsk',
  'visitReply',
  'escalated',
] as const;
// frei ist selbst geschriebener text, er wird nicht übersetzt
export type ChatKey = (typeof CHAT_KEYS)[number] | 'free';

export interface ChatMessage {
  id?: number;
  threadId: string;
  from: 'user' | 'partner' | 'system';
  key: ChatKey;
  createdAt: string;
  blob?: Blob;
  text?: string;
  // termin eines besuchs
  at?: string;
}

export type NewMessage = Omit<ChatMessage, 'id' | 'threadId' | 'createdAt'>;

// erste nachrichten eines verlaufs, maschine und schritt gehen automatisch mit
export const openingMessages = (t: HelpTopic): NewMessage[] => [
  { from: 'user', key: 'context' },
  { from: 'partner', key: 'greeting' },
  { from: 'partner', key: t.stepId ? 'explain' : 'askGeneral' },
];

export interface Visit {
  id?: number;
  threadId: string;
  machineId: string;
  partnerId: string;
  instructionId?: string;
  step?: number;
  at: string;
  createdAt: string;
  synced: boolean;
}

// gebuchter call mit einem meister
export interface MasterCall {
  id?: number;
  masterId: string;
  plantId: string;
  // beginn des slots als iso-zeit
  start: string;
  topic: HelpTopic;
  status: 'booked' | 'done';
  rating?: number;
  // verlauf mit der werkstatt, aus dem der techniker weitergegeben hat. der meister liest ihn im termin (befund g2)
  threadId?: string;
  // der techniker schlägt eine neue anleitung vor
  proposed?: boolean;
  // der meister hat die vorgeschlagene anleitung aufgenommen
  recordedAt?: string;
  // ende des simulierten calls, auf welcher seite er beendet wurde
  endedAt?: string;
  endedBy?: 'technician' | 'master';
  // gehört zum ausgangsstand des meisters
  seeded?: boolean;
  createdAt: string;
  synced: boolean;
}
