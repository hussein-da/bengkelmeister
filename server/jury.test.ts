import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { juryResultsCsv, readJury, saveJury } from './jury.ts';

const dir = mkdtempSync(join(tmpdir(), 'bm-jury-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = (id: string) => ({
  v: 1,
  run: id,
  guideId: 'bs-1-belt',
  start: '2026-12-17T09:00:00.000Z',
  end: '2026-12-17T09:04:00.000Z',
  durationS: 240,
  right: 9,
  total: 9,
  attempts: 9,
  wrongParts: 0,
  hazards: 0,
  lockoutOk: true,
  passed: true,
  device: 'quest',
  app: '12.1',
});

describe('ablage der jury-läufe', () => {
  it('vergibt die kennungen in der reihenfolge des eingangs, auch bei gleichzeitigen läufen', async () => {
    const codes = await Promise.all([saveJury(dir, run('aaaaaaaa1')), saveJury(dir, run('bbbbbbbb2')), saveJury(dir, run('cccccccc3'))]);
    expect(codes).toEqual(['J01', 'J02', 'J03']);
  });

  it('zählt einen erneut gesendeten lauf nur einmal', async () => {
    expect(await saveJury(dir, run('bbbbbbbb2'))).toBe('J02');
    expect(await readJury(dir)).toHaveLength(3);
  });

  it('nimmt ungültiges nicht an', async () => {
    expect(await saveJury(dir, { run: 'x' })).toBeNull();
    expect(await readJury(dir)).toHaveLength(3);
  });

  it('liefert die tabelle', async () => {
    const csv = await juryResultsCsv(dir);
    expect(csv.trim().split('\n')).toHaveLength(4);
  });
});
