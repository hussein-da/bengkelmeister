import type { Lang } from './types';

// zustand der live-demo, wird von der regie gesteuert und auf alle geräte verteilt
// drei hilfestufen (d4): anleitung, lokaler partner, erst danach der meister
export const PHASES = ['running', 'fault', 'partner', 'call', 'published', 'resolved'] as const;
export type Phase = (typeof PHASES)[number];
export type DemoMode = 'live' | 'playback';

export interface DemoState {
  phase: Phase;
  faultAt: number | null;
  resolvedAt: number | null;
  // beginn des gesprächs mit dem lokalen partner
  partnerAt: number | null;
  callAt: number | null;
  // rückfluss-ansicht (dashboard) auf dem publikumsbildschirm
  dash: boolean;
  step: number;
  lang: Lang;
  mode: DemoMode;
  // zeitraffer: simulierte millisekunden je echter millisekunde
  speed: number;
  rev: number;
}

export type DemoCommand =
  | { cmd: 'fault' }
  | { cmd: 'partner' }
  | { cmd: 'call' }
  | { cmd: 'next' }
  | { cmd: 'resolve' }
  | { cmd: 'step'; step: number }
  | { cmd: 'resetCounter' }
  | { cmd: 'dashboard'; on?: boolean }
  | { cmd: 'reset' }
  | { cmd: 'lang'; lang: Lang }
  | { cmd: 'cycleLang' }
  | { cmd: 'mode'; mode: DemoMode }
  | { cmd: 'speed'; speed: number };

// beispielwerte der demo, keine echten zahlen
export const ASSUMED_COST_PER_HOUR_EUR = 1500;
// beispielkurs für die anzeige in rupiah, kein tageskurs
export const EXAMPLE_EUR_TO_IDR = 19000;
export const ASSUMED_WAIT_WITHOUT_REMOTE_HOURS = 48;
export const DEFAULT_SPEED = 60;

// schritte der vorbereiteten beispielaufnahme, gilt im wiedergabemodus ohne live-anleitung
export const SAMPLE_STEP_COUNT = 5;

export const initialDemo = (lang: Lang = 'en'): DemoState => ({
  phase: 'running',
  faultAt: null,
  resolvedAt: null,
  partnerAt: null,
  callAt: null,
  dash: false,
  step: 0,
  lang,
  mode: 'live',
  speed: DEFAULT_SPEED,
  rev: 0,
});

const LANG_ORDER: Lang[] = ['en', 'id', 'de'];

// wendet einen befehl an, stepCount ist die zahl der schritte der gespeicherten anleitung
export function reduceDemo(s: DemoState, c: DemoCommand, now: number, stepCount = SAMPLE_STEP_COUNT): DemoState {
  const next = (patch: Partial<DemoState>): DemoState => ({ ...s, ...patch, rev: s.rev + 1 });
  switch (c.cmd) {
    case 'fault':
      return s.phase === 'running' ? next({ phase: 'fault', faultAt: now, resolvedAt: null, partnerAt: null, callAt: null, dash: false, step: 0 }) : s;
    case 'partner':
      return s.phase === 'fault' ? next({ phase: 'partner', partnerAt: now }) : s;
    // der meister kommt nur über den partner ins spiel
    case 'call':
      return s.phase === 'partner' ? next({ phase: 'call', callAt: now }) : s;
    case 'resolve':
      return s.phase === 'resolved' || s.phase === 'running' ? s : next({ phase: 'resolved', resolvedAt: now });
    case 'next':
      switch (s.phase) {
        case 'running':
          return reduceDemo(s, { cmd: 'fault' }, now, stepCount);
        case 'fault':
          return next({ phase: 'partner', partnerAt: now });
        case 'partner':
          return next({ phase: 'call', callAt: now });
        case 'call':
          return next({ phase: 'published', step: 0 });
        case 'published':
          return s.step < stepCount - 1 ? next({ step: s.step + 1 }) : next({ phase: 'resolved', resolvedAt: now });
        default:
          return s;
      }
    case 'step':
      return s.phase === 'published' ? next({ step: Math.max(0, Math.min(stepCount - 1, c.step)) }) : s;
    case 'resetCounter':
      return s.phase === 'running' ? s : next({ faultAt: now, resolvedAt: s.phase === 'resolved' ? now : null });
    case 'reset':
      return { ...initialDemo(s.lang), mode: s.mode, speed: s.speed, rev: s.rev + 1 };
    case 'dashboard':
      return next({ dash: c.on ?? !s.dash });
    case 'lang':
      return next({ lang: c.lang });
    case 'cycleLang':
      return next({ lang: LANG_ORDER[(LANG_ORDER.indexOf(s.lang) + 1) % LANG_ORDER.length] });
    case 'mode':
      return next({ mode: c.mode });
    case 'speed':
      return next({ speed: Math.max(1, c.speed) });
  }
}

// stillstand in simulierten millisekunden
export function downtimeMs(s: DemoState, now: number): number {
  if (s.faultAt === null) return 0;
  return Math.max(0, (s.resolvedAt ?? now) - s.faultAt) * s.speed;
}

export const hoursOf = (ms: number): number => ms / 3_600_000;
export const costEur = (ms: number): number => hoursOf(ms) * ASSUMED_COST_PER_HOUR_EUR;

export interface Savings {
  hours: number;
  eur: number;
}

// eingesparte zeit gegenüber der angenommenen wartezeit auf einen experten vor ort
export function savings(s: DemoState, now: number): Savings {
  const hours = Math.max(0, ASSUMED_WAIT_WITHOUT_REMOTE_HOURS - hoursOf(downtimeMs(s, now)));
  return { hours, eur: hours * ASSUMED_COST_PER_HOUR_EUR };
}

// maschine steht still, solange eine störung offen ist
export const isFaulted = (s: DemoState): boolean => s.phase === 'fault' || s.phase === 'partner' || s.phase === 'call' || s.phase === 'published';

// wann die nachrichten im chat mit dem partner erscheinen, in millisekunden
export const PARTNER_CHAT_MS = [0, 2500, 6000, 9000] as const;

export const partnerMessages = (s: DemoState, now: number): number =>
  s.partnerAt === null ? 0 : PARTNER_CHAT_MS.filter((ms) => now - s.partnerAt! >= ms).length;

// wie lange der call läuft, bis der untertitel von beat vier auf beat fünf wechselt
export const CALL_BEAT_SWITCH_MS = 15000;

// welcher beat des drehbuchs gerade läuft
export function beatOf(s: DemoState, now: number): number {
  if (s.dash) return 8;
  switch (s.phase) {
    case 'running':
      return 1;
    case 'fault':
      return 2;
    case 'partner':
      return 3;
    case 'call':
      return s.callAt !== null && now - s.callAt > CALL_BEAT_SWITCH_MS ? 5 : 4;
    case 'published':
      return 6;
    case 'resolved':
      return 7;
  }
}
