// erzeugt die vorbereitete beispielaufnahme des meisters (kopf, hände, bauteile, sprache)
// ausführen mit: npm run sample
import { mkdirSync, writeFileSync } from 'node:fs';
import { pinchTips, synthTips } from '../src/lib/hand';
import { quatAxisAngle, quatLookDir, quatMul, smooth, vadd, vnorm, vscale, vsub } from '../src/lib/math';
import { roundFrame } from '../src/lib/recordingSession';
import type { HandSample, HandSide, SessionFrame, SessionMarker, SessionRecording, VoiceSegment } from '../src/lib/recordingSession';
import type { Lang, PartId, Quat, Vec3 } from '../src/lib/types';

const RATE = 15;
const END_S = 27.5;

type Key<T> = [number, T];

// weiche übergänge zwischen schlüsselwerten, vor dem ersten und nach dem letzten gilt der erste und letzte
function track<T extends number | Vec3>(keys: Key<T>[]): (t: number) => T {
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const [t1, v1] = keys[i];
      const [t0, v0] = keys[i - 1];
      if (t <= t1) {
        const k = smooth((t - t0) / (t1 - t0));
        if (typeof v0 === 'number') return (v0 + ((v1 as number) - v0) * k) as T;
        const a = v0 as Vec3;
        const b = v1 as Vec3;
        return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k] as T;
      }
    }
    return keys[keys.length - 1][1];
  };
}

const HINGE: Vec3 = [0.33, 1.4, -0.05];
const HANDLE_LOCAL: Vec3 = [0, -0.12, 0.575];
const OPEN_RAD = (-75 * Math.PI) / 180;

// haube öffnet in 8,3 bis 9,6 s und schließt in 24,2 bis 25,5 s
const guardAngle = track<number>([
  [8.3, 0],
  [9.6, OPEN_RAD],
  [24.2, OPEN_RAD],
  [25.5, 0],
]);
const handlePos = (rad: number): Vec3 => {
  const [, y, z] = HANDLE_LOCAL;
  return [HINGE[0], HINGE[1] + y * Math.cos(rad) - z * Math.sin(rad), HINGE[2] + y * Math.sin(rad) + z * Math.cos(rad)];
};

const head = track<Vec3>([
  [0, [0.48, 1.62, 0.95]],
  [1.2, [0.2, 1.62, 0.9]],
  [2.8, [-0.65, 1.62, 0.85]],
  [5.8, [-0.65, 1.62, 0.85]],
  [7.2, [0.25, 1.6, 1.0]],
  [10.0, [0.25, 1.6, 1.0]],
  [10.9, [0.5, 1.58, 0.75]],
  [23, [0.5, 1.58, 0.75]],
  [23.6, [0.25, 1.6, 1.0]],
]);
const focus = track<Vec3>([
  [0, [0.4, 1.2, 0]],
  [1.5, [-0.9, 1.0, 0.2]],
  [6, [-0.9, 1.0, 0.2]],
  [7.2, [0.33, 1.4, 0.4]],
  [11.5, [0.33, 1.4, 0.4]],
  [12.3, [0.58, 1.1, 0.15]],
  [23, [0.58, 1.1, 0.15]],
  [23.6, [0.33, 1.6, 0.3]],
]);

const SWITCH: Vec3 = [-0.88, 1.02, 0.3];
const LENS: Vec3 = [0.515, 1.1, 0.15];

