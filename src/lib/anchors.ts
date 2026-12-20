import { HOME_POSES } from '../data/parts';
import { vdist } from './math';
import { VM_PART_IDS as PART_IDS } from './types';
import type { VmPartId as PartId, Vec3 } from './types';

// ankerpunkte der bauteile in der szene, zum bestimmen des nächsten bauteils
export const ANCHORS: Record<PartId, Vec3> = {
  foil_roll: HOME_POSES.foil_roll.position,
  conveyor: [1.3, 0.45, 0.1],
  sealing_jaws: HOME_POSES.sealing_jaws.position,
  guard: [0.33, 0.95, 0.25],
  photo_sensor: HOME_POSES.photo_sensor.position,
  cabinet: [-0.9, 0.95, 0.2],
  knife: HOME_POSES.knife.position,
  knife_cover: HOME_POSES.knife_cover.position,
  heating_element: HOME_POSES.heating_element.position,
};

// stellen, an denen der meister greift, dort vibriert der controller
export interface Hotspot {
  part: PartId;
  point: Vec3;
  radius: number;
}

export const HOTSPOTS: Hotspot[] = [
  { part: 'cabinet', point: [-0.88, 1.02, 0.3], radius: 0.12 },
  { part: 'guard', point: [0.33, 1.28, 0.525], radius: 0.12 },
  { part: 'photo_sensor', point: [0.515, 1.1, 0.15], radius: 0.08 },
];

export function nearestPart(point: Vec3, maxDist = 0.6): PartId | null {
  let best: PartId | null = null;
  let dist = maxDist;
  for (const id of PART_IDS) {
    const d = vdist(point, ANCHORS[id]);
    if (d < dist) {
      dist = d;
      best = id;
    }
  }
  return best;
}

export const hotspotAt = (point: Vec3): Hotspot | null => HOTSPOTS.find((h) => vdist(point, h.point) <= h.radius) ?? null;
