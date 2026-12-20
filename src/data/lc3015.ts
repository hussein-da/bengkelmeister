import { needsRemoteAcceptance } from '../lib/access';
import { parseInstruction } from '../lib/instruction';
import type { CameraPose, Instruction } from '../lib/instruction';
import type { InstalledMachine, MachineModel } from '../lib/machines';
import type { ToolKind } from '../lib/training';
import type { Asset } from '../state/offline';
import { LC_PART_IDS } from '../lib/types';
import type { L10n, Pose, Quat, Vec3 } from '../lib/types';
import content from './content/lc-3015.json';
import { fictional } from '../lib/fictional';
import { EXPERTS } from './mock';
import { DISTRIBUTOR } from './partners';

// fünftes maschinenmodell: die laserschneidanlage lc-3015 mit dem wechsel einer tischlamelle.
// alle daten kommen aus content/lc-3015.json, das scripts/import-content.mjs aus prototype/content/lc-3015/ erzeugt

type LcPartId = (typeof LC_PART_IDS)[number];

interface PartContent {
  position: Vec3;
  rotation: Quat;
  camera: CameraPose;
}

export interface LcContent {
  id: string;
  serial: string;
  placeholder: boolean;
  name: L10n;
  type: L10n;
  // feste kulisse (gehäuse, dach und schneidtisch) und getrennte bauteile; teile ohne datei zeichnet die szene aus grundformen
  model: { src: string; parts: Partial<Record<LcPartId, string>>; bytes: number } | null;
  backdrop: { position: Vec3; rotationY: number; scale: number };
  parts: Record<LcPartId, PartContent>;
  lockout: { plugTarget: Vec3 };
  tools: Record<string, ToolKind>;
  faults: { code: string; title: L10n; instructionId?: string }[];
  instructions: unknown[];
  // alle dateien für „für offline laden“
  assets: Asset[];
}

export const LC = content as unknown as LcContent;
export const LC_ID = LC.id;
export const LC_SERIAL = LC.serial;
export const LC_PLANT_ID = 'plant-bandung';

// die anleitungen gehen durch dieselbe prüfung wie importierte json-dateien
export const LC_INSTRUCTIONS: Instruction[] = LC.instructions.map((raw) => parseInstruction(raw));

export const LC_HOME_POSES = Object.fromEntries(LC_PART_IDS.map((id) => [id, { position: LC.parts[id].position, rotation: LC.parts[id].rotation }])) as Record<LcPartId, Pose>;
export const LC_CAMERAS = Object.fromEntries(LC_PART_IDS.map((id) => [id, LC.parts[id].camera])) as Record<LcPartId, CameraPose>;

export const LC_MODEL: MachineModel = {
  id: LC_ID,
  name: LC.name,
  type: LC.type,
  // erfundener hersteller, keine echte marke (claude.md)
  manufacturer: fictional('Kordel Lasertechnik GmbH'),
  modelFile: LC.model?.src,
  errorCodes: LC.faults,
  tasks: LC_INSTRUCTIONS.map((ins) => ({
    id: ins.id,
    title: ins.title,
    category: ins.category,
    requiredLevel: ins.requiredLevel,
    redLine: ins.redLine,
    remoteAcceptance: needsRemoteAcceptance(ins),
    instructionId: ins.id,
  })),
  warrantyMonths: 24,
  masterId: EXPERTS[0].id,
  distributorId: DISTRIBUTOR.id,
  // lokaler partner für die hilfe, solange dem werk keiner zugeordnet ist
  partnerId: 'cv-teknik-maju',
  createdAt: '2026-12-07T00:00:00.000Z',
};

// feste seriennummer, damit der qr-code an der maschine auf jedem gerät funktioniert
export const LC_MACHINE: InstalledMachine = {
  serial: LC_SERIAL,
  modelId: LC_ID,
  plantId: LC_PLANT_ID,
  warrantyUntil: '2027-12-31',
  createdAt: '2026-12-07T00:00:00.000Z',
};
