import type { Pose, Quat, Vec3 } from './types';

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export const IDENTITY_Q: Quat = [0, 0, 0, 1];

export const vadd = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const vsub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vscale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const vlen = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const vdist = (a: Vec3, b: Vec3): number => vlen(vsub(a, b));
export const vcross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const vnorm = (a: Vec3): Vec3 => {
  const l = vlen(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function lerpVec(a: Vec3, b: Vec3, k: number): Vec3 {
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

// kugelförmige interpolation zweier quaternionen
export function slerp(a: Quat, b: Quat, k: number): Quat {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const bb: Quat = [...b];
  if (dot < 0) {
    dot = -dot;
    for (let i = 0; i < 4; i++) bb[i] = -bb[i];
  }
  if (dot > 0.9995) {
    // fast gleich: linear mischen und normieren
    const q = a.map((v, i) => lerp(v, bb[i], k));
    const len = Math.hypot(...q) || 1;
    return q.map((v) => v / len) as Quat;
  }
  const theta = Math.acos(dot);
  const s = Math.sin(theta);
  const wa = Math.sin((1 - k) * theta) / s;
  const wb = Math.sin(k * theta) / s;
  return a.map((v, i) => v * wa + bb[i] * wb) as Quat;
}

export function lerpPose(a: Pose, b: Pose, k: number): Pose {
  return { position: lerpVec(a.position, b.position, k), rotation: slerp(a.rotation, b.rotation, k) };
}

// dreht einen vektor mit einem quaternion
export function rotate(q: Quat, v: Vec3): Vec3 {
  const [x, y, z, w] = q;
  const [vx, vy, vz] = v;
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
}

export function quatAxisAngle(axis: Vec3, rad: number): Quat {
  const n = vnorm(axis);
  const s = Math.sin(rad / 2);
  return [n[0] * s, n[1] * s, n[2] * s, Math.cos(rad / 2)];
}

export function quatMul(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

export function quatInverse(q: Quat): Quat {
  return [-q[0], -q[1], -q[2], q[3]];
}

// quaternion, dessen lokale -z-achse in die richtung dir zeigt, y bleibt möglichst oben
export function quatLookDir(dir: Vec3, up: Vec3 = [0, 1, 0]): Quat {
  const z = vnorm([-dir[0], -dir[1], -dir[2]]);
  let x = vcross(up, z);
  if (vlen(x) < 1e-6) x = [1, 0, 0];
  x = vnorm(x);
  const y = vcross(z, x);
  // drehmatrix mit den spalten x, y, z in ein quaternion umrechnen
  const m00 = x[0], m01 = y[0], m02 = z[0];
  const m10 = x[1], m11 = y[1], m12 = z[1];
  const m20 = x[2], m21 = y[2], m22 = z[2];
  const tr = m00 + m11 + m22;
  let q: Quat;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s];
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  return q;
}

// weiche überblendung zwischen null und eins
export const smooth = (k: number): number => {
  const c = Math.max(0, Math.min(1, k));
  return c * c * (3 - 2 * c);
};
