import { LANGS, PART_IDS } from './types';
import type { L10n, Lang, PartId, Pose, Quat, Vec3 } from './types';
import { lerpPose, lerpVec, slerp } from './math';

// aufnahmeformat einer live-sitzung: kopf, beide hände, bauteile, marken und sprachspur
export type HandSide = 'left' | 'right';
export type FingerTips = [Vec3, Vec3, Vec3, Vec3, Vec3];

export interface HandSample {
  // handgelenk in szenenkoordinaten
  p: Vec3;
  q: Quat;
  // fingerspitzen im koordinatensystem des handgelenks: daumen, zeige-, mittel-, ring-, kleiner finger
  tips: FingerTips;
  // greifen von null (offen) bis eins (faust)
  grab: number;
}

export interface GhostFrame {
  // millisekunden ab beginn
  t: number;
  head?: Pose;
  left?: HandSample;
  right?: HandSample;
}

export interface SessionFrame extends GhostFrame {
  // nur bauteile, die sich bewegt haben
  parts?: Partial<Record<PartId, Pose>>;
}

export type MarkerKind = 'grab' | 'release' | 'next';

export interface SessionMarker {
  t: number;
  kind: MarkerKind;
  hand?: HandSide;
  part?: PartId;
}

export interface VoiceSegment {
  t0: number;
  t1: number;
  text: L10n;
  spoken: Lang;
  simulated: boolean;
}

export interface SessionRecording {
  formatVersion: 1;
  id: string;
  machineId: string;
  errorCode: string;
  source: 'live' | 'sample';
  createdAt: string;
  durationMs: number;
  frames: SessionFrame[];
  markers: SessionMarker[];
  voice: VoiceSegment[];
}

export class SessionFormatError extends Error {}

const fail = (path: string, what: string): never => {
  throw new SessionFormatError(`${path}: ${what}`);
};
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, path: string): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(path, 'zahl erwartet');
  return v as number;
};
const nums = <T extends number[]>(v: unknown, len: number, path: string): T => {
  if (!Array.isArray(v) || v.length !== len) fail(path, `liste mit ${len} zahlen erwartet`);
  (v as unknown[]).forEach((x, i) => num(x, `${path}[${i}]`));
  return v as T;
};
const text = (v: unknown, path: string): string => {
  if (typeof v !== 'string' || v === '') fail(path, 'text erwartet');
  return v as string;
};

function parsePose(raw: unknown, path: string): Pose {
  if (!isObj(raw)) return fail(path, 'objekt erwartet');
  return { position: nums<Vec3>(raw.position, 3, `${path}.position`), rotation: nums<Quat>(raw.rotation, 4, `${path}.rotation`) };
}

function parseHand(raw: unknown, path: string): HandSample {
  if (!isObj(raw)) return fail(path, 'objekt erwartet');
  if (!Array.isArray(raw.tips) || raw.tips.length !== 5) fail(`${path}.tips`, 'fünf fingerspitzen erwartet');
  return {
    p: nums<Vec3>(raw.p, 3, `${path}.p`),
    q: nums<Quat>(raw.q, 4, `${path}.q`),
    tips: (raw.tips as unknown[]).map((t, i) => nums<Vec3>(t, 3, `${path}.tips[${i}]`)) as FingerTips,
    grab: num(raw.grab, `${path}.grab`),
  };
}

export function parseGhostFrames(raw: unknown, path = '$.frames'): GhostFrame[] {
  if (!Array.isArray(raw)) return fail(path, 'liste erwartet');
  let last = -Infinity;
  return raw.map((f, i) => {
    const p = `${path}[${i}]`;
    if (!isObj(f)) return fail(p, 'objekt erwartet');
    const t = num(f.t, `${p}.t`);
    if (t < last) fail(`${p}.t`, 'zeiten müssen aufsteigen');
    last = t;
    const frame: GhostFrame = { t };
    if (f.head !== undefined) frame.head = parsePose(f.head, `${p}.head`);
    if (f.left !== undefined) frame.left = parseHand(f.left, `${p}.left`);
    if (f.right !== undefined) frame.right = parseHand(f.right, `${p}.right`);
    return frame;
  });
}

function parseFrames(raw: unknown): SessionFrame[] {
  const ghost = parseGhostFrames(raw);
  return (raw as Record<string, unknown>[]).map((f, i) => {
    const frame: SessionFrame = ghost[i];
    if (f.parts !== undefined) {
      if (!isObj(f.parts)) fail(`$.frames[${i}].parts`, 'objekt erwartet');
      const parts: Partial<Record<PartId, Pose>> = {};
      for (const [id, pose] of Object.entries(f.parts as Record<string, unknown>)) {
        if (!PART_IDS.includes(id as PartId)) fail(`$.frames[${i}].parts.${id}`, 'unbekannte bauteil-id');
        parts[id as PartId] = parsePose(pose, `$.frames[${i}].parts.${id}`);
      }
      frame.parts = parts;
    }
    return frame;
  });
}

