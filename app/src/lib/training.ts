import { posesBeforeStep } from './instruction';
import type { Instruction } from './instruction';
import type { TrainingRecord } from './learning';
import { PART_IDS } from './types';
import type { PartId, Pose, Quat, Vec3 } from './types';

// übung am modell: bauteile greifen und in die zielzone bringen. reine logik ohne three.js

export const TOOLS = ['hex_key', 'cloth', 'meter'] as const;
export type ToolKind = (typeof TOOLS)[number];

// bewegliche körper: bauteile der maschine, dazu hauptschalter, schloss und werkzeug
export type BodyId = PartId | 'main_switch' | 'padlock' | 'tool';
export type Axis = 'x' | 'y' | 'z';

export type Task =
  | { kind: 'move'; body: BodyId; start: Pose; target: Pose }
  // drehen um eine achse, winkel in grad ab der startlage
  | { kind: 'turn'; body: BodyId; axis: Axis; degrees: number; start: Pose; target: Pose }
  // auf das richtige bauteil zeigen
  | { kind: 'select'; body: PartId };

export interface TrainingStep {
  stepIndex: number;
  // bauteil, vor dem geübt wird
  part: PartId;
  tasks: Task[];
  tool?: ToolKind;
  // lage der bauteile zu beginn
  poses: Record<PartId, Pose>;
}

// ---- lage vergleichen ----

export interface Tolerance {
  // meter
  distance: number;
  // grad
  angle: number;
}

export const TOLERANCE: Tolerance = { distance: 0.1, angle: 20 };

export const distance = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const deg = (rad: number) => (rad * 180) / Math.PI;

// winkel zwischen zwei lagen, 0 bis 180 grad
export function angleBetween(a: Quat, b: Quat): number {
  const dot = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
  return deg(2 * Math.acos(Math.min(1, dot)));
}

export const isInTarget = (pose: Pose, target: Pose, tolerance: Tolerance = TOLERANCE): boolean =>
  distance(pose.position, target.position) <= tolerance.distance && angleBetween(pose.rotation, target.rotation) <= tolerance.angle;

// kurzes antippen ist kein versuch
const MOVED: Tolerance = { distance: 0.03, angle: 5 };
export const isMoved = (from: Pose, to: Pose): boolean => !isInTarget(to, from, MOVED);

// ---- drehen ----

export function axisAngle(axis: Axis, degrees: number): Quat {
  const h = (degrees * Math.PI) / 360;
  const s = Math.sin(h);
  return [axis === 'x' ? s : 0, axis === 'y' ? s : 0, axis === 'z' ? s : 0, Math.cos(h)];
}

export function multiply(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}

export const inverse = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];

const wrap = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180;

// anteil einer drehung um eine achse in grad
export const twistAngle = (q: Quat, axis: Axis): number => wrap(deg(2 * Math.atan2(q['xyz'.indexOf(axis)], q[3])));

// drehwinkel eines punkts um den drehpunkt, von einer stelle zur anderen
export function swingAngle(pivot: Vec3, from: Vec3, to: Vec3, axis: Axis): number {
  const at = (p: Vec3) => {
    const [x, y, z] = p.map((v, i) => v - pivot[i]);
    return axis === 'x' ? Math.atan2(z, y) : axis === 'y' ? Math.atan2(x, z) : Math.atan2(y, x);
  };
  return wrap(deg(at(to) - at(from)));
}

// etwas spiel über anfang und ziel hinaus
const PLAY = 15;
export const clampTurn = (angle: number, degrees: number): number => Math.min(Math.max(0, degrees) + PLAY, Math.max(Math.min(0, degrees) - PLAY, angle));

export const turned = (start: Pose, axis: Axis, degrees: number): Pose => ({ position: start.position, rotation: multiply(axisAngle(axis, degrees), start.rotation) });

// ---- übung aus einer anleitung ----

// lockout je maschine: vm-200 hauptschalter drehen und schloss anbringen, bs-1 netzstecker ziehen und ablegen
export type LockoutSetup =
  | { kind: 'switch'; mainSwitch: Pose; switchOff: number; padlockStart: Pose; padlockTarget: Pose }
  | { kind: 'plug'; body: PartId; target: Pose };

