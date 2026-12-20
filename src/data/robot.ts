import { needsRemoteAcceptance } from '../lib/access';
import { parseInstruction } from '../lib/instruction';
import type { CameraPose, Instruction } from '../lib/instruction';
import type { InstalledMachine, MachineModel } from '../lib/machines';
import type { ToolKind } from '../lib/training';
import type { Asset } from '../state/offline';
import { RA_PART_IDS } from '../lib/types';
import type { L10n, Pose, Quat, Vec3 } from '../lib/types';
import content from './content/ra-6.json';
import { fictional } from '../lib/fictional';
import { EXPERTS } from './mock';
import { DISTRIBUTOR } from './partners';

// drittes maschinenmodell: der sechsachsige roboterarm ra-6 mit dem greiferwechsel.
// alle daten kommen aus content/ra-6.json, das scripts/import-content.mjs aus prototype/content/ra-6/ erzeugt

type RaPartId = (typeof RA_PART_IDS)[number];

interface PartContent {
  position: Vec3;
  rotation: Quat;
  camera: CameraPose;
}

export interface RaContent {
  id: string;
  serial: string;
  placeholder: boolean;
  name: L10n;
  type: L10n;
  // feste kulisse (sockel) und getrennte bauteile; teile ohne datei zeichnet die szene aus grundformen
  model: { src: string; parts: Partial<Record<RaPartId, string>>; bytes: number } | null;
  backdrop: { position: Vec3; rotationY: number; scale: number };
  parts: Record<RaPartId, PartContent>;
  lockout: { plugTarget: Vec3 };
  tools: Record<string, ToolKind>;
  faults: { code: string; title: L10n; instructionId?: string }[];
  instructions: unknown[];
  // alle dateien für „für offline laden“
  assets: Asset[];
}

export const RA = content as unknown as RaContent;
export const RA_ID = RA.id;
export const RA_SERIAL = RA.serial;
export const RA_PLANT_ID = 'plant-bekasi';

// die anleitungen gehen durch dieselbe prüfung wie importierte json-dateien
export const RA_INSTRUCTIONS: Instruction[] = RA.instructions.map((raw) => parseInstruction(raw));

export const RA_HOME_POSES = Object.fromEntries(RA_PART_IDS.map((id) => [id, { position: RA.parts[id].position, rotation: RA.parts[id].rotation }])) as Record<RaPartId, Pose>;
export const RA_CAMERAS = Object.fromEntries(RA_PART_IDS.map((id) => [id, RA.parts[id].camera])) as Record<RaPartId, CameraPose>;

export const RA_MODEL: MachineModel = {
  id: RA_ID,
  name: RA.name,
  type: RA.type,
  // erfundener hersteller, keine echte marke (claude.md)
  manufacturer: fictional('Kestrel Automation GmbH'),
  modelFile: RA.model?.src,
  errorCodes: RA.faults,
  tasks: RA_INSTRUCTIONS.map((ins) => ({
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
  partnerId: 'cv-mitra-mandiri',
  createdAt: '2026-12-07T00:00:00.000Z',
};

// feste seriennummer, damit der qr-code an der maschine auf jedem gerät funktioniert
export const RA_MACHINE: InstalledMachine = {
  serial: RA_SERIAL,
  modelId: RA_ID,
  plantId: RA_PLANT_ID,
  warrantyUntil: '2027-12-31',
  createdAt: '2026-12-07T00:00:00.000Z',
};
