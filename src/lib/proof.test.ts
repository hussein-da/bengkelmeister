import { describe, expect, it } from 'vitest';
import { BUILTIN_INSTRUCTIONS } from '../data/instructions';
import {
  DEMO_PIN,
  checkSignOff,
  finishStatus,
  isAuthorisedMaintenance,
  isInServiceLog,
  isStepProven,
  maxReachableStep,
  missingSteps,
  proofOptions,
  requirementFor,
  canFinish,
  unconfirmedSteps,
} from './proof';
import type { StepProof } from './proof';

const byId = (id: string) => BUILTIN_INSTRUCTIONS.find((i) => i.id === id)!;
const knife = byId('vm-200-knife');
const heating = byId('vm-200-heating');

const at = '2026-11-29T01:00:00.000Z';
const photo = (stepId: string, over: Partial<StepProof> = {}): StepProof => ({ stepId, kind: 'photo', createdAt: at, phoneBan: false, ...over });
const plantPhoto = (stepId: string): StepProof => photo(stepId, { phoneBan: true, deviceNumber: 'WG-07' });
const signoff = (stepId: string, over: Partial<StepProof> = {}): StepProof => ({
  stepId,
  kind: 'signoff',
  createdAt: at,
  phoneBan: true,
  signedBy: 'Budi (Demo)',
  ...over,
});

describe('lockout', () => {
  it('ist in jeder anleitung der erste schritt', () => {
    for (const ins of BUILTIN_INSTRUCTIONS) {
      expect(requirementFor(ins, 0), ins.id).toBe('lockout');
      expect(ins.steps[0].lockout, ins.id).toBe(true);
      expect(ins.steps.filter((s) => s.lockout), ins.id).toHaveLength(1);
    }
  });

  it('blockiert ohne foto jeden weiteren schritt', () => {
    for (const ins of BUILTIN_INSTRUCTIONS) {
      expect(isStepProven(ins, 0, []), ins.id).toBe(false);
      expect(maxReachableStep(ins, []), ins.id).toBe(0);
    }
    // nachweise späterer schritte heben die sperre nicht auf
    expect(maxReachableStep(knife, [photo('s5'), photo('s6')])).toBe(0);
  });

  it('gibt mit foto den weg frei', () => {
    expect(isStepProven(knife, 0, [photo('s1')])).toBe(true);
    expect(maxReachableStep(knife, [photo('s1')])).toBeGreaterThan(0);
  });

  it('lässt sich nicht durch eine abzeichnung ersetzen, auch nicht bei handyverbot', () => {
    expect(isStepProven(knife, 0, [signoff('s1')])).toBe(false);
    expect(proofOptions('lockout', true)).toEqual({ photo: true, plantDevice: true, signoff: false });
    expect(proofOptions('lockout', false)).toEqual({ photo: true, plantDevice: false, signoff: false });
  });

  it('verlangt bei handyverbot das werksgerät mit nummer', () => {
    expect(isStepProven(knife, 0, [photo('s1', { phoneBan: true })])).toBe(false);
    expect(isStepProven(knife, 0, [photo('s1', { phoneBan: true, deviceNumber: '  ' })])).toBe(false);
    expect(isStepProven(knife, 0, [plantPhoto('s1')])).toBe(true);
  });

  it('gilt für den ersten schritt auch ohne kennzeichen', () => {
    const plain = { steps: knife.steps.map((s) => ({ ...s, lockout: undefined, critical: undefined })) };
    expect(requirementFor(plain, 0)).toBe('lockout');
    expect(requirementFor(plain, 1)).toBe('none');
  });
});

