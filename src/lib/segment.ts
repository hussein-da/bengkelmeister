import { ERROR_CODES } from '../data/errors';
import { BUILTIN_INSTRUCTIONS } from '../data/instructions';
import { LOCKOUT_CONTENT, withLockout } from '../data/lockout';
import { HOME_POSES, CAMERA_FOR_PART, CAMERA_OVERVIEW } from '../data/parts';
import { nearestPart } from './anchors';
import { thinTransforms } from './instruction';
import type { Instruction, Step, Transform } from './instruction';
import { withoutDimensions } from './knowhow';
import { vdist } from './math';
import { tipWorld } from './hand';
import { samplePartPoses } from './recordingSession';
import type { GhostFrame, SessionFrame, SessionRecording, VoiceSegment } from './recordingSession';
import type { L10n, PartId, Vec3, VmPartId } from './types';

export interface SegmentOptions {
  // pause ohne bewegung, ab der ein neuer schritt beginnt
  pauseMs: number;
  // kürzere schritte werden verworfen oder angehängt
  minStepMs: number;
  // handgeschwindigkeit in metern pro sekunde, unter der die hand als ruhig gilt
  restSpeed: number;
}

export const DEFAULT_SEGMENT: SegmentOptions = { pauseMs: 1200, minStepMs: 1500, restSpeed: 0.12 };

export interface Segment {
  t0: number;
  t1: number;
  // bauteil, das gegriffen oder berührt wurde
  part: PartId | null;
  text: L10n | null;
  simulated: boolean;
  reason: 'start' | 'voice' | 'marker' | 'pause';
}

const COMMAND = /^\s*(weiter|next|lanjut)\s*[.!]?\s*$/i;

export const isCommand = (v: VoiceSegment): boolean => Object.values(v.text).some((t) => COMMAND.test(t));

interface Activity {
  t: number;
  active: boolean;
  grabbing: boolean;
}

// pro bild: bewegt sich eine hand oder wird gegriffen
function activity(frames: SessionFrame[], opts: SegmentOptions): Activity[] {
  const out: Activity[] = [];
  frames.forEach((f, i) => {
    const prev = frames[i - 1];
    let speed = 0;
    if (prev && f.t > prev.t) {
      for (const side of ['left', 'right'] as const) {
        const a = prev[side];
        const b = f[side];
        if (a && b) speed = Math.max(speed, vdist(a.p, b.p) / ((f.t - prev.t) / 1000));
      }
    }
    const grabbing = (f.left?.grab ?? 0) > 0.6 || (f.right?.grab ?? 0) > 0.6;
    out.push({ t: f.t, active: speed > opts.restSpeed || grabbing, grabbing });
  });
  return out;
}

// zeitpunkte, an denen ein neuer schritt beginnt
function boundaries(rec: SessionRecording, acts: Activity[], opts: SegmentOptions): { t: number; reason: Segment['reason'] }[] {
  const out: { t: number; reason: Segment['reason'] }[] = [];
  for (const v of rec.voice) if (isCommand(v)) out.push({ t: v.t0, reason: 'voice' });
  for (const m of rec.markers) if (m.kind === 'next') out.push({ t: m.t, reason: 'marker' });
  // ruhephasen ohne greifen, nachdem vorher etwas passiert ist
  let seenActivity = false;
  let idleStart: number | null = null;
  for (let i = 0; i < acts.length; i++) {
    const a = acts[i];
    if (a.active) {
      if (idleStart !== null && seenActivity && a.t - idleStart >= opts.pauseMs) out.push({ t: idleStart, reason: 'pause' });
      seenActivity = true;
      idleStart = null;
    } else if (idleStart === null) idleStart = a.t;
  }
  return out.sort((a, b) => a.t - b.t);
}