// zeigepunkt der rechten hand: wohin die finger greifen
const rightPoint = (t: number): Vec3 => {
  if (t >= 8.3 && t < 9.6) return handlePos(guardAngle(t));
  if (t >= 9.6 && t < 10.1) return handlePos(OPEN_RAD);
  if (t >= 24.0 && t < 25.8) return handlePos(guardAngle(t));
  const base = track<Vec3>([
    [0, [0.62, 0.95, 0.85]],
    [1.6, [0.1, 1.05, 0.7]],
    [3.0, SWITCH],
    [4.6, SWITCH],
    [5.4, [-0.2, 1.0, 0.7]],
    [6.6, [0.3, 0.95, 0.9]],
    [8.2, handlePos(0)],
    [10.1, handlePos(OPEN_RAD)],
    [10.8, [0.5, 1.25, 0.8]],
    [12.6, [0.5, 1.25, 0.8]],
    [13.0, LENS],
    [16.6, LENS],
    [17.6, [0.5, 1.2, 0.6]],
    [19.9, [0.5, 1.2, 0.6]],
    [20.3, [0.66, 1.1, 0.15]],
    [21.6, [0.66, 1.42, 0.15]],
    [22.4, [0.5, 1.2, 0.6]],
    [23.9, handlePos(OPEN_RAD)],
    [25.8, handlePos(0)],
    [26.8, [0.62, 0.95, 0.85]],
  ])(t);
  // beim wischen kleine kreise um die linse
  if (t >= 13.3 && t < 16.4) {
    const a = (t - 13.3) * 7;
    return vadd(base, [0, Math.sin(a) * 0.014, Math.cos(a) * 0.014]);
  }
  return base;
};

const leftPoint = track<Vec3>([
  [0, [-0.3, 0.9, 0.9]],
  [12.0, [-0.3, 0.9, 0.9]],
  [12.6, [0.62, 1.15, 0.1]],
  [17.0, [0.62, 1.15, 0.1]],
  [17.8, [-0.3, 0.9, 0.9]],
]);

const rightGrab = track<number>([
  [3.0, 0], [3.3, 0.8], [4.6, 0.8], [4.9, 0],
  [8.0, 0], [8.3, 0.9], [9.8, 0.9], [10.1, 0],
  [20.0, 0], [20.3, 0.7], [21.9, 0.7], [22.2, 0],
  [23.8, 0], [24.1, 0.9], [25.7, 0.9], [26.0, 0],
]);
const rightPinch = track<number>([
  [12.3, 0], [13.0, 1], [16.6, 1], [17.0, 0],
]);
const leftGrab = track<number>([
  [12.3, 0], [12.7, 0.7], [17.0, 0.7], [17.4, 0],
]);
const roll = track<number>([
  [3.2, 0], [4.0, -1.4], [4.6, -1.4], [5.0, 0],
]);

function hand(side: HandSide, point: Vec3, shoulder: Vec3, grab: number, pinch: number, rollRad: number): HandSample {
  // handgelenk liegt hinter dem zeigepunkt, auf der linie von der schulter
  const dir = vnorm(vsub(point, shoulder));
  const wrist = vsub(point, vscale(dir, 0.13));
  const look = quatLookDir(dir, [0, 1, 0]);
  const q: Quat = rollRad === 0 ? look : quatMul(look, quatAxisAngle([0, 0, 1], rollRad));
  const closed = pinch > 0 ? Math.max(grab, 0.8 * pinch) : grab;
  return { p: wrist, q, tips: pinch > 0 ? pinchTips(pinch, side) : synthTips(grab, side), grab: closed };
}

const frames: SessionFrame[] = [];
const dtMs = 1000 / RATE;
for (let ms = 0; ms <= END_S * 1000; ms += dtMs) {
  const t = ms / 1000;
  const h = head(t);
  const f = focus(t);
  const frame: SessionFrame = {
    t: ms,
    head: { position: h, rotation: quatLookDir(vsub(f, h)) },
    right: hand('right', rightPoint(t), vadd(h, [0.2, -0.25, 0]), rightGrab(t), rightPinch(t), roll(t)),
    left: hand('left', leftPoint(t), vadd(h, [-0.2, -0.25, 0]), leftGrab(t), 0, 0),
  };
  const moving = (t >= 8.3 && t <= 9.7) || (t >= 24.2 && t <= 25.6);
  if (moving || Math.abs(t - 9.7) < 0.04 || Math.abs(t - 25.6) < 0.04) {
    frame.parts = { guard: { position: HINGE, rotation: quatAxisAngle([1, 0, 0], guardAngle(t)) } };
  }
  // sensor wird beim kabelcheck kurz nach vorn gezogen
  if (t >= 20.4 && t <= 22.0) {
    const k = Math.sin(((t - 20.4) / 1.6) * Math.PI);
    frame.parts = { ...frame.parts, photo_sensor: { position: [0.58, 1.1, 0.15 + 0.12 * k], rotation: [0, 0, 0, 1] } };
  }
  frames.push(roundFrame(frame));
}

