import { quatAxisAngle, quatMul } from './math';
import type { Quat } from './types';

const rad = (deg: number) => (deg * Math.PI) / 180;

// lage des geräts aus den winkeln des lagesensors in eine kameradrehung, die rückkamera blickt aus dem gerät
export function deviceQuaternion(alphaDeg: number, betaDeg: number, gammaDeg: number, screenAngleDeg = 0): Quat {
  // reihenfolge y (alpha), x (beta), z (minus gamma)
  let q = quatMul(quatMul(quatAxisAngle([0, 1, 0], rad(alphaDeg)), quatAxisAngle([1, 0, 0], rad(betaDeg))), quatAxisAngle([0, 0, 1], -rad(gammaDeg)));
  // gerät steht aufrecht, wenn die kamera nach vorn schaut
  q = quatMul(q, quatAxisAngle([1, 0, 0], -Math.PI / 2));
  return quatMul(q, quatAxisAngle([0, 0, 1], -rad(screenAngleDeg)));
}
