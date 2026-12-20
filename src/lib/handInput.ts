import { rotate, vadd, vdist, vnorm, vscale, vsub, quatLookDir } from './math';
import { synthTips } from './hand';
import type { FingerTips, HandSample, HandSide } from './recordingSession';
import type { Vec3 } from './types';

// pinch: daumenspitze und zeigefingerspitze nah beieinander ergibt eins
export function pinchAmount(tips: FingerTips): number {
  const d = vdist(tips[0], tips[1]);
  return Math.max(0, Math.min(1, (0.08 - d) / 0.06));
}

// punkt, mit dem die hand greift: ein stück vor dem handgelenk
export const gripPoint = (hand: HandSample): Vec3 => vadd(hand.p, rotate(hand.q, [0, 0, -0.1]));

// virtuelle hand für den desktop-modus: zeigt mit dem handgelenk von der schulter zum zielpunkt
export function pointerHand(target: Vec3, shoulder: Vec3, grab: number, side: HandSide = 'right'): HandSample {
  const dir = vnorm(vsub(target, shoulder));
  const wrist = vsub(target, vscale(dir, 0.1));
  return { p: wrist, q: quatLookDir(dir), tips: synthTips(grab, side), grab };
}
