import { useRef } from 'react';
import type { MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { HOME_POSES } from '../data/parts';
import type { Playback } from '../lib/playback';
import type { PartRegistry } from './Machine';
import { applyPoses } from './Stage';

// setzt die bauteile nach der aufnahme oder dem schritt, ohne abspielen zurück in die grundstellung
export function PlaybackRunner({ playbackRef, registry }: { playbackRef: MutableRefObject<Playback | null>; registry: PartRegistry }) {
  const had = useRef(false);
  useFrame(() => {
    const p = playbackRef.current;
    if (p) {
      applyPoses(registry, p.poses());
      had.current = true;
    } else if (had.current) {
      applyPoses(registry, HOME_POSES);
      had.current = false;
    }
  });
  return null;
}
