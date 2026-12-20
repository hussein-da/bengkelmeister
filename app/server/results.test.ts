import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { acceptResults, appendResults, readResults, resultsCsv } from './results.ts';

const dir = mkdtempSync(join(tmpdir(), 'bm-results-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const row = (taskId: string, start = '2026-12-10T08:00:00.000Z') => ({
  v: 1,
  code: 'T2-05',
  test: 'T2',
  taskId,
  start,
  end: '2026-12-10T08:02:00.000Z',
  durationS: 120,
  outcome: 'partly',
  helpCount: 2,
  failedSteps: 1,
  pages: ['/', '/help'],
  device: 'pc',
  lang: 'en',
  app: '5.5',
});

describe('ablage der testergebnisse', () => {
  it('nimmt gültige ergebnisse an und verwirft den rest', () => {
    expect(acceptResults({ results: [row('t2-e204'), { code: 'Rina' }] })).toHaveLength(1);
    expect(acceptResults([row('t2-help')])).toHaveLength(1);
    expect(acceptResults('quatsch')).toHaveLength(0);
  });

  it('speichert json-zeilen und zählt doppelt gesendete einmal', async () => {
    const rows = acceptResults([row('t2-e204'), row('t2-help')]);
    await appendResults(dir, rows);
    await appendResults(dir, rows.slice(0, 1));
    expect(await readResults(dir)).toHaveLength(2);
    const csv = await resultsCsv(dir);
    expect(csv.trim().split('\n')).toHaveLength(3);
    expect(csv).toContain('T2-05,T2,t2-help');
  });
});
