import { lerpVec, slerp } from './math';
import { TOLERANCE, distance } from './training';
import type { Tolerance } from './training';
import type { Pose } from './types';

// vr-testmodus für die jury unter /uji: feste aufgabe, nachsichtiger beim ablegen, mit laufen und drehen.
// das normale training (/training, TOLERANCE in lib/training.ts) bleibt davon unberührt. reine logik ohne three.js

export const UJI_MACHINE = 'bs-1';
// antriebsriemen wechseln, kategorie b, 9 schritte mit lockout
export const UJI_GUIDE = 'bs-1-belt';

// ablegen zählt in diesem umkreis, danach fliegt das teil an seinen platz
export const UJI_TOLERANCE: Tolerance = { distance: 0.25, angle: 60 };
// greifen ohne strahltreffer: so nah muss der controller am teil sein, in metern
export const UJI_REACH = 0.45;
// der strahl darf das gesuchte teil um so viel verfehlen, in metern
export const UJI_AIM_ASSIST = 0.08;
// start: so weit vor dem netzstecker, in metern
export const UJI_STAND = 1.2;

export const toleranceFor = (uji: boolean): Tolerance => (uji ? UJI_TOLERANCE : TOLERANCE);

// ---- einrasten: das losgelassene teil fliegt sanft in die ziellage ----

export const SNAP_MS = 350;

// weich auslaufend: schnell los, langsam ankommen
export const easeOut = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;

export function snapPose(from: Pose, to: Pose, k: number): Pose {
  const e = easeOut(k);
  return { position: lerpVec(from.position, to.position, e), rotation: slerp(from.rotation, to.rotation, e) };
}

// beim verschieben dreht sich das teil auf dem weg zum ziel mit, wie mit der maus am bildschirm.
// so muss niemand das handgelenk verdrehen, die lage stimmt am ziel von selbst
export function carryRotation(start: Pose, target: Pose, at: Pose['position']): Pose['rotation'] {
  const whole = distance(start.position, target.position) || 1;
  const rest = Math.min(1, distance(at, target.position) / whole);
  return slerp(start.rotation, target.rotation, 1 - rest);
}

// ---- laufen und drehen mit den sticks ----

// gemächlich, gegen übelkeit
export const WALK_SPEED = 0.9;
export const DEADZONE = 0.2;
export const SNAP_TURN_DEG = 30;
// drehen erst ab diesem ausschlag, erneut erst nach dem zurückfedern unter RELEASE
const TURN_AT = 0.7;
const TURN_RELEASE = 0.3;

// weg der person in einem bild, in den koordinaten des raums. yaw: blickrichtung des kopfes (0 = nach -z).
// stick nach vorn (y < 0) läuft in blickrichtung, zur seite seitwärts
export function walkStep(x: number, y: number, yaw: number, dt: number, speed = WALK_SPEED): [number, number] {
  const mag = Math.hypot(x, y);
  if (mag < DEADZONE) return [0, 0];
  // sanfter anlauf hinter der totzone, höchstens volle geschwindigkeit
  const k = (Math.min(1, (mag - DEADZONE) / (1 - DEADZONE)) * speed * dt) / mag;
  const forward = -y * k;
  const side = x * k;
  return [-Math.sin(yaw) * forward + Math.cos(yaw) * side, -Math.cos(yaw) * forward - Math.sin(yaw) * side];
}

// schrittweises drehen: ein ausschlag gibt genau einen schritt, gedreht wird die person (+1 rechts, -1 links)
export function snapTurn(armed: boolean, x: number): { armed: boolean; turn: -1 | 0 | 1 } {
  if (armed && Math.abs(x) >= TURN_AT) return { armed: false, turn: x > 0 ? 1 : -1 };
  if (!armed && Math.abs(x) < TURN_RELEASE) return { armed: true, turn: 0 };
  return { armed, turn: 0 };
}

// die welt bewegt sich statt der person: so bleiben die controller in den koordinaten des raums,
// greifen, strahl und tafel rechnen weiter wie bisher. lage der welt als verschiebung (x, z) und drehung um die senkrechte
export interface WorldShift {
  x: number;
  z: number;
  yaw: number;
}

export const NO_SHIFT: WorldShift = { x: 0, z: 0, yaw: 0 };

// die person geht um (dx, dz): die welt geht umgekehrt
export const walkWorld = (w: WorldShift, dx: number, dz: number): WorldShift => ({ ...w, x: w.x - dx, z: w.z - dz });

// halle der werkstatt in den koordinaten der maschine (wie TrainingAids.Workshop): mitte und halbe breite.
// laufen endet einen halben meter vor der wand, durch wände gehen verwirrt im headset
export const ROOM = { cx: 0.5, cz: 0.6, half: 6, margin: 0.5 } as const;

export const insideRoom = (x: number, z: number, room = ROOM): boolean =>
  Math.abs(x - room.cx) <= room.half - room.margin && Math.abs(z - room.cz) <= room.half - room.margin;

// welcher schritt ist erlaubt: ganz, nur längs einer achse (an der wand entlang gleiten) oder keiner.
// wer schon draußen steht (echter raum größer als die halle), darf sich frei bewegen
export function allowedStep(dx: number, dz: number, ok: (dx: number, dz: number) => boolean, okNow: boolean): [number, number] {
  if (!okNow || ok(dx, dz)) return [dx, dz];
  if (dx && ok(dx, 0)) return [dx, 0];
  if (dz && ok(0, dz)) return [0, dz];
  return [0, 0];
}

// die person dreht sich um den kopf (hx, hz): die welt dreht sich umgekehrt um denselben punkt. turn +1 heißt nach rechts
export function turnWorld(w: WorldShift, hx: number, hz: number, turn: -1 | 1, degrees = SNAP_TURN_DEG): WorldShift {
  // rechts drehen heißt im uhrzeigersinn von oben, die welt dreht dann gegen den uhrzeigersinn (positiver winkel)
  const a = (turn * degrees * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const px = w.x - hx;
  const pz = w.z - hz;
  // drehung um +y: x' = x cos + z sin, z' = -x sin + z cos
  return { x: hx + px * c + pz * s, z: hz - px * s + pz * c, yaw: w.yaw + a };
}

// ---- ablauf je person: begrüßung, lauf, ergebnis, nächste person ----

export interface UjiSession {
  phase: 'welcome' | 'run' | 'result';
  // griffe in den gefahrenbereich im laufenden lauf
  hazards: number;
  // zählt die personen: jede erhöhung stellt die szene auf den start (laufen, ausrichten, teile)
  reset: number;
}

export type UjiEvent = { type: 'begin' } | { type: 'hazard' } | { type: 'finish' } | { type: 'next' };

export const NEW_SESSION: UjiSession = { phase: 'welcome', hazards: 0, reset: 0 };

export function ujiSession(s: UjiSession, e: UjiEvent): UjiSession {
  switch (e.type) {
    case 'begin':
      return s.phase === 'welcome' ? { ...s, phase: 'run', hazards: 0 } : s;
    // nur im lauf: in der begrüßung darf man sich umsehen, ohne dass es zählt
    case 'hazard':
      return s.phase === 'run' ? { ...s, hazards: s.hazards + 1 } : s;
    case 'finish':
      return s.phase === 'run' ? { ...s, phase: 'result' } : s;
    // nächste person, auch mitten im lauf: alles zurück auf die begrüßung
    case 'next':
      return { phase: 'welcome', hazards: 0, reset: s.reset + 1 };
  }
}
