import { useEffect, useRef } from 'react';
import type { MutableRefObject, ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Group, Vector3 } from 'three';
import type { Quat } from '../lib/types';

export type ViewMode = 'webxr' | 'camera' | 'plain';

const MACHINE_SCALE = 0.22;
const DISTANCE_M = 0.9;
const DROP_M = 0.45;
const Y_AXIS = new Vector3(0, 1, 0);

interface Props {
  mode: ViewMode;
  // jedes erhöhen stellt die maschine neu vor den blick
  placeToken: number;
  // lage des geräts, nur im kameramodus
  orientation: MutableRefObject<Quat | null>;
  children: ReactNode;
}

// stellt die maschine verkleinert vor die kamera, als stünde sie auf dem tisch
export function ArRig({ mode, placeToken, orientation, children }: Props) {
  const group = useRef<Group>(null);
  const camera = useThree((s) => s.camera);
  const pending = useRef(true);

  useEffect(() => {
    pending.current = true;
  }, [mode, placeToken]);

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    if (mode === 'plain') {
      g.position.set(0, 0, 0);
      g.rotation.set(0, 0, 0);
      g.scale.setScalar(1);
      return;
    }
    // im kameramodus gibt der lagesensor die blickrichtung vor
    if (mode === 'camera' && orientation.current) camera.quaternion.set(...orientation.current);
    if (!pending.current) return;
    const forward = new Vector3();
    camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 1e-4) forward.set(0, 0, -1);
    forward.normalize();
    const pos = camera.getWorldPosition(new Vector3()).addScaledVector(forward, DISTANCE_M);
    pos.y -= DROP_M;
    // die vorderseite der maschine zeigt zum betrachter
    const yaw = Math.atan2(-forward.x, -forward.z);
    // die maschine ist um die mitte der szene versetzt, das gleicht die position aus
    const offset = new Vector3(0.5 * MACHINE_SCALE, 0, 0).applyAxisAngle(Y_AXIS, yaw);
    g.rotation.set(0, yaw, 0);
    g.scale.setScalar(MACHINE_SCALE);
    g.position.copy(pos).sub(offset);
    pending.current = false;
  });

  return <group ref={group}>{children}</group>;
}
