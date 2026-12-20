import type { FingerTips, HandSample, HandSide } from './recordingSession';
import { rotate, vadd, vlen, vsub } from './math';
import type { Vec3 } from './types';

// einfaches handmodell im koordinatensystem des handgelenks: fingerrichtung ist -z, oben ist +y
// die werte gelten für die rechte hand, die linke wird an der x-achse gespiegelt
interface Finger {
  base: Vec3;
  length: number;
  radius: number;
}

export const FINGERS: Finger[] = [
  { base: [-0.04, -0.005, -0.03], length: 0.06, radius: 0.011 },
  { base: [-0.03, 0, -0.09], length: 0.08, radius: 0.009 },
  { base: [-0.01, 0, -0.095], length: 0.088, radius: 0.0095 },
  { base: [0.01, 0, -0.09], length: 0.08, radius: 0.009 },
  { base: [0.028, 0, -0.082], length: 0.065, radius: 0.008 },
];

export const PALM = { size: [0.085, 0.022, 0.09] as Vec3, center: [0, 0, -0.05] as Vec3 };

const mirror = (v: Vec3, side: HandSide): Vec3 => (side === 'left' ? [-v[0], v[1], v[2]] : v);

// fingerspitzen für offene und geschlossene hand, grab von null bis eins
export function synthTips(grab: number, side: HandSide = 'right'): FingerTips {
  const g = Math.max(0, Math.min(1, grab));
  return FINGERS.map((f, i) => {
    const open: Vec3 = i === 0 ? [f.base[0] - f.length * 0.5, f.base[1], f.base[2] - f.length * 0.85] : [f.base[0], f.base[1], f.base[2] - f.length];
    const closed: Vec3 =
      i === 0 ? [f.base[0] + 0.045, f.base[1] - 0.012, f.base[2] - 0.045] : [f.base[0], f.base[1] - 0.042, f.base[2] - 0.012];
    const tip: Vec3 = [open[0] + (closed[0] - open[0]) * g, open[1] + (closed[1] - open[1]) * g, open[2] + (closed[2] - open[2]) * g];
    return mirror(tip, side);
  }) as FingerTips;
}

// daumen und zeigefinger treffen sich, die übrigen finger bleiben locker gebogen
export function pinchTips(amount: number, side: HandSide = 'right'): FingerTips {
  const a = Math.max(0, Math.min(1, amount));
  const tips = synthTips(0.35, side);
  const index = tips[1];
  const thumb = tips[0];
  tips[0] = [thumb[0] + (index[0] - thumb[0]) * a, thumb[1] + (index[1] - thumb[1]) * a, thumb[2] + (index[2] - thumb[2]) * a];
  return tips;
}

export interface Segment {
  a: Vec3;
  b: Vec3;
  radius: number;
}

// finger als zwei stücke mit knick, je kürzer der finger, desto stärker der knick
export function handSegments(hand: HandSample, side: HandSide): Segment[] {
  const out: Segment[] = [];
  FINGERS.forEach((f, i) => {
    const base = mirror(f.base, side);
    const tip = hand.tips[i];
    const reach = vlen(vsub(tip, base)) / f.length;
    const curl = Math.max(0, 1 - reach);
    const midLine: Vec3 = [(base[0] + tip[0]) / 2, (base[1] + tip[1]) / 2, (base[2] + tip[2]) / 2];
    const mid: Vec3 = [midLine[0], midLine[1] - curl * 0.03, midLine[2]];
    out.push({ a: base, b: mid, radius: f.radius }, { a: mid, b: tip, radius: f.radius * 0.9 });
  });
  return out;
}

// position einer fingerspitze in szenenkoordinaten
export function tipWorld(hand: HandSample, index: number): Vec3 {
  return vadd(hand.p, rotate(hand.q, hand.tips[index]));
}
