import { needsRemoteAcceptance } from '../lib/access';
import { parseInstruction } from '../lib/instruction';
import type { CameraPose, Instruction } from '../lib/instruction';
import type { InstalledMachine, MachineModel } from '../lib/machines';
import type { ToolKind } from '../lib/training';
import type { Asset } from '../state/offline';
import { SG_PART_IDS } from '../lib/types';
import type { L10n, Pose, Quat, Vec3 } from '../lib/types';
import content from './content/sg-4.json';
import { fictional } from '../lib/fictional';
import { EXPERTS } from './mock';
import { DISTRIBUTOR } from './partners';

// viertes maschinenmodell: das tragbare stromaggregat sg-4000 mit dem wechsel der starterbatterie.
// alle daten kommen aus content/sg-4.json, das scripts/import-content.mjs aus prototype/content/sg-4/ erzeugt

type SgPartId = (typeof SG_PART_IDS)[number];

interface PartContent {
  position: Vec3;
  rotation: Quat;
  camera: CameraPose;
}

export interface SgContent {
  id: string;
  serial: string;
  placeholder: boolean;
  name: L10n;
  type: L10n;
  // feste kulisse (gehäuse und rahmen) und getrennte bauteile; teile ohne datei zeichnet die szene aus grundformen
  model: { src: string; parts: Partial<Record<SgPartId, string>>; bytes: number } | null;
  backdrop: { position: Vec3; rotationY: number; scale: number };
  parts: Record<SgPartId, PartContent>;
  lockout: { plugTarget: Vec3 };
  tools: Record<string, ToolKind>;
  faults: { code: string; title: L10n; instructionId?: string }[];
  instructions: unknown[];
  // alle dateien für „für offline laden“
  assets: Asset[];
}

export const SG = content as unknown as SgContent;
export const SG_ID = SG.id;
export const SG_SERIAL = SG.serial;
export const SG_PLANT_ID = 'plant-karawang';

// die anleitungen gehen durch dieselbe prüfung wie importierte json-dateien
export const SG_INSTRUCTIONS: Instruction[] = SG.instructions.map((raw) => parseInstruction(raw));

export const SG_HOME_POSES = Object.fromEntries(SG_PART_IDS.map((id) => [id, { position: SG.parts[id].position, rotation: SG.parts[id].rotation }])) as Record<SgPartId, Pose>;
export const SG_CAMERAS = Object.fromEntries(SG_PART_IDS.map((id) => [id, SG.parts[id].camera])) as Record<SgPartId, CameraPose>;

export const SG_MODEL: MachineModel = {
  id: SG_ID,
  name: SG.name,
  type: SG.type,
  // erfundener hersteller, keine echte marke (claude.md)
  manufacturer: fictional('Norden Energietechnik GmbH'),
  modelFile: SG.model?.src,
  errorCodes: SG.faults,
  tasks: SG_INSTRUCTIONS.map((ins) => ({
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
  // lokaler partner für die hilfe, solange dem werk keiner zugeordnet ist
  partnerId: 'cv-sinar-servis',
  createdAt: '2026-12-07T00:00:00.000Z',
};

// feste seriennummer, damit der qr-code an der maschine auf jedem gerät funktioniert
export const SG_MACHINE: InstalledMachine = {
  serial: SG_SERIAL,
  modelId: SG_ID,
  plantId: SG_PLANT_ID,
  warrantyUntil: '2027-03-31',
  createdAt: '2026-12-07T00:00:00.000Z',
};
