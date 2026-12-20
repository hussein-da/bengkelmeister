import { describe, expect, it } from 'vitest';
import { withLockout } from '../data/lockout';
import { HOME_POSES, CAMERA_OVERVIEW } from '../data/parts';
import { parseInstructionJson, poseAt, serializeInstruction } from './instruction';
import { buildInstruction, isStepComplete } from './recorder';
import type { DraftStep } from './recorder';

const step = (over: Partial<DraftStep> = {}): DraftStep => ({
  id: 's1',
  titleDe: 'Schutzhaube öffnen',
  textDe: 'Haube anheben.',
  safetyDe: '',
  critical: false,
  part: 'guard',
  camera: CAMERA_OVERVIEW,
  durationMs: 1000,
  transforms: [
    { t: 0, part: 'guard', position: HOME_POSES.guard.position, rotation: [0, 0, 0, 1] },
    { t: 500, part: 'guard', position: [0.33, 1.9, -0.05], rotation: [0, 0, 0, 1] },
    { t: 1000, part: 'guard', position: [0.33, 2.4, -0.05], rotation: [0, 0, 0, 1] },
  ],
  ...over,
});

const meta = {
  id: 'rec-test',
  machineId: 'vm-200',
  errorCode: 'E-204',
  category: 'B' as const,
  redLine: false,
  title: { en: 'E-204', id: 'E-204', de: 'E-204' },
  author: 'Experte (Demo)',
  createdAt: '2026-11-15T10:00:00.000Z',
};

describe('aufgenommene anleitung', () => {
  it('wird gültig gebaut, die glossar-übersetzung trägt keinen hinweis im text', () => {
    const ins = buildInstruction([step()], meta);
    expect(ins.source).toBe('recorded');
    expect(ins.translationSimulated).toBe(true);
    expect(ins.steps[0].title.en).not.toMatch(/simulated|\[/i);
    expect(ins.steps[0].title.id).not.toMatch(/disimulasikan|\[/i);
    expect(ins.steps[0].title.de).toBe('Schutzhaube öffnen');
  });

  it('übersteht speichern und laden als json und spielt die bewegung ab', () => {
    const ins = parseInstructionJson(serializeInstruction(buildInstruction([step()], meta)));
    const mid = poseAt(ins, 0, 250, HOME_POSES).guard.position;
    expect(mid[1]).toBeCloseTo((1.4 + 1.9) / 2);
    const end = poseAt(ins, 0, 5000, HOME_POSES).guard.position;
    expect(end[1]).toBeCloseTo(2.4);
  });

  it('übernimmt die endpose in den folgenden schritt', () => {
    const second = step({ id: 's2', transforms: [], durationMs: 0, part: 'photo_sensor' });
    const ins = buildInstruction([step(), second], meta);
    expect(poseAt(ins, 1, 0, HOME_POSES).guard.position[1]).toBeCloseTo(2.4);
  });

  it('übernimmt kategorie, stufe und rote linie', () => {
    expect(buildInstruction([step()], meta)).toMatchObject({ category: 'B', requiredLevel: 2, redLine: false });
    expect(buildInstruction([step()], { ...meta, category: 'C', redLine: true })).toMatchObject({
      category: 'C',
      requiredLevel: 3,
      redLine: true,
    });
    expect(buildInstruction([step()], { ...meta, redLine: true }).redLine).toBe(false);
  });

  it('bekommt den lockout immer als ersten schritt, aber nur einmal', () => {
    const ins = withLockout(buildInstruction([step({ critical: true })], meta));
    expect(ins.steps.map((s) => s.lockout)).toEqual([true, undefined]);
    expect(ins.steps[1].critical).toBe(true);
    expect(withLockout(ins)).toBe(ins);
    // kennzeichen überstehen speichern und laden, die bewegung bleibt gleich
    const again = parseInstructionJson(serializeInstruction(ins));
    expect(again).toEqual(ins);
    expect(poseAt(again, 1, 5000, HOME_POSES).guard.position[1]).toBeCloseTo(2.4);
  });

  it('erkennt unvollständige schritte', () => {
    expect(isStepComplete(step())).toBe(true);
    expect(isStepComplete(step({ textDe: '  ' }))).toBe(false);
    expect(isStepComplete(step({ titleDe: '' }))).toBe(false);
  });
});
