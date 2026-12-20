// gemeinsame typen ohne abhängigkeiten, damit tests sie direkt nutzen können
export const LANGS = ['en', 'id', 'de'] as const;
export type Lang = (typeof LANGS)[number];

// text in allen drei sprachen
export type L10n = Record<Lang, string>;

// bauteile der fiktiven vm-200. live-demo, meister-szene und recorder kennen nur diese
export const VM_PART_IDS = [
  'foil_roll',
  'conveyor',
  'sealing_jaws',
  'guard',
  'photo_sensor',
  'cabinet',
  'knife',
  'knife_cover',
  'heating_element',
] as const;

// bauteile der echten maschine bs-1 (werkstatt bandung), präfix bs_ (entscheidung des teams)
export const BS_PART_IDS = ['bs_plug', 'bs_cover', 'bs_ptfe_belt', 'bs_heater', 'bs_cooler', 'bs_conveyor', 'bs_controller'] as const;

// bauteile des roboterarms ra-6 (werk bekasi), präfix ra_. der sockel bleibt feste kulisse und hat keine id
export const RA_PART_IDS = ['ra_plug', 'ra_shoulder', 'ra_upper_arm', 'ra_elbow', 'ra_forearm', 'ra_wrist', 'ra_cable', 'ra_adapter', 'ra_body', 'ra_fingers'] as const;

// bauteile des stromaggregats sg-4000 (werk karawang), präfix sg_. das gehäuse bleibt feste kulisse und hat keine id
export const SG_PART_IDS = ['sg_plug', 'sg_battery', 'sg_strap', 'sg_cable', 'sg_pull_start', 'sg_cover', 'sg_panel'] as const;

// bauteile der laserschneidanlage lc-3015 (werkstatt bandung), präfix lc_. gehäuse, dach und tisch bleiben feste kulisse
export const LC_PART_IDS = ['lc_plug', 'lc_door', 'lc_door_r', 'lc_gantry', 'lc_slat', 'lc_cabinet', 'lc_pendant'] as const;

export const PART_IDS = [...VM_PART_IDS, ...BS_PART_IDS, ...RA_PART_IDS, ...SG_PART_IDS, ...LC_PART_IDS] as const;
export type PartId = (typeof PART_IDS)[number];
export type VmPartId = (typeof VM_PART_IDS)[number];

export type Vec3 = [number, number, number];
// quaternion als x, y, z, w
export type Quat = [number, number, number, number];

export interface Pose {
  position: Vec3;
  rotation: Quat;
}

// kategorien nach task 3a: a pflege und inspektion, b standardreparatur, c garantie- oder sicherheitsrelevant
export const CATEGORIES = ['A', 'B', 'C'] as const;
export type Category = (typeof CATEGORIES)[number];

export const LEVELS = [1, 2, 3] as const;
export type Level = (typeof LEVELS)[number];

// profil auf diesem gerät, die k3-lizenz ist von der stufe unabhängig
export interface Profile {
  role?: Role;
  level: Level;
  k3LicenceNumber?: string;
}

export const ROLES = ['technician', 'partner', 'master', 'manufacturer'] as const;
export type Role = (typeof ROLES)[number];