export interface TrainingSetup {
  home: Record<PartId, Pose>;
  lockout: LockoutSetup;
  tools: Record<string, ToolKind>;
  toolStart: Vec3;
  toolTarget: Vec3;
}

const SAME: Tolerance = { distance: 0.02, angle: 2 };
const shift = (p: Vec3, by: Vec3): Vec3 => [p[0] + by[0], p[1] + by[1], p[2] + by[2]];

function turnOf(start: Pose, target: Pose): { axis: Axis; degrees: number } {
  const delta = multiply(target.rotation, inverse(start.rotation));
  const axis = (['x', 'y', 'z'] as const).reduce((best, a) => (Math.abs(delta['xyz'.indexOf(a)]) > Math.abs(delta['xyz'.indexOf(best)]) ? a : best));
  return { axis, degrees: twistAngle(delta, axis) };
}

// aufgaben je schritt. die anleitung beginnt immer mit dem lockout
export function trainingSteps(ins: Instruction, setup: TrainingSetup): TrainingStep[] {
  return ins.steps.map((step, i): TrainingStep => {
    const poses = posesBeforeStep(ins, i, setup.home);
    const base = { stepIndex: i, part: step.part, poses };
    if (i === 0) {
      const l = setup.lockout;
      if (l.kind === 'plug') return { ...base, part: l.body, tasks: [{ kind: 'move', body: l.body, start: poses[l.body], target: l.target }] };
      return {
        ...base,
        tasks: [
          { kind: 'turn', body: 'main_switch', axis: 'z', degrees: l.switchOff, start: l.mainSwitch, target: turned(l.mainSwitch, 'z', l.switchOff) },
          { kind: 'move', body: 'padlock', start: l.padlockStart, target: l.padlockTarget },
        ],
      };
    }
    const after = posesBeforeStep(ins, i + 1, setup.home);
    const body = PART_IDS.find((id) => !isInTarget(after[id], poses[id], SAME));
    if (body) {
      const start = poses[body];
      const target = after[body];
      if (distance(start.position, target.position) > SAME.distance) return { ...base, part: body, tasks: [{ kind: 'move', body, start, target }] };
      return { ...base, part: body, tasks: [{ kind: 'turn', body, ...turnOf(start, target), start, target }] };
    }
    const tool = setup.tools[`${ins.id}/${step.id}`];
    if (tool) {
      const at = poses[step.part].position;
      const rotation: Quat = [0, 0, 0, 1];
      return {
        ...base,
        tool,
        tasks: [{ kind: 'move', body: 'tool', start: { position: shift(at, setup.toolStart), rotation }, target: { position: shift(at, setup.toolTarget), rotation } }],
      };
    }
    return { ...base, tasks: [{ kind: 'select', body: step.part }] };
  });
}

// ---- ablauf ----

export interface StepResult {
  attempts: number;
  // versuche außerhalb der zielzone
  misses: number;
  // gegriffene andere bauteile, werden nur gezählt
  wrongParts: number;
  solved: boolean;
  // die app hat den schritt gezeigt
  shown: boolean;
}

export interface TrainingState {
  step: number;
  task: number;
  // retry: hinweis steht, nochmal versuchen. done: schritt fertig, gleich geht es weiter
  status: 'active' | 'retry' | 'done' | 'finished';
  // letzter griff ging an ein anderes bauteil
  wrongPart: boolean;
  results: StepResult[];
}

export type TrainingEvent = { type: 'release'; ok: boolean } | { type: 'wrong' } | { type: 'retry' } | { type: 'show' } | { type: 'advance' };

// so viele fehlversuche je schritt gelten noch als richtig
export const MAX_MISSES = 2;

const emptyResult = (): StepResult => ({ attempts: 0, misses: 0, wrongParts: 0, solved: false, shown: false });

export const newTraining = (steps: Pick<TrainingStep, 'tasks'>[]): TrainingState => ({
  step: 0,
  task: 0,
  status: 'active',
  wrongPart: false,
  results: steps.map(emptyResult),
});

