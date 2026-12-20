import { describe, expect, it } from 'vitest';
import { BUILTIN_INSTRUCTIONS } from '../data/instructions';
import { canOpen, LOCK_EXIT, openForStaff } from './access';
import { areaFor } from './nav';
import type { TaskRules } from './access';
import type { Category, Level } from './types';

const task = (category: Category, requiredLevel: Level, redLine = false): TaskRules => ({ category, requiredLevel, redLine });
const A = task('A', 1);
const B = task('B', 2);
const C = task('C', 3);
const K3 = 'K3-DEMO-0001';

describe('zugriff nach kategorie und stufe', () => {
  it('öffnet a ab stufe 1', () => {
    for (const level of [1, 2, 3] as const) {
      expect(canOpen({ level }, A)).toMatchObject({ allowed: true, reason: null });
    }
  });

  it('öffnet b erst ab stufe 2 und nennt die nötige stufe', () => {
    expect(canOpen({ level: 1 }, B)).toEqual({
      allowed: false,
      reason: 'level',
      neededLevel: 2,
      requiresMasterAcceptance: false,
    });
    expect(canOpen({ level: 2 }, B).allowed).toBe(true);
    expect(canOpen({ level: 3 }, B).allowed).toBe(true);
  });

  it('öffnet c nur mit stufe 3 und k3-lizenznummer', () => {
    expect(canOpen({ level: 3, k3LicenceNumber: K3 }, C)).toMatchObject({ allowed: true, reason: null });
    expect(canOpen({ level: 3 }, C)).toMatchObject({ allowed: false, reason: 'k3Licence', neededLevel: 3 });
  });

  it('ersetzt die stufe nicht durch eine k3-lizenz', () => {
    for (const level of [1, 2] as const) {
      expect(canOpen({ level, k3LicenceNumber: K3 }, C)).toMatchObject({ allowed: false, reason: 'level', neededLevel: 3 });
    }
  });

  it('wertet eine leere k3-lizenznummer als fehlend', () => {
    for (const k3LicenceNumber of ['', '   ']) {
      expect(canOpen({ level: 3, k3LicenceNumber }, C)).toMatchObject({ allowed: false, reason: 'k3Licence' });
    }
  });

  it('verlangt für a und b keine k3-lizenz', () => {
    expect(canOpen({ level: 3 }, A).allowed).toBe(true);
    expect(canOpen({ level: 3 }, B).allowed).toBe(true);
  });

  it('nimmt die höhere vorgabe aus kategorie und stufe', () => {
    expect(canOpen({ level: 2 }, task('A', 3))).toMatchObject({ allowed: false, neededLevel: 3 });
    expect(canOpen({ level: 1 }, task('B', 1))).toMatchObject({ allowed: false, neededLevel: 2 });
  });
});

describe('rote linie', () => {
  it('verlangt immer eine meisterabnahme, auch wenn die aufgabe offen ist', () => {
    const red = task('C', 3, true);
    expect(canOpen({ level: 3, k3LicenceNumber: K3 }, red)).toMatchObject({ allowed: true, requiresMasterAcceptance: true });
    expect(canOpen({ level: 1 }, red)).toMatchObject({ allowed: false, requiresMasterAcceptance: true });
    expect(openForStaff(red)).toMatchObject({ allowed: true, requiresMasterAcceptance: true });
  });

  it('verlangt sie ohne rote linie für alle c, außer der hersteller verzichtet', () => {
    const profile = { level: 3 as const, k3LicenceNumber: K3 };
    expect(canOpen(profile, C).requiresMasterAcceptance).toBe(true);
    expect(canOpen(profile, { ...C, remoteAcceptance: false }).requiresMasterAcceptance).toBe(false);
    expect(canOpen(profile, { ...task('C', 3, true), remoteAcceptance: false }).requiresMasterAcceptance).toBe(true);
    expect(canOpen(profile, B).requiresMasterAcceptance).toBe(false);
    expect(canOpen(profile, { ...B, remoteAcceptance: true }).requiresMasterAcceptance).toBe(true);
  });
});

describe('eingebaute anleitungen', () => {
  const byId = (id: string) => BUILTIN_INSTRUCTIONS.find((i) => i.id === id)!;

  it('haben die festgelegten kategorien', () => {
    expect(byId('vm-200-e204')).toMatchObject({ category: 'B', requiredLevel: 2, redLine: false });
    expect(byId('vm-200-cleaning')).toMatchObject({ category: 'A', requiredLevel: 1, redLine: false });
    expect(byId('vm-200-knife')).toMatchObject({ category: 'B', requiredLevel: 2, redLine: false });
    expect(byId('vm-200-heating')).toMatchObject({ category: 'C', requiredLevel: 3, redLine: true });
  });

  it('stufe 1 darf keine aufgabe der stufe 2 und keine rote linie öffnen (task 9)', () => {
    expect(canOpen({ level: 1 }, byId('vm-200-knife')).allowed).toBe(false);
    expect(canOpen({ level: 1 }, byId('vm-200-heating')).allowed).toBe(false);
    expect(canOpen({ level: 1 }, byId('vm-200-cleaning')).allowed).toBe(true);
  });

  it('heizelement bleibt auch für stufe 2 gesperrt', () => {
    expect(canOpen({ level: 2, k3LicenceNumber: K3 }, byId('vm-200-heating')).allowed).toBe(false);
  });

  it('beginnen alle mit dem lockout am schaltschrank (nfr09)', () => {
    for (const ins of BUILTIN_INSTRUCTIONS) {
      expect(ins.steps[0].part, ins.id).toBe('cabinet');
      expect(ins.steps[0].safety, ins.id).toBeDefined();
    }
  });
});

// jede sperre braucht einen ausweg, den der techniker in seiner eigenen navigation erreicht
describe('ausweg aus jeder sperre', () => {
  const reasons = new Set<string>();
  for (const category of ['A', 'B', 'C'] as const)
    for (const required of [1, 2, 3] as const)
      for (const level of [1, 2, 3] as const)
        for (const k3 of [undefined, '', '  ', K3]) {
          const r = canOpen({ level, k3LicenceNumber: k3 }, task(category, required)).reason;
          if (r) reasons.add(r);
        }

  it('kennt für jeden auftretenden grund einen ausweg', () => {
    expect([...reasons].sort()).toEqual(['k3Licence', 'level']);
    for (const r of reasons) expect(LOCK_EXIT[r as keyof typeof LOCK_EXIT], r).toBeTruthy();
  });

  it('führt nur auf seiten, die der techniker öffnen darf', () => {
    for (const to of Object.values(LOCK_EXIT)) expect(areaFor('technician', to.split('?')[0]), to).toBeDefined();
  });

  it('nennt bei fehlender stufe nie die k3-lizenz als grund', () => {
    expect(canOpen({ level: 2 }, C).reason).toBe('level');
    expect(canOpen({ level: 3 }, C).reason).toBe('k3Licence');
    expect(canOpen({ level: 3, k3LicenceNumber: ' ' }, C).reason).toBe('k3Licence');
  });
});
