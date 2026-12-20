import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { toCsv, validateResult } from '../src/lib/testResult.ts';
import type { TaskResult } from '../src/lib/testResult.ts';

// testergebnisse als json-zeilen in DATA_DIR (auf railway ein volume), gemeinsam für dev- und produktionsserver

export const RESULTS_FILE = 'test-results.jsonl';
export const MAX_BODY = 256 * 1024;
const MAX_PER_REQUEST = 100;

export const dataDir = (value: string | undefined = process.env.DATA_DIR): string => resolve(value?.trim() || 'data');

// nimmt { results: [...] } oder eine liste. ungültige einträge fallen weg, die anzahl der angenommenen zählt
export function acceptResults(body: unknown): TaskResult[] {
  const list = Array.isArray(body) ? body : typeof body === 'object' && body !== null ? (body as { results?: unknown }).results : null;
  if (!Array.isArray(list)) return [];
  return list.slice(0, MAX_PER_REQUEST).flatMap((r) => {
    const ok = validateResult(r);
    return ok ? [ok] : [];
  });
}

export async function appendResults(dir: string, rows: TaskResult[]): Promise<void> {
  if (rows.length === 0) return;
  await mkdir(dir, { recursive: true });
  const at = new Date().toISOString();
  await appendFile(join(dir, RESULTS_FILE), rows.map((r) => JSON.stringify({ ...r, receivedAt: at })).join('\n') + '\n', 'utf8');
}

// doppelt gesendete ergebnisse (gleicher code, aufgabe und start) zählen einmal
export async function readResults(dir: string): Promise<TaskResult[]> {
  let raw = '';
  try {
    raw = await readFile(join(dir, RESULTS_FILE), 'utf8');
  } catch {
    return [];
  }
  const seen = new Set<string>();
  return raw.split('\n').flatMap((line) => {
    if (!line.trim()) return [];
    try {
      const r = validateResult(JSON.parse(line));
      if (!r) return [];
      const key = `${r.code}|${r.taskId}|${r.start}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [r];
    } catch {
      return [];
    }
  });
}

export const resultsCsv = async (dir: string): Promise<string> => toCsv(await readResults(dir));
