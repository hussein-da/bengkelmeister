import { MIN_LEVEL } from './access';
import { lerpPose, lerpVec, slerp } from './math';
import { parseGhostFrames } from './recordingSession';
import type { GhostFrame } from './recordingSession';
import { CATEGORIES, LANGS, LEVELS, PART_IDS } from './types';
import type { Category, L10n, Level, PartId, Pose, Quat, Vec3 } from './types';

// anleitungsformat: json mit schritten, jeder schritt mit aufgezeichneten transformationen
export interface Transform {
  // zeit in millisekunden ab schrittbeginn
  t: number;
  part: PartId;
  position: Vec3;
  rotation: Quat;
}

export interface CameraPose {
  position: Vec3;
  target: Vec3;
}

// foto oder kurzes video zu einem schritt, die datei liegt unter public/machines/<modell>/
export interface StepMedia {
  kind: 'photo' | 'video';
  src: string;
  alt: L10n;
}

export interface Step {
  id: string;
  title: L10n;
  text: L10n;
  safety?: L10n;
  part: PartId;
  // erster schritt jeder anleitung, braucht immer ein foto
  lockout?: boolean;
  // braucht einen nachweis, siehe lib/proof.ts
  critical?: boolean;
  // nur die nummer, keine maße (nfr12)
  partNumber?: string;
  camera: CameraPose;
  durationMs: number;
  transforms: Transform[];
  // handbewegungen des meisters für diesen schritt, zeit ab schrittbeginn
  ghost?: GhostFrame[];
  // echte fotos und videos, zuerst gezeigt (bild zuerst, task 8)
  media?: StepMedia[];
}

export type ReviewStatus = 'manufacturer_checked' | 'community' | 'draft';
export type Source = 'builtin' | 'recorded';

export interface Instruction {
  formatVersion: 2;
  id: string;
  machineId: string;
  // wartungsaufgaben ohne störung haben keinen fehlercode
  errorCode?: string;
  category: Category;
  requiredLevel: Level;
  redLine: boolean;
  // fernabnahme laut hersteller, ohne angabe alle aufgaben der kategorie c
  remoteAcceptance?: boolean;
  title: L10n;
  source: Source;
  review: ReviewStatus;
  author: string;
  translationSimulated: boolean;
  placeholder: boolean;
  createdAt: string;
  steps: Step[];
}

export class InstructionFormatError extends Error {}

const fail = (path: string, what: string): never => {
  throw new InstructionFormatError(`${path}: ${what}`);
};

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const num = (v: unknown, path: string): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(path, 'zahl erwartet');
  return v as number;
};

const vec = <T extends number[]>(v: unknown, len: number, path: string): T => {
  if (!Array.isArray(v) || v.length !== len) fail(path, `liste mit ${len} zahlen erwartet`);
  (v as unknown[]).forEach((x, i) => num(x, `${path}[${i}]`));
  return v as T;
};

const str = (v: unknown, path: string): string => {
  if (typeof v !== 'string' || v.trim() === '') fail(path, 'text erwartet');
  return v as string;
};

const l10n = (v: unknown, path: string): L10n => {
  if (!isObj(v)) return fail(path, 'objekt mit en, id, de erwartet');
  for (const lang of LANGS) str(v[lang], `${path}.${lang}`);
  return v as unknown as L10n;
};

const partId = (v: unknown, path: string): PartId => {
  if (!PART_IDS.includes(v as PartId)) fail(path, 'unbekannte bauteil-id');
  return v as PartId;
};

// nur dateien der app unter machines/, mit optionaler versionsnummer gegen alte stände im cache
const MEDIA_SRC = /^machines\/[a-z0-9-]+\/(photos|video)\/[A-Za-z0-9_.-]+\.(webp|jpg|jpeg|png|mp4)(\?v=[A-Za-z0-9]+)?$/;

function parseMedia(raw: unknown, path: string): StepMedia[] {
  if (!Array.isArray(raw)) return fail(path, 'liste erwartet');
  return raw.map((m, i) => {
    const p = `${path}[${i}]`;
    if (!isObj(m)) return fail(p, 'objekt erwartet');
    if (m.kind !== 'photo' && m.kind !== 'video') fail(`${p}.kind`, 'photo oder video erwartet');
    const src = str(m.src, `${p}.src`);
    if (!MEDIA_SRC.test(src)) fail(`${p}.src`, 'datei unter machines/<modell>/photos oder video erwartet');
    if ((m.kind === 'video') !== src.split('?')[0].endsWith('.mp4')) fail(`${p}.src`, 'art und dateiendung passen nicht');
    return { kind: m.kind as StepMedia['kind'], src, alt: l10n(m.alt, `${p}.alt`) };
  });
}

