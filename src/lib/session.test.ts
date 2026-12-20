import { describe, expect, it } from 'vitest';
import { decideEntry, proofKey } from './session';
import type { RepairSession } from './session';

const open: RepairSession = {
  id: 'a',
  instructionId: 'vm-200-e204',
  machineId: 'vm-200',
  startedAt: '2026-11-29T01:00:00.000Z',
  state: 'open',
};

describe('reparatursitzung', () => {
  it('trennt die nachweise verschiedener sitzungen am selben schritt', () => {
    expect(proofKey('a', 's1')).not.toBe(proofKey('b', 's1'));
  });

  it('beginnt neu, wenn keine sitzung offen ist', () => {
    expect(decideEntry(undefined, null, 0)).toBe('start');
    expect(decideEntry(undefined, 'a', 0)).toBe('start');
  });

  it('setzt die laufende sitzung desselben fensters fort', () => {
    expect(decideEntry(open, 'a', 0)).toBe('resume');
    expect(decideEntry(open, 'a', 3)).toBe('resume');
  });

  it('übernimmt eine ältere offene sitzung mit nachweisen nie ungefragt', () => {
    expect(decideEntry(open, null, 1)).toBe('ask');
    expect(decideEntry(open, 'b', 1)).toBe('ask');
    expect(decideEntry(open, null, 0)).toBe('start');
  });
});
