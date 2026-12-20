import { useEffect, useState, useSyncExternalStore } from 'react';
import { deviceKind, parseTestCode, parseTestConfig, validateResult } from '../lib/testResult';
import type { Outcome, TaskResult, TestConfig } from '../lib/testResult';
import type { Lang } from '../lib/types';
import { withBase } from '../router';

// testmodus über ?test=T1-03: eine sitzung je teilnehmer, ein ergebnis je aufgabe.
// gespeichert wird nur, was in lib/testResult.ts steht: zeiten, zähler, seitenpfade, gerät, sprache

const SESSION = 'bm.test';
const QUEUE = 'bm.testQueue';
const ALL = 'bm.testAll';
const EVENT = 'bm:test';

// gilt nur für die hilfe-bereiche, ein wechsel innerhalb zählt nicht doppelt
const HELP = /^\/(help|help\/chat|call)$/;

interface Running {
  taskId: string;
  start: string;
  helpCount: number;
  failedSteps: number;
  pages: string[];
  inHelp: boolean;
}

export interface TestSession {
  code: string;
  test: string;
  startedAt: string;
  current?: Running;
  done: string[];
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // speicher voll oder gesperrt
  }
}

let cache: { raw: string | null; value: TestSession | null } | null = null;
export function currentTest(): TestSession | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SESSION);
  } catch {
    raw = null;
  }
  if (!cache || cache.raw !== raw) {
    const s = raw ? read<TestSession | null>(SESSION, null) : null;
    cache = { raw, value: s && parseTestCode(s.code) ? s : null };
  }
  return cache.value;
}

const changed = () => window.dispatchEvent(new Event(EVENT));
const save = (s: TestSession | null) => {
  write(SESSION, s);
  changed();
};

// beim start der seite: ?test=T1-03 beginnt eine sitzung, ein anderer code eine neue
export function startTestFromLink(search: string): void {
  const parsed = parseTestCode(new URLSearchParams(search).get('test'));
  if (!parsed) return;
  const now = currentTest();
  if (now?.code === parsed.code) return;
  save({ ...parsed, startedAt: new Date().toISOString(), done: [] });
}

export const queuedResults = (): TaskResult[] => read<TaskResult[]>(QUEUE, []);
export const allResults = (): TaskResult[] => read<TaskResult[]>(ALL, []);

function device(): TaskResult['device'] {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return deviceKind(navigator.userAgent, coarse, Math.min(screen.width, screen.height));
}

export function startTask(taskId: string): void {
  const s = currentTest();
  if (!s) return;
  // die seite beim start zählt mit, auch wenn die aufgabe dort beginnt
  const here = location.pathname.replace(/\/$/, '') || '/';
  save({ ...s, current: { taskId, start: new Date().toISOString(), helpCount: 0, failedSteps: 0, pages: [here], inHelp: HELP.test(here) } });
}

// jede besuchte seite der app, ohne query
export function testPage(path: string): void {
  const s = currentTest();
  const c = s?.current;
  if (!s || !c) return;
  const p = path.split(/[?#]/)[0];
  if (c.pages.at(-1) === p) return;
  const help = HELP.test(p);
  save({ ...s, current: { ...c, pages: [...c.pages, p].slice(-200), helpCount: c.helpCount + (help && !c.inHelp ? 1 : 0), inHelp: help } });
}

// „schritt hat nicht funktioniert“
export function testFailedStep(): void {
  const s = currentTest();
  if (!s?.current) return;
  save({ ...s, current: { ...s.current, failedSteps: s.current.failedSteps + 1 } });
}

export function finishTask(outcome: Outcome, lang: Lang): TaskResult | null {
  const s = currentTest();
  const c = s?.current;
  if (!s || !c) return null;
  const end = new Date().toISOString();
  const result = validateResult({
    v: 1,
    code: s.code,
    test: s.test,
    taskId: c.taskId,
    start: c.start,
    end,
    durationS: (Date.parse(end) - Date.parse(c.start)) / 1000,
    outcome,
    helpCount: c.helpCount,
    failedSteps: c.failedSteps,
    pages: c.pages,
    device: device(),
    lang,
    app: __APP_VERSION__,
  });
  if (result) {
    write(QUEUE, [...queuedResults(), result]);
    write(ALL, [...allResults(), result]);
  }
  save({ ...s, current: undefined, done: [...s.done.filter((d) => d !== c.taskId), c.taskId] });
  void sendQueued();
  return result;
}

export const cancelTask = () => {
  const s = currentTest();
  if (s) save({ ...s, current: undefined });
};

export const endTest = () => save(null);

let sending = false;
// schickt offene ergebnisse an den server, bei fehlern bleiben sie in der warteschlange
export async function sendQueued(): Promise<boolean> {
  const queue = queuedResults();
  if (queue.length === 0) return true;
  if (sending || !navigator.onLine) return false;
  sending = true;
  try {
    const r = await fetch(withBase('/api/test-results'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ results: queue }),
    });
    if (!r.ok) return false;
    const sent = new Set(queue.map((x) => `${x.code}|${x.taskId}|${x.start}`));
    write(QUEUE, queuedResults().filter((x) => !sent.has(`${x.code}|${x.taskId}|${x.start}`)));
    changed();
    return true;
  } catch {
    return false;
  } finally {
    sending = false;
  }
}

// alle ergebnisse dieses geräts als datei, zum teilen über whatsapp oder e-mail
export async function exportResults(code: string | undefined): Promise<void> {
  const rows = allResults().filter((r) => !code || r.code === code);
  const name = `bengkelmeister-test-${code ?? 'alle'}-${new Date().toISOString().slice(0, 10)}.json`;
  const blob = new Blob([JSON.stringify({ v: 1, exportedAt: new Date().toISOString(), results: rows }, null, 2)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      return;
    }
  } catch {
    // teilen abgebrochen oder nicht möglich, dann herunterladen
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

export const useTestSession = (): TestSession | null => useSyncExternalStore(subscribe, currentTest, currentTest);
export const useQueuedCount = (): number => useSyncExternalStore(subscribe, () => read<unknown[]>(QUEUE, []).length, () => 0);

// aufgaben aus public/test-tasks.json, ohne code änderbar
let config: Promise<TestConfig> | null = null;
export function useTestConfig(enabled: boolean): TestConfig | null {
  const [value, setValue] = useState<TestConfig | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    config ??= fetch(withBase('/test-tasks.json'), { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then(parseTestConfig)
      .catch(() => ({}));
    void config.then((c) => alive && setValue(c));
    return () => {
      alive = false;
    };
  }, [enabled]);
  return value;
}

// offene ergebnisse erneut senden, sobald das netz wieder da ist
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void sendQueued());
}