function parseStep(raw: unknown, path: string): Step {
  if (!isObj(raw)) return fail(path, 'objekt erwartet');
  const camera = raw.camera;
  if (!isObj(camera)) return fail(`${path}.camera`, 'objekt erwartet');
  const transformsRaw = raw.transforms;
  if (!Array.isArray(transformsRaw)) return fail(`${path}.transforms`, 'liste erwartet');
  const transforms = transformsRaw.map((t, i): Transform => {
    const p = `${path}.transforms[${i}]`;
    if (!isObj(t)) return fail(p, 'objekt erwartet');
    const time = num(t.t, `${p}.t`);
    if (time < 0) fail(`${p}.t`, 'zeit darf nicht negativ sein');
    return {
      t: time,
      part: partId(t.part, `${p}.part`),
      position: vec<Vec3>(t.position, 3, `${p}.position`),
      rotation: vec<Quat>(t.rotation, 4, `${p}.rotation`),
    };
  });
  const durationMs = num(raw.durationMs, `${path}.durationMs`);
  if (durationMs < 0) fail(`${path}.durationMs`, 'dauer darf nicht negativ sein');
  return {
    id: str(raw.id, `${path}.id`),
    title: l10n(raw.title, `${path}.title`),
    text: l10n(raw.text, `${path}.text`),
    safety: raw.safety === undefined ? undefined : l10n(raw.safety, `${path}.safety`),
    part: partId(raw.part, `${path}.part`),
    lockout: raw.lockout === true ? true : undefined,
    critical: raw.critical === true ? true : undefined,
    partNumber: raw.partNumber === undefined ? undefined : str(raw.partNumber, `${path}.partNumber`),
    camera: {
      position: vec<Vec3>(camera.position, 3, `${path}.camera.position`),
      target: vec<Vec3>(camera.target, 3, `${path}.camera.target`),
    },
    durationMs,
    transforms,
    ghost: raw.ghost === undefined ? undefined : parseGhostFrames(raw.ghost, `${path}.ghost`),
    media: raw.media === undefined ? undefined : parseMedia(raw.media, `${path}.media`),
  };
}

// version 1 kannte keine kategorie. alte aufnahmen gelten als c, bis jemand sie einstuft
const migrate = (raw: Record<string, unknown>): Record<string, unknown> =>
  raw.formatVersion === 1 ? { ...raw, formatVersion: 2, category: 'C', requiredLevel: 3, redLine: false } : raw;

// prüft ein geladenes json-objekt und gibt eine typisierte anleitung zurück
export function parseInstruction(input: unknown): Instruction {
  if (!isObj(input)) return fail('$', 'objekt erwartet');
  const raw = migrate(input);
  if (raw.formatVersion !== 2) fail('$.formatVersion', 'nur version 1 und 2 werden unterstützt');
  if (!Array.isArray(raw.steps) || raw.steps.length === 0) fail('$.steps', 'mindestens ein schritt');
  const steps = (raw.steps as unknown[]).map((s, i) => parseStep(s, `$.steps[${i}]`));
  const ids = new Set(steps.map((s) => s.id));
  if (ids.size !== steps.length) fail('$.steps', 'schritt-ids müssen eindeutig sein');
  const review = raw.review;
  if (review !== 'manufacturer_checked' && review !== 'community' && review !== 'draft') {
    fail('$.review', 'unbekannter prüfstatus');
  }
  const source = raw.source;
  if (source !== 'builtin' && source !== 'recorded') fail('$.source', 'unbekannte quelle');
  const category = raw.category as Category;
  if (!CATEGORIES.includes(category)) fail('$.category', 'a, b oder c erwartet');
  const requiredLevel = raw.requiredLevel as Level;
  if (!LEVELS.includes(requiredLevel)) fail('$.requiredLevel', 'stufe 1 bis 3 erwartet');
  if (requiredLevel < MIN_LEVEL[category]) fail('$.requiredLevel', 'stufe liegt unter der kategorie');
  if (typeof raw.redLine !== 'boolean') fail('$.redLine', 'wahr oder falsch erwartet');
  if (raw.redLine && category !== 'C') fail('$.redLine', 'rote linie gibt es nur in kategorie c');
  return {
    formatVersion: 2,
    id: str(raw.id, '$.id'),
    machineId: str(raw.machineId, '$.machineId'),
    errorCode: raw.errorCode === undefined ? undefined : str(raw.errorCode, '$.errorCode'),
    category,
    requiredLevel,
    redLine: raw.redLine as boolean,
    remoteAcceptance: typeof raw.remoteAcceptance === 'boolean' ? raw.remoteAcceptance : undefined,
    title: l10n(raw.title, '$.title'),
    source: source as Source,
    review: review as ReviewStatus,
    author: str(raw.author, '$.author'),
    translationSimulated: raw.translationSimulated === true,
    placeholder: raw.placeholder === true,
    createdAt: str(raw.createdAt, '$.createdAt'),
    steps,
  };
}