export const canShow = (s: TrainingState): boolean => (s.status === 'active' || s.status === 'retry') && s.results[s.step].misses > MAX_MISSES;

export function trainingReducer(steps: Pick<TrainingStep, 'tasks'>[], s: TrainingState, event: TrainingEvent): TrainingState {
  const patch = (p: Partial<StepResult>): StepResult[] => s.results.map((r, i) => (i === s.step ? { ...r, ...p } : r));
  const r = s.results[s.step];
  switch (event.type) {
    case 'release': {
      if (s.status !== 'active') return s;
      if (!event.ok) return { ...s, status: 'retry', wrongPart: false, results: patch({ attempts: r.attempts + 1, misses: r.misses + 1 }) };
      const last = s.task === steps[s.step].tasks.length - 1;
      return {
        ...s,
        task: last ? s.task : s.task + 1,
        status: last ? 'done' : 'active',
        wrongPart: false,
        results: patch({ attempts: r.attempts + 1, solved: last }),
      };
    }
    case 'wrong':
      return s.status === 'active' ? { ...s, wrongPart: true, results: patch({ wrongParts: r.wrongParts + 1 }) } : s;
    case 'retry':
      return s.status === 'retry' ? { ...s, status: 'active', wrongPart: false } : s;
    case 'show':
      return canShow(s) ? { ...s, status: 'done', wrongPart: false, results: patch({ solved: true, shown: true }) } : s;
    case 'advance':
      if (s.status !== 'done') return s;
      return s.step === steps.length - 1 ? { ...s, status: 'finished' } : { ...s, step: s.step + 1, task: 0, status: 'active', wrongPart: false };
  }
}

// ---- auswertung ----

export const isRight = (r: StepResult): boolean => r.solved && !r.shown && r.misses <= MAX_MISSES;

// anteil richtiger schritte zum bestehen, der lockout muss immer richtig sein
export const PASS_SHARE = 0.8;

export type Evaluation = Pick<TrainingRecord, 'right' | 'total' | 'attempts' | 'wrongParts' | 'seconds' | 'passed'>;

// die zeit wird gezeigt, sie entscheidet nicht über das bestehen
export function evaluate(s: TrainingState, seconds: number): Evaluation {
  const sum = (f: (r: StepResult) => number) => s.results.reduce((n, r) => n + f(r), 0);
  const total = s.results.length;
  const right = s.results.filter(isRight).length;
  return {
    right,
    total,
    attempts: sum((r) => r.attempts),
    wrongParts: sum((r) => r.wrongParts),
    seconds: Math.max(0, Math.round(seconds)),
    passed: s.status === 'finished' && total > 0 && isRight(s.results[0]) && right / total >= PASS_SHARE,
  };
}

// auftrag einer aufgabe als übersetzungsschlüssel, gemeinsam für den trainingsbildschirm und die vorab erzeugten ansagen
type Translate = (key: string, vars?: Record<string, string>) => string;

export function taskTodo(plan: TrainingStep[], stepIndex: number, taskIndex: number, setup: TrainingSetup, t: Translate): string {
  const task = plan[stepIndex].tasks[taskIndex];
  const body = taskBodyName(plan, stepIndex, taskIndex, t);
  // der lockout der bs-1 ist eine bewegung, bekommt aber einen eigenen, klaren auftrag
  const plugLockout = stepIndex === 0 && setup.lockout.kind === 'plug';
  const kind = plugLockout ? 'plug' : task.body === 'main_switch' || task.body === 'padlock' ? task.body : task.kind;
  return t(`training.tasks.${kind}`, { body });
}

export function taskBodyName(plan: TrainingStep[], stepIndex: number, taskIndex: number, t: Translate): string {
  const step = plan[stepIndex];
  const task = step.tasks[taskIndex];
  const isPart = (id: string): id is PartId => (PART_IDS as readonly string[]).includes(id);
  return task.body === 'tool' ? t(`training.bodies.${step.tool}`) : isPart(task.body) ? t(`parts.${task.body}`) : t(`training.bodies.${task.body}`);
}