const grabMarker = (t: number, hand: HandSide, part: PartId): SessionMarker => ({ t: t * 1000, kind: 'grab', hand, part });
const releaseMarker = (t: number, hand: HandSide, part: PartId): SessionMarker => ({ t: t * 1000, kind: 'release', hand, part });
const markers: SessionMarker[] = [
  grabMarker(3.3, 'right', 'cabinet'),
  releaseMarker(4.7, 'right', 'cabinet'),
  grabMarker(8.3, 'right', 'guard'),
  releaseMarker(9.9, 'right', 'guard'),
  grabMarker(12.7, 'left', 'photo_sensor'),
  grabMarker(13.0, 'right', 'photo_sensor'),
  releaseMarker(16.7, 'right', 'photo_sensor'),
  releaseMarker(17.2, 'left', 'photo_sensor'),
  grabMarker(20.3, 'right', 'photo_sensor'),
  releaseMarker(22.0, 'right', 'photo_sensor'),
  grabMarker(24.1, 'right', 'guard'),
  releaseMarker(25.8, 'right', 'guard'),
];

// vorbereitete sprachspur in drei sprachen, die übersetzungen sind simuliert und nicht geprüft
// PRÜFUNG OFFEN: die indonesischen sätze sind noch nicht von Telkom geprüft
const say = (t0: number, t1: number, de: string, en: string, id: string): VoiceSegment => ({
  t0: t0 * 1000,
  t1: t1 * 1000,
  text: { de, en, id },
  spoken: 'de' as Lang,
  simulated: true,
});
const voice: VoiceSegment[] = [
  say(0.6, 3.2, 'Hallo Rina. Ich sehe E-204. Zuerst sichern wir die Maschine.', 'Hello Rina. I see E-204. First we secure the machine.', 'Halo Rina. Saya lihat E-204. Pertama kita amankan mesinnya.'),
  say(3.6, 5.8, 'Hauptschalter aus und mit dem eigenen Schloss sichern.', 'Switch off the main switch and lock it with your own padlock.', 'Matikan sakelar utama dan kunci dengan gembok Anda sendiri.'),
  say(6.3, 6.7, 'Weiter.', 'Next.', 'Lanjut.'),
  say(7.2, 9.8, 'Jetzt die Schutzhaube anheben, bis sie offen bleibt.', 'Now lift the guard hood until it stays open.', 'Sekarang angkat tutup pelindung sampai tetap terbuka.'),
  say(12.3, 16.6, 'Das ist die Lichtschranke. Linse vorsichtig abwischen und trocknen. Feuchtigkeit ist die häufigste Ursache.', 'This is the light barrier. Wipe the lens gently and dry it. Moisture is the most common cause.', 'Ini sensor fotoelektrik. Usap lensa dengan lembut dan keringkan. Kelembapan adalah penyebab yang paling sering.'),
  say(19.0, 19.4, 'Weiter.', 'Next.', 'Lanjut.'),
  say(19.9, 22.5, 'Kabel und Stecker prüfen: sitzt alles fest?', 'Check the cable and the plug: is everything tight?', 'Periksa kabel dan konektor: apakah semuanya terpasang kuat?'),
  say(22.7, 23.1, 'Weiter.', 'Next.', 'Lanjut.'),
  say(23.5, 26.8, 'Haube schließen, Schloss entfernen, Testlauf starten.', 'Close the hood, remove the lock, start a test run.', 'Tutup pelindung, lepas gembok, mulai uji coba.'),
];

const session: SessionRecording = {
  formatVersion: 1,
  id: 'sample-e204',
  machineId: 'vm-200',
  errorCode: 'E-204',
  source: 'sample',
  createdAt: '2026-11-15T00:00:00.000Z',
  durationMs: END_S * 1000,
  frames,
  markers,
  voice,
};

mkdirSync('src/data', { recursive: true });
writeFileSync('src/data/sample-session.json', JSON.stringify(session));
console.log(`beispielaufnahme geschrieben: ${frames.length} bilder`);