export function parseInstructionJson(json: string): Instruction {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new InstructionFormatError('$: kein gültiges json');
  }
  return parseInstruction(raw);
}

export const serializeInstruction = (i: Instruction): string => JSON.stringify(i, null, 2);

// ---- wiedergabe ----

export type PoseMap = Partial<Record<PartId, Pose>>;

export { lerpPose, lerpVec, slerp };

const byTime = (a: Transform, b: Transform) => a.t - b.t;

// pose eines bauteils zum zeitpunkt t aus den schlüsselbildern eines schritts
function sampleTrack(keys: Transform[], start: Pose, t: number): Pose {
  const sorted = [...keys].sort(byTime);
  const first = sorted[0];
  if (t <= 0) return sorted[0].t === 0 ? pick(first) : start;
  let prev: { t: number; pose: Pose } = { t: 0, pose: start };
  for (const key of sorted) {
    if (t < key.t) {
      const span = key.t - prev.t;
      const k = span === 0 ? 1 : (t - prev.t) / span;
      return lerpPose(prev.pose, pick(key), k);
    }
    prev = { t: key.t, pose: pick(key) };
  }
  return prev.pose;
}

const pick = (t: Transform): Pose => ({ position: t.position, rotation: t.rotation });

function tracksOf(step: Step): Map<PartId, Transform[]> {
  const tracks = new Map<PartId, Transform[]>();
  for (const tr of step.transforms) {
    const list = tracks.get(tr.part) ?? [];
    list.push(tr);
    tracks.set(tr.part, list);
  }
  return tracks;
}

// endposen aller schritte vor stepIndex, ausgehend von den grundposen
export function posesBeforeStep(
  ins: Instruction,
  stepIndex: number,
  home: Record<PartId, Pose>,
): Record<PartId, Pose> {
  const poses = { ...home };
  for (let i = 0; i < stepIndex && i < ins.steps.length; i++) {
    for (const [part, keys] of tracksOf(ins.steps[i])) {
      poses[part] = sampleTrack(keys, poses[part], Number.POSITIVE_INFINITY);
    }
  }
  return poses;
}

// posen aller bauteile im schritt stepIndex zur zeit t
export function poseAt(
  ins: Instruction,
  stepIndex: number,
  t: number,
  home: Record<PartId, Pose>,
): Record<PartId, Pose> {
  const start = posesBeforeStep(ins, stepIndex, home);
  const poses = { ...start };
  const step = ins.steps[stepIndex];
  if (!step) return poses;
  for (const [part, keys] of tracksOf(step)) {
    poses[part] = sampleTrack(keys, start[part], t);
  }
  return poses;
}

// eine aufnahme besteht aus proben, hier werden doppelte und zu dichte proben entfernt
export function thinTransforms(samples: Transform[], minGapMs = 50): Transform[] {
  const out: Transform[] = [];
  const lastByPart = new Map<PartId, Transform>();
  const skipped = new Map<PartId, Transform>();
  const same = (a: Transform, b: Transform) =>
    a.position.every((v, i) => Math.abs(v - b.position[i]) < 1e-4) &&
    a.rotation.every((v, i) => Math.abs(v - b.rotation[i]) < 1e-4);
  for (const s of [...samples].sort(byTime)) {
    const last = lastByPart.get(s.part);
    if (last) {
      if (same(last, s)) {
        skipped.delete(s.part);
        continue;
      }
      if (s.t - last.t < minGapMs) {
        // zu dicht, aber als endpose merken
        skipped.set(s.part, s);
        continue;
      }
    }
    skipped.delete(s.part);
    lastByPart.set(s.part, s);
    out.push(s);
  }
  // letzte pose eines bauteils darf nicht verloren gehen
  for (const s of skipped.values()) out.push(s);
  return out.sort(byTime);
}
