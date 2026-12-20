import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Vector3 } from 'three';
import type { Phase } from '../lib/demo';

type Vec = [number, number, number];
interface View {
  pos: Vec;
  target: Vec;
}

const FAR: View = { pos: [8.5, 4.2, 10], target: [0.6, 1.4, 0] };
const VIEWS: Record<Phase, View> = {
  running: { pos: [3.7, 2.4, 5.8], target: [0.6, 1.2, 0.1] },
  fault: { pos: [2.9, 2, 4], target: [0.5, 1.3, 0.1] },
  partner: { pos: [2.6, 1.8, 3.4], target: [0.5, 1.25, 0.2] },
  call: { pos: [2.1, 1.55, 2.5], target: [0.4, 1.2, 0.3] },
  published: { pos: [2.1, 1.55, 2.5], target: [0.4, 1.2, 0.3] },
  resolved: { pos: [3.7, 2.4, 5.8], target: [0.6, 1.2, 0.1] },
};

const INTRO_SECONDS = 7;
const ease = (k: number) => k * k * (3 - 2 * k);

// ruhige kamerafahrt zum start, danach folgt die kamera der phase der demo
export function StageCamera({ phase }: { phase: Phase }) {
  const camera = useThree((s) => s.camera);
  const clock = useRef(0);
  const pos = useRef(new Vector3(...FAR.pos));
  const target = useRef(new Vector3(...FAR.target));
  const wantPos = useRef(new Vector3());
  const wantTarget = useRef(new Vector3());

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.2);
    clock.current += dt;
    const base = VIEWS[phase];
    const k = ease(Math.min(1, clock.current / INTRO_SECONDS));
    // am anfang von weit nach nah, danach die ansicht der phase mit leichtem schwanken
    wantPos.current.set(
      FAR.pos[0] + (base.pos[0] - FAR.pos[0]) * k + Math.sin(clock.current * 0.15) * 0.25 * k,
      FAR.pos[1] + (base.pos[1] - FAR.pos[1]) * k,
      FAR.pos[2] + (base.pos[2] - FAR.pos[2]) * k,
    );
    wantTarget.current.set(
      FAR.target[0] + (base.target[0] - FAR.target[0]) * k,
      FAR.target[1] + (base.target[1] - FAR.target[1]) * k,
      FAR.target[2] + (base.target[2] - FAR.target[2]) * k,
    );
    const f = 1 - Math.exp(-dt * 1.4);
    pos.current.lerp(wantPos.current, f);
    target.current.lerp(wantTarget.current, f);
    camera.position.copy(pos.current);
    camera.lookAt(target.current);
  });
  return null;
}
