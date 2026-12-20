import { canonicalMachineId } from '../data/machines';
import { CONDITIONS } from '../db/store';
import type { Condition, FailedStepRecord, FeedbackRecord } from '../db/store';

// zahl der feldberichte und no-blame-meldungen einer gruppe
export interface FieldCount {
  key: string;
  reports: number;
  failed: number;
}

function count(entries: { key: string; kind: 'reports' | 'failed' }[]): FieldCount[] {
  const map = new Map<string, FieldCount>();
  for (const { key, kind } of entries) {
    const row = map.get(key) ?? { key, reports: 0, failed: 0 };
    map.set(key, { ...row, [kind]: row[kind] + 1 });
  }
  return [...map.values()].sort((a, b) => b.reports + b.failed - (a.reports + a.failed) || a.key.localeCompare(b.key));
}

export function byMachine(reports: FeedbackRecord[], failed: FailedStepRecord[]): FieldCount[] {
  return count([
    ...reports.map((r) => ({ key: canonicalMachineId(r.machineId), kind: 'reports' as const })),
    ...failed.map((f) => ({ key: canonicalMachineId(f.machineId), kind: 'failed' as const })),
  ]);
}

// die region kommt vom werk der maschine, nie von einer person
export function byRegion(reports: FeedbackRecord[], failed: FailedStepRecord[], regionOf: (machineId: string) => string): FieldCount[] {
  return count([
    ...reports.map((r) => ({ key: regionOf(canonicalMachineId(r.machineId)), kind: 'reports' as const })),
    ...failed.map((f) => ({ key: regionOf(canonicalMachineId(f.machineId)), kind: 'failed' as const })),
  ]);
}

// no-blame-meldungen kennen keine bedingungen, gezählt werden nur feldberichte
export function byCondition(reports: FeedbackRecord[]): { key: Condition; reports: number }[] {
  return CONDITIONS.map((key) => ({ key, reports: reports.filter((r) => r.conditions?.includes(key)).length }));
}

// lokale lösungen, die der hersteller noch prüfen muss, neueste zuerst
export const solutions = (reports: FeedbackRecord[]): FeedbackRecord[] =>
  reports.filter((r) => r.solution.trim() || r.audio).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
