import { describe, expect, it } from 'vitest';
import { BUILTIN_INSTRUCTIONS } from '../data/instructions';
import { TRAINING_SETUP, setupFor } from '../data/training';
import {
  MAX_MISSES,
  TOLERANCE,
  angleBetween,
  axisAngle,
  canShow,
  clampTurn,
  evaluate,
  inverse,
  isInTarget,
  isMoved,
  multiply,
  newTraining,
  swingAngle,
  trainingReducer,
  trainingSteps,
  turned,
  twistAngle,
} from './training';
import type { TrainingEvent, TrainingState } from './training';
import type { Pose, Vec3 } from './types';

const at = (position: Vec3, degrees = 0): Pose => ({ position, rotation: axisAngle('y', degrees) });
import { LIBRARY } from '../data/library';

const guide = (id: string) => LIBRARY.find((i) => i.id === id)!;
const plan = (id: string) => trainingSteps(guide(id), setupFor(guide(id)));

describe('toleranz', () => {
  const target = at([1, 1, 1]);

  it('nimmt lagen bis zum rand der zielzone an', () => {
    expect(isInTarget(at([1, 1, 1]), target)).toBe(true);
    expect(isInTarget(at([1 + TOLERANCE.distance - 0.001, 1, 1]), target)).toBe(true);
    expect(isInTarget(at([1 + TOLERANCE.distance + 0.001, 1, 1]), target)).toBe(false);
  });

  it('misst den abstand im raum, nicht je achse', () => {
    expect(isInTarget(at([1.07, 1.07, 1.07]), target)).toBe(false);
    expect(isInTarget(at([1.05, 1.05, 1.05]), target)).toBe(true);
  });

  it('prüft auch den winkel, in beide richtungen', () => {
    for (const sign of [1, -1]) {
      expect(isInTarget(at([1, 1, 1], sign * (TOLERANCE.angle - 0.5)), target)).toBe(true);
      expect(isInTarget(at([1, 1, 1], sign * (TOLERANCE.angle + 0.5)), target)).toBe(false);
    }
    // abstand gut, winkel nicht
    expect(isInTarget(at([1, 1, 1], 90), target)).toBe(false);
  });

  it('erkennt gleiche lagen mit umgekehrtem vorzeichen', () => {
    const q = axisAngle('x', 50);
    expect(angleBetween(q, q.map((v) => -v) as typeof q)).toBeCloseTo(0);
    expect(angleBetween(axisAngle('z', 10), axisAngle('z', -80))).toBeCloseTo(90);
  });

  it('wertet antippen nicht als versuch', () => {
    expect(isMoved(target, at([1.01, 1, 1], 2))).toBe(false);
    expect(isMoved(target, at([1.05, 1, 1]))).toBe(true);
    expect(isMoved(target, at([1, 1, 1], 10))).toBe(true);
  });
});

describe('drehen', () => {
  it('liest den winkel um eine achse', () => {
    for (const axis of ['x', 'y', 'z'] as const) expect(twistAngle(axisAngle(axis, -75), axis)).toBeCloseTo(-75);
    expect(twistAngle(multiply(axisAngle('z', 30), inverse(axisAngle('z', -20))), 'z')).toBeCloseTo(50);
  });

  it('liest den winkel eines punkts um den drehpunkt', () => {
    expect(swingAngle([0, 0, 0], [0, 1, 0], [0, 0, 1], 'x')).toBeCloseTo(90);
    expect(swingAngle([0, 0, 0], [1, 0, 0], [0, 1, 0], 'z')).toBeCloseTo(90);
    expect(swingAngle([0, 0, 0], [0, 0, 1], [1, 0, 0], 'y')).toBeCloseTo(90);
    // über den sprung bei 180 grad hinweg
    expect(swingAngle([0, 0, 0], [-1, 0.1, 0], [-1, -0.1, 0], 'z')).toBeCloseTo(11.42, 1);
  });

  it('bleibt mit etwas spiel zwischen anfang und ziel', () => {
    expect([clampTurn(-200, -90), clampTurn(40, -90), clampTurn(-45, -90)]).toEqual([-105, 15, -45]);
    expect([clampTurn(200, 75), clampTurn(-40, 75)]).toEqual([90, -15]);
  });
});

describe('übung aus der anleitung', () => {
  it('beginnt immer mit dem lockout: schalter drehen, dann schloss', () => {
    for (const ins of BUILTIN_INSTRUCTIONS) {
      const [first] = trainingSteps(ins, TRAINING_SETUP);
      expect(first.tasks.map((x) => [x.kind, x.body]), ins.id).toEqual([
        ['turn', 'main_switch'],
        ['move', 'padlock'],
      ]);
    }
  });

  it('hat für jeden schritt eine aufgabe, deren anfang nicht schon im ziel liegt', () => {
    for (const ins of BUILTIN_INSTRUCTIONS) {
      const steps = trainingSteps(ins, TRAINING_SETUP);
      expect(steps).toHaveLength(ins.steps.length);
      for (const x of steps.flatMap((s) => s.tasks)) {
        if (x.kind !== 'select') expect(isInTarget(x.start, x.target), `${ins.id} ${x.body}`).toBe(false);
        if (x.kind === 'turn') expect(isInTarget(turned(x.start, x.axis, x.degrees), x.target)).toBe(true);
      }
    }
  });

  it('leitet die aufgaben aus den bewegungen der anleitung ab', () => {
    expect(plan('vm-200-heating').slice(1).map((s) => [s.tasks[0].kind, s.tasks[0].body])).toEqual([
      ['turn', 'guard'],
      ['move', 'tool'],
      ['move', 'heating_element'],
      ['move', 'heating_element'],
      ['turn', 'guard'],
    ]);
    expect(plan('vm-200-heating')[2].tool).toBe('meter');
    expect(plan('vm-200-heating')[1].tasks[0]).toMatchObject({ axis: 'x' });
    expect(plan('vm-200-knife').slice(1).map((s) => s.tasks[0].body)).toEqual(['knife_cover', 'tool', 'knife', 'knife', 'knife_cover']);
  });

  it('kennt nur werkzeuge für schritte, die es gibt', () => {
    for (const key of Object.keys(TRAINING_SETUP.tools)) {
      const [id, step] = key.split('/');
      const i = guide(id).steps.findIndex((s) => s.id === step);
      expect(i, key).toBeGreaterThan(0);
      expect(plan(id)[i].tool, key).toBe(TRAINING_SETUP.tools[key]);
    }
  });
});

