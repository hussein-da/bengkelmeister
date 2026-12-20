import { PART_IDS } from '../lib/types';
import { BS1_CAMERAS, BS1_HOME_POSES } from './bs1';
import { RA_CAMERAS, RA_HOME_POSES } from './robot';
import { LC_CAMERAS, LC_HOME_POSES } from './lc3015';
import { SG_CAMERAS, SG_HOME_POSES } from './sg4';
import type { CameraPose } from '../lib/instruction';
import type { PartId, Pose, Quat } from '../lib/types';

export const IDENTITY: Quat = [0, 0, 0, 1];

// grundposen der bauteile in weltkoordinaten (meter, y nach oben, vorne ist +z)
export const HOME_POSES: Record<PartId, Pose> = {
  foil_roll: { position: [0.3, 2.15, 0.1], rotation: IDENTITY },
  conveyor: { position: [1.3, 0.38, 0.1], rotation: IDENTITY },
  sealing_jaws: { position: [0.3, 0.75, 0.1], rotation: IDENTITY },
  guard: { position: [0.33, 1.4, -0.05], rotation: IDENTITY },
  photo_sensor: { position: [0.58, 1.1, 0.15], rotation: IDENTITY },
  cabinet: { position: [-1, 0.77, 0], rotation: IDENTITY },
  // messer sitzt unter den siegelbacken und trennt die folie, ohne produktkontakt
  knife: { position: [0.3, 0.32, 0.12], rotation: IDENTITY },
  knife_cover: { position: [0.3, 0.32, 0.28], rotation: IDENTITY },
  // heizelement steckt in der vorderen siegelbacke
  heating_element: { position: [0.3, 0.75, 0.21], rotation: IDENTITY },
  // teile der bs-1 aus content/bs-1.json
  ...BS1_HOME_POSES,
  // teile des ra-6 aus content/ra-6.json
  ...RA_HOME_POSES,
  // teile des sg-4000 aus content/sg-4.json
  ...SG_HOME_POSES,
  // teile des lc-3015 aus content/lc-3015.json
  ...LC_HOME_POSES,
};

// rückt die kamera vom ziel weg, damit auch das umfeld des bauteils sichtbar bleibt
export const cameraFor = (position: CameraPose['position'], target: CameraPose['target'], back = 1.4): CameraPose => ({
  position: position.map((v, i) => target[i] + (v - target[i]) * back) as CameraPose['position'],
  target,
});

export const CAMERA_OVERVIEW: CameraPose = cameraFor([3.2, 2.4, 3.8], [0.5, 1.15, 0.1], 1);

// kamerapositionen, die zu den bauteilen passen
export const CAMERA_FOR_PART: Record<PartId, CameraPose> = {
  foil_roll: cameraFor([1.6, 2.4, 1.7], [0.3, 2.15, 0.1]),
  conveyor: cameraFor([2.4, 1.3, 2.0], [1.3, 0.4, 0.1]),
  sealing_jaws: cameraFor([1.5, 1.0, 1.5], [0.3, 0.75, 0.1]),
  guard: cameraFor([2.3, 1.7, 2.3], [0.35, 1.0, 0.2]),
  photo_sensor: cameraFor([1.35, 1.35, 1.15], [0.58, 1.1, 0.15]),
  cabinet: cameraFor([0.2, 1.4, 2.5], [-1, 0.9, 0.2]),
  knife: cameraFor([0.9, 0.75, 1.3], [0.3, 0.34, 0.15]),
  knife_cover: cameraFor([1.1, 0.85, 1.6], [0.3, 0.34, 0.25]),
  heating_element: cameraFor([1.2, 1.0, 1.5], [0.2, 0.75, 0.2]),
  ...BS1_CAMERAS,
  ...RA_CAMERAS,
  ...SG_CAMERAS,
  ...LC_CAMERAS,
};

export const isPartId = (v: string): v is PartId => (PART_IDS as readonly string[]).includes(v);