// teilt eine aufnahme in schritte: sprachkommando, marke "weiter" oder pause ohne bewegung
export function segmentSession(rec: SessionRecording, options: Partial<SegmentOptions> = {}): Segment[] {
  const opts = { ...DEFAULT_SEGMENT, ...options };
  const acts = activity(rec.frames, opts);
  const end = Math.max(rec.durationMs, rec.frames[rec.frames.length - 1]?.t ?? 0);

  // zu nahe zeitpunkte zusammenfassen
  const cuts: { t: number; reason: Segment['reason'] }[] = [{ t: 0, reason: 'start' }];
  for (const b of boundaries(rec, acts, opts)) {
    const last = cuts[cuts.length - 1];
    if (b.t - last.t >= opts.minStepMs && end - b.t >= opts.minStepMs / 2) cuts.push(b);
    // ein sprachkommando kurz nach einer pause ersetzt die pause
    else if (b.reason === 'voice' && last.reason === 'pause') cuts[cuts.length - 1] = b;
  }

  const speech = rec.voice.filter((v) => !isCommand(v));
  const segments: Segment[] = [];
  cuts.forEach((cut, i) => {
    const t1 = i + 1 < cuts.length ? cuts[i + 1].t : end;
    const inside = acts.filter((a) => a.t >= cut.t && a.t < t1);
    const talk = speech.filter((v) => v.t0 < t1 && v.t1 > cut.t);
    // schritte ohne bewegung und ohne sprache fallen weg
    if (!inside.some((a) => a.active) && talk.length === 0) return;
    // anfang auf die erste handlung zurückziehen
    const firstActive = inside.find((a) => a.active)?.t ?? cut.t;
    const firstTalk = talk.length ? Math.min(...talk.map((v) => v.t0)) : firstActive;
    const t0 = Math.max(cut.t, Math.min(firstActive, firstTalk) - 300);

    const grab = rec.markers.find((m) => m.kind === 'grab' && m.part && m.t >= cut.t && m.t < t1);
    let part: PartId | null = grab?.part ?? null;
    if (!part) {
      // kein greifen vermerkt: bauteil, dem die rechte zeigefingerspitze am nächsten kommt
      const tips: Vec3[] = [];
      for (const f of rec.frames) {
        if (f.t < t0 || f.t >= t1) continue;
        const h = f.right ?? f.left;
        if (h) tips.push(tipWorld(h, 1));
      }
      if (tips.length) {
        const mean = tips.reduce<Vec3>((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]).map((v) => v / tips.length) as Vec3;
        part = nearestPart(mean);
      }
    }
    const text = talk.length
      ? ({
          en: talk.map((v) => v.text.en).join(' '),
          id: talk.map((v) => v.text.id).join(' '),
          de: talk.map((v) => v.text.de).join(' '),
        } as L10n)
      : null;
    if (t1 - t0 < opts.minStepMs && !grab) return;
    segments.push({ t0, t1, part, text, simulated: talk.some((v) => v.simulated), reason: cut.reason });
  });
  return segments;
}

// PRÜFUNG OFFEN: die indonesischen texte sind noch nicht von Telkom geprüft
// nur die vm-200: aufnahmen der live-session entstehen an ihr
const ACTION: Record<VmPartId | 'none', L10n> = {
  cabinet: { en: 'Secure the machine', id: 'Amankan mesin', de: 'Maschine sichern' },
  guard: { en: 'Open or close the guard hood', id: 'Buka atau tutup pelindung', de: 'Schutzhaube öffnen oder schließen' },
  photo_sensor: { en: 'Work on the light barrier', id: 'Kerjakan sensor fotoelektrik', de: 'An der Lichtschranke arbeiten' },
  sealing_jaws: { en: 'Check the sealing jaws', id: 'Periksa rahang penyegel', de: 'Siegelbacken prüfen' },
  foil_roll: { en: 'Check the foil roll', id: 'Periksa gulungan film', de: 'Folienrolle prüfen' },
  conveyor: { en: 'Check the conveyor belt', id: 'Periksa ban berjalan', de: 'Förderband prüfen' },
  knife: { en: 'Work on the knife', id: 'Kerjakan pisau', de: 'Am Messer arbeiten' },
  knife_cover: { en: 'Remove or close the knife cover', id: 'Lepas atau tutup penutup pisau', de: 'Messerabdeckung abnehmen oder schließen' },
  heating_element: { en: 'Work on the heating element', id: 'Kerjakan elemen pemanas', de: 'Am Heizelement arbeiten' },
  none: { en: 'Follow the master’s hands', id: 'Ikuti tangan Meister', de: 'Den Händen des Meisters folgen' },
};

const FALLBACK_TEXT: L10n = {
  en: 'Watch the master’s hands and repeat the movement.',
  id: 'Perhatikan tangan Meister dan ulangi gerakannya.',
  de: 'Die Hände des Meisters ansehen und die Bewegung wiederholen.',
};