describe('ablauf und bewertung', () => {
  const steps = plan('vm-200-heating');
  const run = (events: TrainingEvent[], from: TrainingState = newTraining(steps)) => events.reduce((s, e) => trainingReducer(steps, s, e), from);
  const ok: TrainingEvent = { type: 'release', ok: true };
  const miss: TrainingEvent = { type: 'release', ok: false };
  const retry: TrainingEvent = { type: 'retry' };
  const next: TrainingEvent = { type: 'advance' };
  // ein schritt ohne umweg, der lockout hat zwei aufgaben
  const clean = (i: number): TrainingEvent[] => [...steps[i].tasks.map(() => ok), next];
  const shown: TrainingEvent[] = [...Array.from({ length: MAX_MISSES + 1 }, () => [miss, retry]).flat(), { type: 'show' }, next];
  const finish = (special: Record<number, TrainingEvent[]> = {}) => run(steps.flatMap((_, i) => special[i] ?? clean(i)));

  it('der lockout ist erst mit schalter und schloss fertig', () => {
    const s = run([ok]);
    expect(s).toMatchObject({ step: 0, task: 1, status: 'active' });
    expect(s.results[0].solved).toBe(false);
    expect(run([ok, ok])).toMatchObject({ step: 0, status: 'done' });
    expect(run([ok, ok, next])).toMatchObject({ step: 1, task: 0, status: 'active' });
  });

  it('zählt versuche und fehlversuche, nach dem hinweis geht es weiter', () => {
    const s = run([miss]);
    expect(s.status).toBe('retry');
    // ohne „nochmal versuchen“ zählt nichts
    expect(run([ok, miss, { type: 'wrong' }, next], s)).toEqual(s);
    const done = run([retry, ok, ok], s);
    expect(done.results[0]).toEqual({ attempts: 3, misses: 1, wrongParts: 0, solved: true, shown: false });
  });

  it('ein anderes bauteil wird nur gezählt', () => {
    const s = run([{ type: 'wrong' }, { type: 'wrong' }]);
    expect(s).toMatchObject({ status: 'active', wrongPart: true });
    expect(s.results[0]).toMatchObject({ attempts: 0, misses: 0, wrongParts: 2 });
    const all = finish({ 0: [{ type: 'wrong' }, ...clean(0)] });
    expect(evaluate(all, 10)).toMatchObject({ right: 6, wrongParts: 1, passed: true });
  });

  it('zeigt den schritt erst nach mehreren fehlversuchen', () => {
    expect(canShow(run([miss]))).toBe(false);
    expect(run([miss, retry, { type: 'show' }]).status).toBe('active');
    const s = run([miss, retry, miss, retry, miss]);
    expect(canShow(s)).toBe(true);
    expect(run([{ type: 'show' }], s)).toMatchObject({ status: 'done' });
  });

  it('bestanden ohne fehler, mit versuchen und zeit', () => {
    const s = finish();
    expect(s.status).toBe('finished');
    expect(evaluate(s, 93.6)).toEqual({ right: 6, total: 6, attempts: 7, wrongParts: 0, seconds: 94, passed: true });
  });

  it('wenige fehlversuche gelten noch als richtig', () => {
    const tries: TrainingEvent[] = Array.from({ length: MAX_MISSES }, () => [miss, retry]).flat();
    expect(evaluate(finish({ 3: [...tries, ok, next] }), 1)).toMatchObject({ right: 6, passed: true, attempts: 7 + MAX_MISSES });
    expect(evaluate(finish({ 3: [...tries, miss, retry, ok, next] }), 1)).toMatchObject({ right: 5, passed: true });
  });

  it('ein gezeigter schritt reicht noch, zwei nicht', () => {
    expect(evaluate(finish({ 3: shown }), 1)).toMatchObject({ right: 5, total: 6, passed: true });
    expect(evaluate(finish({ 3: shown, 4: shown }), 1)).toMatchObject({ right: 4, passed: false });
  });

  it('ohne richtigen lockout nicht bestanden', () => {
    expect(evaluate(finish({ 0: shown }), 1)).toMatchObject({ right: 5, passed: false });
  });

  it('vor dem ende nicht bestanden', () => {
    expect(evaluate(run(steps.slice(0, 5).flatMap((_, i) => clean(i))), 1).passed).toBe(false);
    expect(evaluate(run([...steps.flatMap((_, i) => clean(i)).slice(0, -1)]), 1).passed).toBe(false);
  });

  it('die zeit entscheidet nicht', () => {
    expect(evaluate(finish(), 36000).passed).toBe(true);
  });
});