export function parseSession(raw: unknown): SessionRecording {
  if (!isObj(raw)) return fail('$', 'objekt erwartet');
  if (raw.formatVersion !== 1) fail('$.formatVersion', 'nur version 1 wird unterstützt');
  if (raw.source !== 'live' && raw.source !== 'sample') fail('$.source', 'unbekannte quelle');
  if (!Array.isArray(raw.frames) || raw.frames.length === 0) fail('$.frames', 'mindestens ein bild');
  if (!Array.isArray(raw.markers)) fail('$.markers', 'liste erwartet');
  if (!Array.isArray(raw.voice)) fail('$.voice', 'liste erwartet');
  const markers = (raw.markers as unknown[]).map((m, i): SessionMarker => {
    const p = `$.markers[${i}]`;
    if (!isObj(m)) return fail(p, 'objekt erwartet');
    if (m.kind !== 'grab' && m.kind !== 'release' && m.kind !== 'next') fail(`${p}.kind`, 'unbekannte art');
    if (m.part !== undefined && !PART_IDS.includes(m.part as PartId)) fail(`${p}.part`, 'unbekannte bauteil-id');
    if (m.hand !== undefined && m.hand !== 'left' && m.hand !== 'right') fail(`${p}.hand`, 'unbekannte hand');
    return { t: num(m.t, `${p}.t`), kind: m.kind as MarkerKind, hand: m.hand as HandSide | undefined, part: m.part as PartId | undefined };
  });
  const voice = (raw.voice as unknown[]).map((v, i): VoiceSegment => {
    const p = `$.voice[${i}]`;
    if (!isObj(v)) return fail(p, 'objekt erwartet');
    if (!isObj(v.text)) return fail(`${p}.text`, 'objekt mit en, id, de erwartet');
    for (const l of LANGS) text(v.text[l], `${p}.text.${l}`);
    if (!LANGS.includes(v.spoken as Lang)) fail(`${p}.spoken`, 'unbekannte sprache');
    return {
      t0: num(v.t0, `${p}.t0`),
      t1: num(v.t1, `${p}.t1`),
      text: v.text as unknown as L10n,
      spoken: v.spoken as Lang,
      simulated: v.simulated === true,
    };
  });
  return {
    formatVersion: 1,
    id: text(raw.id, '$.id'),
    machineId: text(raw.machineId, '$.machineId'),
    errorCode: text(raw.errorCode, '$.errorCode'),
    source: raw.source as 'live' | 'sample',
    createdAt: text(raw.createdAt, '$.createdAt'),
    durationMs: num(raw.durationMs, '$.durationMs'),
    frames: parseFrames(raw.frames),
    markers,
    voice,
  };
}

export const parseSessionJson = (json: string): SessionRecording => {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new SessionFormatError('$: kein gültiges json');
  }
  return parseSession(raw);
};

// ---- abspielen ----

const GAP_MS = 250;

function lerpHand(a: HandSample, b: HandSample, k: number): HandSample {
  return {
    p: lerpVec(a.p, b.p, k),
    q: slerp(a.q, b.q, k),
    tips: a.tips.map((tip, i) => lerpVec(tip, b.tips[i], k)) as FingerTips,
    grab: a.grab + (b.grab - a.grab) * k,
  };
}

function blendHand(a: HandSample | undefined, b: HandSample | undefined, k: number, near: 'a' | 'b'): HandSample | undefined {
  if (a && b) return lerpHand(a, b, k);
  // nur ein nachbar hat die hand: nur nutzen, wenn das bild nah genug liegt
  return near === 'a' ? a : b;
}

// bild zur zeit t aus den gespeicherten bildern, mit interpolation
export function sampleGhost(frames: GhostFrame[], t: number): GhostFrame | null {
  if (frames.length === 0) return null;
  if (t <= frames[0].t) return t < frames[0].t - GAP_MS ? null : frames[0];
  const last = frames[frames.length - 1];
  if (t >= last.t) return t > last.t + GAP_MS ? null : last;
  // binäre suche nach dem rechten nachbarn
  let lo = 0;
  let hi = frames.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const span = b.t - a.t;
  const k = span === 0 ? 1 : (t - a.t) / span;
  const near = k < 0.5 ? 'a' : 'b';
  const out: GhostFrame = { t };
  const head = a.head && b.head ? lerpPose(a.head, b.head, k) : near === 'a' ? a.head : b.head;
  if (head) out.head = head;
  const left = blendHand(a.left, b.left, k, near);
  const right = blendHand(a.right, b.right, k, near);
  if (left) out.left = left;
  if (right) out.right = right;
  return out;
}

// posen der bauteile zur zeit t, ausgehend von den grundposen
export function samplePartPoses(frames: SessionFrame[], t: number, home: Record<PartId, Pose>): Record<PartId, Pose> {
  const out = { ...home };
  for (const id of PART_IDS) {
    let prev: { t: number; pose: Pose } | null = null;
    let next: { t: number; pose: Pose } | null = null;
    for (const f of frames) {
      const pose = f.parts?.[id];
      if (!pose) continue;
      if (f.t <= t) prev = { t: f.t, pose };
      else {
        next = { t: f.t, pose };
        break;
      }
    }
    if (prev && next) out[id] = lerpPose(prev.pose, next.pose, (t - prev.t) / (next.t - prev.t || 1));
    else if (prev) out[id] = prev.pose;
    else if (next) out[id] = lerpPose(home[id], next.pose, Math.min(1, Math.max(0, 1 - (next.t - t) / 400)));
  }
  return out;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const rv = <T extends number[]>(v: T): T => v.map(r3) as T;

// rundet ein bild auf millimeter, damit die datei klein bleibt
export function roundFrame(f: SessionFrame): SessionFrame {
  const hand = (h: HandSample): HandSample => ({ p: rv(h.p), q: rv(h.q), tips: h.tips.map((t) => rv(t)) as FingerTips, grab: r3(h.grab) });
  const pose = (p: Pose): Pose => ({ position: rv(p.position), rotation: rv(p.rotation) });
  const out: SessionFrame = { t: Math.round(f.t) };
  if (f.head) out.head = pose(f.head);
  if (f.left) out.left = hand(f.left);
  if (f.right) out.right = hand(f.right);
  if (f.parts) {
    out.parts = {};
    for (const [id, p] of Object.entries(f.parts) as [PartId, Pose][]) out.parts[id] = pose(p);
  }
  return out;
}
