import type { TaskRules } from './access';
import type { Instruction } from './instruction';
import type { L10n } from './types';

// wartungsaufgabe eines maschinenmodells, die regeln legt der hersteller fest (uc6)
export interface ModelTask extends TaskRules {
  id: string;
  title: L10n;
  remoteAcceptance: boolean;
  // fehlt, solange es keine aufgenommene anleitung gibt
  instructionId?: string;
}

export interface ModelErrorCode {
  code: string;
  title: L10n;
  instructionId?: string;
}

export interface MachineModel {
  id: string;
  name: L10n;
  type: L10n;
  manufacturer: L10n;
  // name der hochgeladenen datei, der upload ist simuliert
  modelFile?: string;
  errorCodes: ModelErrorCode[];
  tasks: ModelTask[];
  warrantyMonths: number;
  masterId: string;
  distributorId: string;
  partnerId?: string;
  createdAt: string;
}

// eine installierte maschine mit seriennummer
export interface InstalledMachine {
  serial: string;
  modelId: string;
  plantId: string;
  // kalendertage als jahr-monat-tag
  warrantyUntil: string;
  lastService?: string;
  createdAt: string;
}

// regeln des modells gehen vor, dieselbe anleitung kann je modell anders eingestuft sein
export function applyModelRules(ins: Instruction, model: MachineModel | undefined): Instruction {
  const task = model?.tasks.find((t) => t.instructionId === ins.id);
  if (!task) return ins;
  const { category, requiredLevel, redLine, remoteAcceptance } = task;
  return { ...ins, category, requiredLevel, redLine, remoteAcceptance };
}

// maschine, an der eine anleitung gerade benutzt wird: die gescannte, wenn sie passt, sonst die erste des modells
export function machineFor(
  ins: Instruction,
  machines: InstalledMachine[],
  models: MachineModel[],
  activeSerial: string | null,
): InstalledMachine | undefined {
  const fits = (m: InstalledMachine) =>
    m.modelId === ins.machineId || (models.find((x) => x.id === m.modelId)?.tasks.some((t) => t.instructionId === ins.id) ?? false);
  const active = machines.find((m) => m.serial === activeSerial);
  if (active && fits(active)) return active;
  return machines.find((m) => m.modelId === ins.machineId);
}

// kalendertag plus monate, am monatsende gekürzt
export function addMonths(isoDay: string, months: number): string {
  const [y, m, d] = isoDay.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, lastDay))).toISOString().slice(0, 10);
}

export const machineUrl = (origin: string, serial: string): string => `${origin}/machine/${encodeURIComponent(serial)}`;

// link für den qr-code an der maschine: setzt sprache und rolle, mit schlüssel ohne passwortabfrage (DEMO_KEY)
export interface LinkOptions {
  lang?: string;
  role?: string;
  key?: string;
}
export function machineLink(origin: string, serial: string, o: LinkOptions = {}): string {
  const q = new URLSearchParams();
  if (o.lang) q.set('lang', o.lang);
  if (o.role) q.set('role', o.role);
  if (o.key?.trim()) q.set('key', o.key.trim());
  const s = q.toString();
  return s ? `${machineUrl(origin, serial)}?${s}` : machineUrl(origin, serial);
}

// qr-codes von localhost oder einer adresse im lokalen netz führen auf anderen geräten ins leere
export const isPublicOrigin = (origin: string): boolean => /^https:\/\//.test(origin) && !/\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(origin);

// modelle eines herstellers: das portal zeigt nur eigene maschinen. verglichen wird der name, wie er auf dem typenschild steht
export const modelsOf = <T extends Pick<MachineModel, 'manufacturer'>>(models: T[], manufacturer: L10n): T[] => models.filter((m) => m.manufacturer.de === manufacturer.de);
