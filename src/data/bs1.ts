import { needsRemoteAcceptance } from '../lib/access';
import { parseInstruction } from '../lib/instruction';
import type { CameraPose, Instruction } from '../lib/instruction';
import type { InstalledMachine, MachineModel } from '../lib/machines';
import type { ToolKind } from '../lib/training';
import type { Asset } from '../state/offline';
import { BS_PART_IDS } from '../lib/types';
import type { L10n, Pose, Quat, Vec3 } from '../lib/types';
import content from './content/bs-1.json';
import { fictional } from '../lib/fictional';
import { EXPERTS } from './mock';
import { DISTRIBUTOR } from './partners';

// zweites maschinenmodell: die echte maschine aus der werkstatt in bandung, anonymisiert.
// alle daten kommen aus content/bs-1.json, das scripts/import-content.mjs aus prototype/content/bs-1/ erzeugt

type BsPartId = (typeof BS_PART_IDS)[number];

interface PartContent {
  position: Vec3;
  rotation: Quat;
  camera: CameraPose;
}

export interface Bs1Content {
  id: string;
  serial: string;
  placeholder: boolean;
  name: L10n;
  type: L10n;
  // verkleinerter scan als kulisse, dazu getrennt gescannte teile. null: platzhalter aus grundformen
  model: { src: string; parts: Partial<Record<BsPartId, string>>; bytes: number } | null;
  backdrop: { position: Vec3; rotationY: number; scale: number };
  parts: Record<BsPartId, PartContent>;
  lockout: { plugTarget: Vec3 };
  tools: Record<string, ToolKind>;
  faults: { code: string; title: L10n; instructionId?: string }[];
  instructions: unknown[];
  // alle dateien für „für offline laden“
  assets: Asset[];
}

export const BS1 = content as unknown as Bs1Content;
export const BS1_ID = BS1.id;
export const BS1_SERIAL = BS1.serial;
export const BS1_PLANT_ID = 'plant-bandung';

// die anleitungen gehen durch dieselbe prüfung wie importierte json-dateien
export const BS1_INSTRUCTIONS: Instruction[] = BS1.instructions.map((raw) => parseInstruction(raw));

export const BS1_HOME_POSES = Object.fromEntries(BS_PART_IDS.map((id) => [id, { position: BS1.parts[id].position, rotation: BS1.parts[id].rotation }])) as Record<BsPartId, Pose>;
export const BS1_CAMERAS = Object.fromEntries(BS_PART_IDS.map((id) => [id, BS1.parts[id].camera])) as Record<BsPartId, CameraPose>;

export const BS1_MODEL: MachineModel = {
  id: BS1_ID,
  name: BS1.name,
  type: BS1.type,
  // erfundener hersteller, keine echte marke (claude.md)
  manufacturer: fictional('Bortheim Maschinenbau AG'),
  modelFile: BS1.model?.src,
  errorCodes: BS1.faults,
  tasks: BS1_INSTRUCTIONS.map((ins) => ({
    id: ins.id,
    title: ins.title,
    category: ins.category,
    requiredLevel: ins.requiredLevel,
    redLine: ins.redLine,
    remoteAcceptance: needsRemoteAcceptance(ins),
    instructionId: ins.id,
  })),
  warrantyMonths: 12,
  masterId: EXPERTS[0].id,
  distributorId: DISTRIBUTOR.id,
  // lokaler partner für die hilfe, solange der werkstatt keiner zugeordnet ist
  partnerId: 'cv-teknik-maju',
  createdAt: '2026-12-06T00:00:00.000Z',
};

// feste seriennummer, damit der qr-code an der maschine auf jedem gerät funktioniert
export const BS1_MACHINE: InstalledMachine = {
  serial: BS1_SERIAL,
  modelId: BS1_ID,
  plantId: BS1_PLANT_ID,
  warrantyUntil: '2027-06-30',
  createdAt: '2026-12-06T00:00:00.000Z',
};
