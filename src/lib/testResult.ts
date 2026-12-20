import { LANGS, ROLES } from './types.ts';
import type { L10n, Lang, Role } from './types.ts';

// testmodus: ein ergebnis je aufgabe, ohne namen, fotos und freitext.
// die prüfung hier nutzen app und server, der server nimmt nur, was hier durchkommt

export const RESULT_VERSION = 1;

// teilnehmer-code wie T1-03 (test 1, teilnehmer 3) oder T2-05
const CODE = /^(T\d{1,2})-(\d{1,3})$/;

export function parseTestCode(raw: string | null | undefined): { code: string; test: string } | null {
  const m = CODE.exec((raw ?? '').trim().toUpperCase());
  return m ? { code: m[0], test: m[1] } : null;
}

export const OUTCOMES = ['yes', 'partly', 'no'] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const DEVICES = ['phone', 'tablet', 'pc', 'quest'] as const;
export type DeviceKind = (typeof DEVICES)[number];

// grob genug, dass kein gerät wiederzuerkennen ist
export function deviceKind(userAgent: string, coarsePointer: boolean, shortSide: number): DeviceKind {
  if (/OculusBrowser|Quest/i.test(userAgent)) return 'quest';
  if (!coarsePointer) return 'pc';
  return shortSide < 600 ? 'phone' : 'tablet';
}

export interface TaskResult {
  v: typeof RESULT_VERSION;
  code: string;
  test: string;
  taskId: string;
  start: string;
  end: string;
  durationS: number;
  outcome: Outcome;
  helpCount: number;
  failedSteps: number;
  // besuchte seiten der app in der reihenfolge, nur pfade ohne query
  pages: string[];
  device: DeviceKind;
  lang: Lang;
  // stand des codes, zum beispiel der commit
  app: string;
}

const MAX_PAGES = 200;
const PAGE = /^\/[A-Za-z0-9\-._/]{0,150}$/;
const ID = /^[a-z0-9][a-z0-9\-_.]{0,59}$/i;
const ISO = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
const count = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 10_000;

// nur pfade, keine query: dort könnten schlüssel oder codes stehen
export function cleanPage(path: string): string | null {
  const p = path.split(/[?#]/)[0];
  return PAGE.test(p) ? p : null;
}

// strenge prüfung, unbekannte felder fallen weg
export function validateResult(raw: unknown): TaskResult | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const parsed = parseTestCode(typeof r.code === 'string' ? r.code : null);
  if (!parsed || r.test !== parsed.test) return null;
  if (typeof r.taskId !== 'string' || !ID.test(r.taskId)) return null;
  if (!ISO(r.start) || !ISO(r.end) || Date.parse(r.end) < Date.parse(r.start)) return null;
  if (typeof r.durationS !== 'number' || !Number.isFinite(r.durationS) || r.durationS < 0 || r.durationS > 86_400) return null;
  if (!OUTCOMES.includes(r.outcome as Outcome) || !DEVICES.includes(r.device as DeviceKind)) return null;
  if (!LANGS.includes(r.lang as Lang)) return null;
  if (!count(r.helpCount) || !count(r.failedSteps)) return null;
  if (!Array.isArray(r.pages) || r.pages.length > MAX_PAGES || !r.pages.every((p) => typeof p === 'string' && PAGE.test(p))) return null;
  if (typeof r.app !== 'string' || !/^[A-Za-z0-9.\-]{1,40}$/.test(r.app)) return null;
  return {
    v: RESULT_VERSION,
    code: parsed.code,
    test: parsed.test,
    taskId: r.taskId,
    start: r.start,
    end: r.end,
    durationS: Math.round(r.durationS),
    outcome: r.outcome as Outcome,
    helpCount: r.helpCount,
    failedSteps: r.failedSteps,
    pages: r.pages as string[],
    device: r.device as DeviceKind,
    lang: r.lang as Lang,
    app: r.app,
  };
}

const CSV_COLUMNS = ['code', 'test', 'taskId', 'start', 'end', 'durationS', 'outcome', 'helpCount', 'failedSteps', 'pages', 'device', 'lang', 'app'] as const;

const csvCell = (v: unknown): string => {
  const s = Array.isArray(v) ? v.join(' > ') : String(v);
  // keine formeln in tabellenprogrammen
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",;\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function toCsv(rows: TaskResult[]): string {
  return [CSV_COLUMNS.join(','), ...rows.map((r) => CSV_COLUMNS.map((c) => csvCell(r[c])).join(','))].join('\n') + '\n';
}

// ---- aufgaben aus der konfigurationsdatei (public/test-tasks.json) ----

export interface TestTask {
  id: string;
  title: L10n;
  text: L10n;
  // seite, die beim start der aufgabe geöffnet wird
  start?: string;
  // rolle und sprache, die beim start eingestellt werden (zum beispiel hersteller auf englisch)
  role?: Role;
  lang?: Lang;
}

export interface TestPlan {
  title: L10n;
  tasks: TestTask[];
}

export type TestConfig = Record<string, TestPlan>;

const isL10n = (v: unknown): v is L10n =>
  typeof v === 'object' && v !== null && LANGS.every((l) => typeof (v as Record<string, unknown>)[l] === 'string');

export function parseTestConfig(raw: unknown): TestConfig {
  const out: TestConfig = {};
  const tests = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>).tests : null;
  if (typeof tests !== 'object' || tests === null) return out;
  for (const [key, plan] of Object.entries(tests as Record<string, unknown>)) {
    if (!/^T\d{1,2}$/.test(key) || typeof plan !== 'object' || plan === null) continue;
    const p = plan as Record<string, unknown>;
    if (!isL10n(p.title) || !Array.isArray(p.tasks)) continue;
    const tasks = p.tasks.flatMap((t): TestTask[] => {
      if (typeof t !== 'object' || t === null) return [];
      const x = t as Record<string, unknown>;
      if (typeof x.id !== 'string' || !ID.test(x.id) || !isL10n(x.title) || !isL10n(x.text)) return [];
      const start = typeof x.start === 'string' && cleanPage(x.start) ? x.start : undefined;
      const role = ROLES.includes(x.role as Role) ? (x.role as Role) : undefined;
      const lang = LANGS.includes(x.lang as Lang) ? (x.lang as Lang) : undefined;
      return [{ id: x.id, title: x.title, text: x.text, start, role, lang }];
    });
    out[key] = { title: p.title, tasks };
  }
  return out;
}
