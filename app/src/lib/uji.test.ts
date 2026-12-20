import { describe, expect, it } from 'vitest';
import { setupFor } from '../data/training';
import { LIBRARY } from '../data/library';
import { withLockout } from '../data/lockout';
import { UJI, resolveRoute } from './nav';
import { TOLERANCE, angleBetween, axisAngle, isInTarget, newTraining, trainingReducer, trainingSteps } from './training';
import type { Pose } from './types';
import {
  NEW_SESSION,
  NO_SHIFT,
  ROOM,
  UJI_GUIDE,
  allowedStep,
  insideRoom,
  UJI_MACHINE,
  UJI_TOLERANCE,
  carryRotation,
  easeOut,
  snapPose,
  snapTurn,
  toleranceFor,
  turnWorld,
  ujiSession,
  walkStep,
  walkWorld,
} from './uji';

const at = (x: number, y = 0, z = 0, deg = 0): Pose => ({ position: [x, y, z], rotation: axisAngle('y', deg) });

describe('jury-modus /uji: toleranz', () => {
  it('ist nachsichtiger als das normale training, das unverändert bleibt', () => {
    expect(TOLERANCE).toEqual({ distance: 0.1, angle: 20 });
    expect(UJI_TOLERANCE).toEqual({ distance: 0.25, angle: 60 });
    expect(toleranceFor(false)).toBe(TOLERANCE);
    expect(toleranceFor(true)).toBe(UJI_TOLERANCE);
  });

  it('zählt 20 cm und 45 grad daneben nur im jury-modus als treffer', () => {
    const target = at(0);
    const near = at(0.2, 0, 0, 45);
    expect(isInTarget(near, target, toleranceFor(false))).toBe(false);
    expect(isInTarget(near, target, toleranceFor(true))).toBe(true);
    // weiter weg bleibt es ein fehlversuch
    expect(isInTarget(at(0.3), target, toleranceFor(true))).toBe(false);
    expect(isInTarget(at(0, 0, 0, 70), target, toleranceFor(true))).toBe(false);
  });
});

describe('jury-modus /uji: einrasten', () => {
  const from = at(0.2, 0.1, 0, 40);
  const to = at(0);

  it('fliegt vom loslassen genau in die ziellage', () => {
    expect(snapPose(from, to, 0)).toEqual(from);
    const end = snapPose(from, to, 1);
    expect(end.position.map((v) => Math.abs(v) < 1e-9)).toEqual([true, true, true]);
    expect(angleBetween(end.rotation, to.rotation)).toBeLessThan(0.01);
    // über das ende hinaus bleibt es im ziel
    expect(snapPose(from, to, 3)).toEqual(end);
  });

  it('läuft weich aus: schnell los, langsam an', () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    expect(easeOut(0.5)).toBeGreaterThan(0.5);
    const mid = snapPose(from, to, 0.5).position[0];
    expect(mid).toBeLessThan(0.1);
    expect(mid).toBeGreaterThan(0);
  });

  it('dreht das teil auf dem weg zum ziel mit', () => {
    const start = at(0, 0, 0, 0);
    const target = at(1, 0, 0, 90);
    expect(angleBetween(carryRotation(start, target, [0, 0, 0]), start.rotation)).toBeLessThan(0.01);
    expect(angleBetween(carryRotation(start, target, [0.5, 0, 0]), axisAngle('y', 45))).toBeLessThan(0.5);
    expect(angleBetween(carryRotation(start, target, [1, 0, 0]), target.rotation)).toBeLessThan(0.01);
  });

  it('die schrittsperre bleibt: ein gelöster lockout geht erst nach dem einrasten weiter, danach schritt 2', () => {
    const ins = withLockout(LIBRARY.find((i) => i.id === UJI_GUIDE)!);
    expect(ins.machineId).toBe(UJI_MACHINE);
    const plan = trainingSteps(ins, setupFor(ins));
    expect(plan).toHaveLength(9);
    // schritt 1 ist der lockout: netzstecker ziehen
    expect(plan[0].tasks[0]).toMatchObject({ kind: 'move', body: 'bs_plug' });
    let s = newTraining(plan);
    // anderes teil greifen zählt nicht als lösung
    s = trainingReducer(plan, s, { type: 'wrong' });
    expect(s.step).toBe(0);
    s = trainingReducer(plan, s, { type: 'release', ok: true });
    expect(s.status).toBe('done');
    s = trainingReducer(plan, s, { type: 'advance' });
    expect(s.step).toBe(1);
  });
});

