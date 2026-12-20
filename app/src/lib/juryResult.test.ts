import { describe, expect, it } from 'vitest';
import { juryCode, juryCsv, validateJuryRow, validateJuryRun } from './juryResult';

const juryRun = (over: Record<string, unknown> = {}) => ({
  v: 1,
  run: 'abc123def456',
  guideId: 'bs-1-belt',
  start: '2026-12-17T09:00:00.000Z',
  end: '2026-12-17T09:04:00.000Z',
  durationS: 240,
  right: 8,
  total: 9,
  attempts: 11,
  wrongParts: 1,
  hazards: 0,
  lockoutOk: true,
  passed: true,
  device: 'quest',
  app: '12.1',
  ...over,
});

describe('läufe der jury (/uji)', () => {
  it('nimmt einen gültigen lauf an, ohne namen und freitext', () => {
    const r = validateJuryRun({ ...juryRun(), name: 'Budi', note: 'frei' });
    expect(r).not.toBeNull();
    expect(r).not.toHaveProperty('name');
    expect(r).not.toHaveProperty('note');
  });

  it('verwirft unstimmige oder fremde werte', () => {
    expect(validateJuryRun(juryRun({ run: 'Budi Santoso' }))).toBeNull();
    expect(validateJuryRun(juryRun({ right: 10 }))).toBeNull();
    expect(validateJuryRun(juryRun({ end: '2026-12-17T08:00:00.000Z' }))).toBeNull();
    expect(validateJuryRun(juryRun({ device: 'iphone' }))).toBeNull();
    expect(validateJuryRun(juryRun({ passed: 'ja' }))).toBeNull();
    expect(validateJuryRun(null)).toBeNull();
  });

  it('vergibt kennungen J01, J02 … und prüft sie', () => {
    expect([1, 2, 10, 123].map(juryCode)).toEqual(['J01', 'J02', 'J10', 'J123']);
    expect(validateJuryRow({ code: 'J03', ...juryRun() })?.code).toBe('J03');
    expect(validateJuryRow({ code: 'T1-03', ...juryRun() })).toBeNull();
  });

  it('schreibt eine tabelle ohne formeln', () => {
    const csv = juryCsv([{ code: 'J01', ...validateJuryRun(juryRun())! }]);
    const [head, line] = csv.trim().split('\n');
    expect(head.split(',')[0]).toBe('code');
    expect(line.startsWith('J01,2026-12-17T09:00:00.000Z')).toBe(true);
    expect(csv).not.toMatch(/[=@]/);
  });
});