export interface BuildMeta {
  id: string;
  title: L10n;
  author: string;
  createdAt: string;
}

const handFrames = (frames: SessionFrame[], t0: number, t1: number): GhostFrame[] =>
  frames
    .filter((f) => f.t >= t0 && f.t <= t1)
    .map((f) => {
      const g: GhostFrame = { t: f.t - t0 };
      if (f.head) g.head = f.head;
      if (f.left) g.left = f.left;
      if (f.right) g.right = f.right;
      return g;
    });

// bewegungen der bauteile im schritt als transformationen, mit ausgangspose bei null
function partTransforms(frames: SessionFrame[], t0: number, t1: number): Transform[] {
  const moved = new Set<PartId>();
  for (const f of frames) if (f.t >= t0 && f.t <= t1 && f.parts) for (const id of Object.keys(f.parts)) moved.add(id as PartId);
  const out: Transform[] = [];
  for (const id of moved) {
    const start = samplePartPoses(frames, t0, HOME_POSES)[id];
    out.push({ t: 0, part: id, position: start.position, rotation: start.rotation });
    for (const f of frames) {
      const pose = f.parts?.[id];
      if (pose && f.t > t0 && f.t <= t1) out.push({ t: f.t - t0, part: id, position: pose.position, rotation: pose.rotation });
    }
  }
  return thinTransforms(out);
}

// regeln der aufgabe, zu der die störung gehört. unbekannte störungen gelten vorsichtig als c
function rulesFor(errorCode: string): Pick<Instruction, 'category' | 'requiredLevel' | 'redLine'> {
  const id = ERROR_CODES.find((e) => e.code === errorCode)?.instructionId;
  const task = BUILTIN_INSTRUCTIONS.find((i) => i.id === id);
  return task ? { category: task.category, requiredLevel: task.requiredLevel, redLine: task.redLine } : { category: 'C', requiredLevel: 3, redLine: false };
}

const clean = (text: L10n): L10n => ({ en: withoutDimensions(text.en), id: withoutDimensions(text.id), de: withoutDimensions(text.de) });

// hat der meister am schaltschrank begonnen, ist das der lockout, sonst kommt der standardschritt davor (nfr09)
function lockoutFirst(ins: Instruction): Instruction {
  const [first, ...rest] = ins.steps;
  if (first.part !== 'cabinet') return withLockout(ins);
  return { ...ins, steps: [{ ...first, title: LOCKOUT_CONTENT.title, safety: LOCKOUT_CONTENT.safety, lockout: true }, ...rest] };
}

// macht aus einer aufnahme eine anleitung, ohne dass jemand text schreiben muss
export function sessionToInstruction(rec: SessionRecording, meta: BuildMeta, options: Partial<SegmentOptions> = {}): Instruction {
  let segments = segmentSession(rec, options);
  if (segments.length === 0) {
    segments = [{ t0: 0, t1: Math.max(rec.durationMs, 1500), part: null, text: null, simulated: false, reason: 'start' }];
  }
  let simulated = false;
  const steps: Step[] = segments.map((s, i) => {
    const part = s.part ?? 'guard';
    const ghost = handFrames(rec.frames, s.t0, s.t1);
    simulated ||= s.simulated;
    // wenn keine sprache vorliegt, bleibt der text eine allgemeine anweisung
    const text = s.text ? clean(s.text) : FALLBACK_TEXT;
    return {
      id: `s${i + 1}`,
      title: ACTION[(s.part ?? 'none') as VmPartId | 'none'] ?? ACTION.none,
      text,
      part,
      camera: s.part ? CAMERA_FOR_PART[s.part] : CAMERA_OVERVIEW,
      durationMs: Math.round(s.t1 - s.t0),
      transforms: partTransforms(rec.frames, s.t0, s.t1),
      ghost,
    };
  });
  return lockoutFirst({
    formatVersion: 2,
    id: meta.id,
    machineId: rec.machineId,
    errorCode: rec.errorCode,
    ...rulesFor(rec.errorCode),
    title: meta.title,
    source: 'recorded',
    review: 'draft',
    author: meta.author,
    translationSimulated: true,
    placeholder: false,
    createdAt: meta.createdAt,
    steps,
  });
}