describe('jury-modus /uji: laufen und drehen', () => {
  it('läuft mit dem linken stick in blickrichtung, gemächlich', () => {
    // nach vorn (-z), eine sekunde volle auslenkung
    const [dx, dz] = walkStep(0, -1, 0, 1);
    expect(dx).toBeCloseTo(0);
    expect(dz).toBeCloseTo(-0.9);
    // seitwärts nach rechts (+x)
    expect(walkStep(1, 0, 0, 1)[0]).toBeCloseTo(0.9);
    // kopf um 90 grad nach links gedreht: vorn ist dann -x
    expect(walkStep(0, -1, Math.PI / 2, 1)[0]).toBeCloseTo(-0.9);
    // totzone: leichtes zittern am stick bewegt nichts
    expect(walkStep(0.1, -0.1, 0, 1)).toEqual([0, 0]);
  });

  it('läuft nicht durch die wände der halle, gleitet an der wand entlang', () => {
    expect(insideRoom(ROOM.cx, ROOM.cz)).toBe(true);
    const edge = ROOM.cx + ROOM.half - ROOM.margin;
    expect(insideRoom(edge - 0.01, ROOM.cz)).toBe(true);
    expect(insideRoom(edge + 0.01, ROOM.cz)).toBe(false);
    // kopf kurz vor der rechten wand, schräg nach vorn rechts: nur der teil nach vorn bleibt
    const head = { x: edge - 0.01, z: ROOM.cz };
    const ok = (dx: number, dz: number) => insideRoom(head.x + dx, head.z + dz);
    expect(allowedStep(0.05, -0.05, ok, true)).toEqual([0, -0.05]);
    // frei in der halle: ganzer schritt
    expect(allowedStep(0.05, -0.05, (dx, dz) => insideRoom(ROOM.cx + dx, ROOM.cz + dz), true)).toEqual([0.05, -0.05]);
    // in die ecke: stehen bleiben
    expect(allowedStep(0.05, 0.05, () => false, true)).toEqual([0, 0]);
    // wer schon außerhalb steht, darf sich frei bewegen (nicht festsitzen)
    expect(allowedStep(0.05, 0.05, () => false, false)).toEqual([0.05, 0.05]);
  });

  it('dreht mit dem rechten stick genau einen 30-grad-schritt je ausschlag', () => {
    let s = { armed: true, turn: 0 as -1 | 0 | 1 };
    s = snapTurn(s.armed, 0.9);
    expect(s.turn).toBe(1);
    // gehalten: kein zweiter schritt
    s = snapTurn(s.armed, 0.95);
    expect(s.turn).toBe(0);
    // zurückgefedert, dann nach links
    s = snapTurn(s.armed, 0.05);
    s = snapTurn(s.armed, -0.8);
    expect(s.turn).toBe(-1);
  });

  it('bewegt die welt umgekehrt zur person', () => {
    const w = walkWorld(NO_SHIFT, 0, -1);
    expect(w).toEqual({ x: 0, z: 1, yaw: 0 });
    // rechts drehen um den kopf im ursprung: was rechts war (+x), liegt danach vorn (-z)
    const turned = turnWorld(NO_SHIFT, 0, 0, 1);
    expect(turned.yaw).toBeCloseTo(Math.PI / 6);
    const r = turned.yaw;
    const right = [Math.cos(r) * 1, -Math.sin(r) * 1];
    expect(right[1]).toBeLessThan(0);
    // drehen um einen kopf abseits des ursprungs verschiebt die welt mit, der kopf bleibt am selben punkt der welt
    const off = turnWorld(NO_SHIFT, 1, 0, -1, 90);
    expect(off.x).toBeCloseTo(1);
    expect(off.z).toBeCloseTo(-1);
  });
});

describe('jury-modus /uji: ablauf je person', () => {
  it('beginnt mit der begrüßung, gefahren zählen erst im lauf', () => {
    let s = ujiSession(NEW_SESSION, { type: 'hazard' });
    expect(s).toEqual(NEW_SESSION);
    s = ujiSession(s, { type: 'finish' });
    expect(s.phase).toBe('welcome');
    s = ujiSession(s, { type: 'begin' });
    expect(s.phase).toBe('run');
    s = ujiSession(ujiSession(s, { type: 'hazard' }), { type: 'hazard' });
    expect(s.hazards).toBe(2);
    s = ujiSession(s, { type: 'finish' });
    expect(s.phase).toBe('result');
    // nach dem ergebnis zählt nichts mehr
    expect(ujiSession(s, { type: 'hazard' }).hazards).toBe(2);
  });

  it('„peserta berikutnya“ setzt alles zurück und zeigt wieder die begrüßung', () => {
    const done = { phase: 'result' as const, hazards: 3, reset: 4 };
    const next = ujiSession(done, { type: 'next' });
    expect(next).toEqual({ phase: 'welcome', hazards: 0, reset: 5 });
    // auch mitten im lauf
    expect(ujiSession({ phase: 'run', hazards: 1, reset: 0 }, { type: 'next' })).toEqual({ phase: 'welcome', hazards: 0, reset: 1 });
    // ein zweites „mulai latihan“ im lauf ändert nichts
    const run = ujiSession(next, { type: 'begin' });
    expect(ujiSession(run, { type: 'begin' })).toBe(run);
  });
});

describe('jury-modus /uji: adresse', () => {
  it('öffnet ohne rolle und ohne onboarding, mit jeder rolle', () => {
    expect(UJI).toBe('/uji');
    expect(resolveRoute(null, UJI)).toBe(UJI);
    for (const role of ['technician', 'partner', 'master', 'manufacturer'] as const) expect(resolveRoute(role, UJI)).toBe(UJI);
  });
});