describe('kritische schritte', () => {
  const s5 = knife.steps.findIndex((s) => s.id === 's5');

  it('sind in jeder vollständigen anleitung markiert', () => {
    for (const ins of BUILTIN_INSTRUCTIONS.filter((i) => !i.placeholder)) {
      expect(ins.steps.some((s) => s.critical), ins.id).toBe(true);
    }
    expect(requirementFor(knife, s5)).toBe('critical');
  });

  it('brauchen ohne handyverbot ein foto, die abzeichnung zählt nicht', () => {
    expect(isStepProven(knife, s5, [])).toBe(false);
    expect(isStepProven(knife, s5, [photo('s5')])).toBe(true);
    expect(isStepProven(knife, s5, [signoff('s5', { phoneBan: false })])).toBe(false);
    expect(proofOptions('critical', false)).toEqual({ photo: true, plantDevice: false, signoff: false });
  });

  it('nehmen bei handyverbot die abzeichnung oder ein foto vom werksgerät', () => {
    expect(isStepProven(knife, s5, [signoff('s5')])).toBe(true);
    expect(isStepProven(knife, s5, [plantPhoto('s5')])).toBe(true);
    expect(isStepProven(knife, s5, [photo('s5', { phoneBan: true })])).toBe(false);
    expect(isStepProven(knife, s5, [signoff('s5', { signedBy: ' ' })])).toBe(false);
    expect(proofOptions('critical', true)).toEqual({ photo: true, plantDevice: true, signoff: true });
  });

  it('zählen nur mit dem nachweis des eigenen schritts', () => {
    expect(isStepProven(knife, s5, [photo('s1'), photo('s6')])).toBe(false);
    expect(missingSteps(knife, [photo('s1')]).map((i) => knife.steps[i].id)).toEqual(['s5', 's6']);
    expect(maxReachableStep(knife, [photo('s1')])).toBe(s5);
    expect(missingSteps(knife, [photo('s1'), photo('s5'), photo('s6')])).toEqual([]);
  });

  it('andere schritte brauchen keinen nachweis, bei handyverbot entfällt das freiwillige foto', () => {
    expect(isStepProven(knife, 1, [])).toBe(true);
    expect(proofOptions('none', false).photo).toBe(true);
    expect(proofOptions('none', true)).toEqual({ photo: false, plantDevice: true, signoff: false });
  });
});

describe('abschluss', () => {
  it('rote linie endet mit „wartet auf meisterabnahme“ und steht nicht im servicebuch', () => {
    const status = finishStatus(heating);
    expect(status).toBe('awaitingAcceptance');
    expect(isInServiceLog(status)).toBe(false);
    expect(isAuthorisedMaintenance(status)).toBe(false);
  });

  it('erst die abnahme macht daraus autorisierte wartung', () => {
    expect(isInServiceLog('accepted')).toBe(true);
    expect(isAuthorisedMaintenance('accepted')).toBe(true);
  });

  it('andere aufgaben sind abgeschlossen und stehen im servicebuch', () => {
    for (const ins of BUILTIN_INSTRUCTIONS.filter((i) => !i.redLine)) expect(finishStatus(ins)).toBe('done');
    expect(isInServiceLog('done')).toBe(true);
    expect(isAuthorisedMaintenance('done')).toBe(false);
  });
});

describe('abzeichnung', () => {
  it('verlangt namen und die demo-pin', () => {
    expect(checkSignOff('Budi', DEMO_PIN)).toBeNull();
    expect(checkSignOff('  ', DEMO_PIN)).toBe('name');
    for (const pin of ['', '123', '0000', '12345']) expect(checkSignOff('Budi', pin)).toBe('pin');
    expect(DEMO_PIN).toMatch(/^[0-9]{4}$/);
  });
});

// befund b3 (docs/logik.md): wer /complete/<id> direkt aufruft, darf keine schritte überspringen
describe('abschluss nur mit allen schritten', () => {
  const ins = BUILTIN_INSTRUCTIONS.find((x) => requirementFor(x, x.steps.length - 1) === 'none')!;
  const all: StepProof[] = ins.steps
    .map((st, i) => ({ st, i }))
    .filter(({ i }) => requirementFor(ins, i) !== 'none')
    .map(({ st }) => ({ stepId: st.id, kind: 'photo' as const, createdAt: '2026-12-09T08:00:00Z', phoneBan: false }));

  it('verweigert den abschluss, solange ein schritt ohne nachweis nicht bestätigt ist', () => {
    expect(canFinish(ins, all, 0)).toBe(false);
    expect(canFinish(ins, all, ins.steps.length - 1)).toBe(false);
    expect(unconfirmedSteps(ins, ins.steps.length - 1)).toEqual([ins.steps.length - 1]);
  });

  it('erlaubt ihn, wenn alles nachgewiesen und bestätigt ist', () => {
    expect(canFinish(ins, all, ins.steps.length)).toBe(true);
  });

  it('verweigert ihn ohne lockout-foto, auch wenn alles bestätigt ist', () => {
    expect(canFinish(ins, all.slice(1), ins.steps.length)).toBe(false);
  });
});
