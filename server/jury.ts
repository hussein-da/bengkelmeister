import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { juryCode, juryCsv, validateJuryRow, validateJuryRun } from '../src/lib/juryResult.ts';
import type { JuryRow } from '../src/lib/juryResult.ts';

// läufe des vr-testmodus der jury (/uji) als json-zeilen in DATA_DIR, getrennt von den testergebnissen.
// der server vergibt die kennung J01, J02 … in der reihenfolge des eingangs

export const JURY_FILE = 'jury-results.jsonl';

export async function readJury(dir: string): Promise<JuryRow[]> {
  let raw = '';
  try {
    raw = await readFile(join(dir, JURY_FILE), 'utf8');
  } catch {
    return [];
  }
  return raw.split('\n').flatMap((line) => {
    if (!line.trim()) return [];
    try {
      const r = validateJuryRow(JSON.parse(line));
      return r ? [r] : [];
    } catch {
      return [];
    }
  });
}

// nacheinander, damit zwei gleichzeitige läufe nicht dieselbe kennung bekommen
let queue: Promise<unknown> = Promise.resolve();

// speichert einen lauf und gibt seine kennung zurück. ein schon gespeicherter lauf (gleiche run-kennung) behält seine
export function saveJury(dir: string, body: unknown): Promise<string | null> {
  const run = validateJuryRun(body);
  if (!run) return Promise.resolve(null);
  const next = queue.then(async () => {
    const rows = await readJury(dir);
    const known = rows.find((r) => r.run === run.run);
    if (known) return known.code;
    const code = juryCode(rows.length + 1);
    await mkdir(dir, { recursive: true });
    await appendFile(join(dir, JURY_FILE), `${JSON.stringify({ code, ...run, receivedAt: new Date().toISOString() })}\n`, 'utf8');
    return code;
  });
  queue = next.catch(() => undefined);
  return next;
}

export const juryResultsCsv = async (dir: string): Promise<string> => juryCsv(await readJury(dir));
