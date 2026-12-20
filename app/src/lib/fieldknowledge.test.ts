import { describe, expect, it } from 'vitest';
import { parseAssignments, partnerFor, DISTRIBUTOR } from '../data/partners';
import type { FailedStepRecord, FeedbackRecord } from '../db/store';
import { byCondition, byMachine, byRegion, solutions } from './fieldknowledge';

const report = (over: Partial<FeedbackRecord>): FeedbackRecord => ({
  createdAt: '2026-11-29T00:00:00.000Z',
  instructionId: 'x',
  errorCode: '',
  machineId: '200-2023-00417',
  cause: 'dust',
  conditions: [],
  solution: '',
  synced: true,
  ...over,
});
const failed = (machineId?: string): FailedStepRecord => ({ createdAt: '2026-11-29T00:00:00.000Z', machineId, instructionId: 'x', stepId: 's1', synced: true });

const reports = [
  report({ conditions: ['heat', 'dust'], solution: 'a', createdAt: '2026-11-01T00:00:00.000Z' }),
  report({ machineId: '200-2023-00452', conditions: ['dust'], solution: 'b', createdAt: '2026-11-02T00:00:00.000Z' }),
  report({ machineId: 'vm-200', solution: '  ' }),
];
const fails = [failed('200-2023-00452'), failed()];
const regionOf = (id: string) => (id === '200-2023-00452' ? 'KIIC Karawang' : 'Jababeka Cikarang');

describe('feldwissen', () => {
  it('zählt berichte und meldungen je maschine, alte einträge zählen zur ersten vm-200', () => {
    expect(byMachine(reports, fails)).toEqual([
      { key: '200-2023-00417', reports: 2, failed: 1 },
      { key: '200-2023-00452', reports: 1, failed: 1 },
    ]);
  });

  it('zählt je region', () => {
    expect(byRegion(reports, fails, regionOf)).toEqual([
      { key: 'Jababeka Cikarang', reports: 2, failed: 1 },
      { key: 'KIIC Karawang', reports: 1, failed: 1 },
    ]);
  });

  it('zählt je bedingung, mehrfachnennungen zählen mehrfach', () => {
    expect(byCondition(reports)).toEqual([
      { key: 'heat', reports: 1 },
      { key: 'humidity', reports: 0 },
      { key: 'dust', reports: 2 },
      { key: 'voltage', reports: 0 },
      { key: 'other', reports: 0 },
    ]);
  });

  it('zeigt nur berichte mit lokaler lösung oder audionachricht, neueste zuerst', () => {
    expect(solutions(reports).map((r) => r.solution)).toEqual(['b', 'a']);
  });
});

describe('zuordnung von werk und partner', () => {
  it('gilt ohne änderung wie vom distributor vorgegeben', () => {
    expect(parseAssignments(undefined)).toEqual(DISTRIBUTOR.assignments);
    expect(parseAssignments('{kaputt')).toEqual(DISTRIBUTOR.assignments);
  });

  it('übernimmt änderungen und verwirft unbekannte partner', () => {
    const a = parseAssignments('{"demo-plant":"cv-sinar-servis","plant-bekasi":"gibt-es-nicht"}');
    expect(partnerFor('demo-plant', a)?.id).toBe('cv-sinar-servis');
    expect(partnerFor('plant-bekasi', a)).toBeUndefined();
  });

  it('nimmt ohne zuordnung den partner des maschinenmodells', () => {
    expect(partnerFor('plant-bekasi', {}, 'cv-teknik-maju')?.id).toBe('cv-teknik-maju');
    expect(partnerFor('demo-plant', { 'demo-plant': 'cv-sinar-servis' }, 'cv-teknik-maju')?.id).toBe('cv-sinar-servis');
  });
});
