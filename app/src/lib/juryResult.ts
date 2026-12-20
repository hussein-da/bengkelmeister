import { DEVICES } from './testResult.ts';
import type { DeviceKind } from './testResult.ts';

// ein lauf im vr-testmodus der jury (/uji): ohne namen, fotos und freitext. die kennung (J01, J02 …) vergibt der server.
// die prüfung nutzen app und server, der server nimmt nur, was hier durchkommt

export const JURY_VERSION = 1;

export interface JuryRun {
  v: typeof JURY_VERSION;
  // zufällige kennung des laufs auf dem gerät, damit ein erneut gesendeter lauf nicht doppelt zählt
  run: string;
  guideId: string;
  start: string;
  end: string;
  durationS: number;
  right: number;
  total: number;
  attempts: number;
  wrongParts: number;
  // griffe in den gefahrenbereich, solange die maschine lief
  hazards: number;
  lockoutOk: boolean;
  passed: boolean;
  device: DeviceKind;
  app: string;
}

// gespeicherter lauf mit kennung
export interface JuryRow extends JuryRun {
  code: string;
}

// kennung der läufe: J01, J02 …
export const juryCode = (n: number): string => `J${String(Math.max(1, Math.floor(n))).padStart(2, '0')}`;

const RUN = /^[a-z0-9]{8,32}$/;
const ID = /^[a-z0-9][a-z0-9\-_.]{0,59}$/i;
const CODE = /^J\d{2,4}$/;
const ISO = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
const count = (v: unknown, max = 10_000): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

// strenge prüfung, unbekannte felder fallen weg
export function validateJuryRun(raw: unknown): JuryRun | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.run !== 'string' || !RUN.test(r.run)) return null;
  if (typeof r.guideId !== 'string' || !ID.test(r.guideId)) return null;
  if (!ISO(r.start) || !ISO(r.end) || Date.parse(r.end) < Date.parse(r.start)) return null;
  if (typeof r.durationS !== 'number' || !Number.isFinite(r.durationS) || r.durationS < 0 || r.durationS > 86_400) return null;
  if (!count(r.total, 100) || !count(r.right, 100) || (r.right as number) > (r.total as number)) return null;
  if (!count(r.attempts) || !count(r.wrongParts) || !count(r.hazards)) return null;
  if (typeof r.lockoutOk !== 'boolean' || typeof r.passed !== 'boolean') return null;
  if (!DEVICES.includes(r.device as DeviceKind)) return null;
  if (typeof r.app !== 'string' || !/^[A-Za-z0-9.\-]{1,40}$/.test(r.app)) return null;
  return {
    v: JURY_VERSION,
    run: r.run,
    guideId: r.guideId,
    start: r.start,
    end: r.end,
    durationS: Math.round(r.durationS),
    right: r.right as number,
    total: r.total as number,
    attempts: r.attempts as number,
    wrongParts: r.wrongParts as number,
    hazards: r.hazards as number,
    lockoutOk: r.lockoutOk,
    passed: r.passed,
    device: r.device as DeviceKind,
    app: r.app,
  };
}

export function validateJuryRow(raw: unknown): JuryRow | null {
  const run = validateJuryRun(raw);
  const code = (raw as { code?: unknown } | null)?.code;
  return run && typeof code === 'string' && CODE.test(code) ? { code, ...run } : null;
}

const COLUMNS = ['code', 'start', 'end', 'durationS', 'right', 'total', 'attempts', 'wrongParts', 'hazards', 'lockoutOk', 'passed', 'guideId', 'device', 'app'] as const;

// nur zahlen, wahrheitswerte und geprüfte kennungen, deshalb ohne maskierung
export const juryCsv = (rows: JuryRow[]): string => [COLUMNS.join(','), ...rows.map((r) => COLUMNS.map((c) => String(r[c])).join(','))].join('\n') + '\n';
