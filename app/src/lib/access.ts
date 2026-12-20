import type { Instruction } from './instruction';
import type { Category, Level, Profile } from './types';

// kleinste stufe je kategorie nach task 3a der case study
export const MIN_LEVEL: Record<Category, Level> = { A: 1, B: 2, C: 3 };

export type LockReason = 'level' | 'k3Licence';

// ausweg aus jeder sperre: die stufe steigt im lernpfad, die k3-nummer steht im pass. hilfe gibt es zusätzlich immer
export const LOCK_EXIT: Record<LockReason, string> = { level: '/learn', k3Licence: '/passport?k3=1' };

export interface Access {
  allowed: boolean;
  // null, wenn die aufgabe offen ist
  reason: LockReason | null;
  // stufe, die für die aufgabe nötig ist, für die anzeige „stufe 2 nötig“
  neededLevel: Level;
  // fernabnahme durch einen meister nötig, die abnahme selbst gibt es noch nicht
  requiresMasterAcceptance: boolean;
}

export type TaskRules = Pick<Instruction, 'category' | 'requiredLevel' | 'redLine' | 'remoteAcceptance'>;

// rote linien immer, sonst wie vom hersteller festgelegt, ohne angabe alle aufgaben der kategorie c
export const needsRemoteAcceptance = (task: TaskRules): boolean => task.redLine || (task.remoteAcceptance ?? task.category === 'C');

// höhere der beiden vorgaben, eine anleitung kann die kategorie nicht unterlaufen
const neededLevelOf = (task: TaskRules): Level => Math.max(MIN_LEVEL[task.category], task.requiredLevel) as Level;

// darf ein techniker mit diesem profil die aufgabe öffnen, und wenn nicht, warum
export function canOpen(profile: Profile, task: TaskRules): Access {
  const neededLevel = neededLevelOf(task);
  let reason: LockReason | null = null;
  if (profile.level < neededLevel) reason = 'level';
  else if (task.category === 'C' && !profile.k3LicenceNumber?.trim()) reason = 'k3Licence';
  return { allowed: reason === null, reason, neededLevel, requiresMasterAcceptance: needsRemoteAcceptance(task) };
}

// zugang für rollen, die anleitungen verwalten statt ausführen (meister, hersteller)
export const openForStaff = (task: TaskRules): Access => ({
  allowed: true,
  reason: null,
  neededLevel: neededLevelOf(task),
  requiresMasterAcceptance: needsRemoteAcceptance(task),
});
