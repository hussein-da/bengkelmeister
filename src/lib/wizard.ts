import { MIN_LEVEL, needsRemoteAcceptance } from './access';
import { fictional, untranslated } from './fictional';
import { addMonths } from './machines';
import type { InstalledMachine, MachineModel, ModelErrorCode, ModelTask } from './machines';
import type { L10n, Level } from './types';

// entwurf des assistenten „maschine anlegen“ (uc6)
export interface DraftCode {
  code: string;
  title: string;
}

export interface DraftSerial {
  serial: string;
  plantId: string;
}

export interface Draft {
  name: string;
  type: string;
  modelFile: string;
  codes: DraftCode[];
  tasks: ModelTask[];
  warrantyMonths: string;
  masterId: string;
  distributorId: string;
  partnerId: string;
  serials: DraftSerial[];
}

export const WIZARD_STEPS = 5;
// danach kommen die seriennummern
export const SERIAL_STEP = WIZARD_STEPS + 1;

// der assistent zeigt drei seiten: modell, fehler und aufgaben, garantie und maschinen.
// jede seite prüft ihre teile in dieser reihenfolge
export const WIZARD_PAGES: readonly (readonly number[])[] = [
  [1, 2],
  [3, 4],
  [5, SERIAL_STEP],
];

export type DraftError =
  | 'name'
  | 'nameTaken'
  | 'type'
  | 'file'
  | 'codes'
  | 'codeTwice'
  | 'tasks'
  | 'warranty'
  | 'assign'
  | 'serials'
  | 'serialFormat'
  | 'serialTwice'
  | 'serialTaken';

export const normalizeSerial = (s: string): string => s.trim().toUpperCase();
const SERIAL = /^[A-Z0-9][A-Z0-9-]{2,23}$/;

// modellname ohne den zusatz fiktiv, zum vergleichen
export const plainName = (s: string): string =>
  s
    .replace(/\((fiktiv|fiktif|fictional)\)/gi, '')
    .trim()
    .toLowerCase();

const filledCodes = (d: Draft) => d.codes.filter((c) => c.code.trim() || c.title.trim());
const filledSerials = (d: Draft) => d.serials.filter((s) => s.serial.trim());
const twice = (list: string[]) => new Set(list).size !== list.length;

export interface Existing {
  names: string[];
  serials: string[];
}

// was in einem schritt noch fehlt, null wenn es weitergehen darf
export function checkStep(d: Draft, step: number, existing: Existing): DraftError | null {
  switch (step) {
    case 1:
      if (!plainName(d.name)) return 'name';
      if (existing.names.map(plainName).includes(plainName(d.name))) return 'nameTaken';
      return d.type.trim() ? null : 'type';
    case 2:
      return d.modelFile ? null : 'file';
    case 3: {
      const codes = filledCodes(d);
      if (codes.length === 0 || codes.some((c) => !c.code.trim() || !c.title.trim())) return 'codes';
      return twice(codes.map((c) => normalizeSerial(c.code))) ? 'codeTwice' : null;
    }
    case 4:
      return d.tasks.length === 0 || d.tasks.some((t) => Object.values(t.title).some((x) => !x.trim())) ? 'tasks' : null;
    case 5: {
      const months = Number(d.warrantyMonths);
      if (!Number.isInteger(months) || months < 1 || months > 120) return 'warranty';
      return d.masterId && d.distributorId && d.partnerId ? null : 'assign';
    }
    case SERIAL_STEP: {
      const serials = filledSerials(d).map((s) => normalizeSerial(s.serial));
      if (serials.length === 0 || filledSerials(d).some((s) => !s.plantId)) return 'serials';
      if (serials.some((s) => !SERIAL.test(s))) return 'serialFormat';
      if (twice(serials)) return 'serialTwice';
      return serials.some((s) => existing.serials.includes(s)) ? 'serialTaken' : null;
    }
    default:
      return null;
  }
}

// erstes problem einer seite, null wenn es weitergehen darf
export function checkPage(d: Draft, page: number, existing: Existing): DraftError | null {
  for (const step of WIZARD_PAGES[page - 1] ?? []) {
    const problem = checkStep(d, step, existing);
    if (problem) return problem;
  }
  return null;
}

// änderung einer aufgabe, hält die regeln aus access.ts ein
export function changeTask(task: ModelTask, patch: Partial<Pick<ModelTask, 'title' | 'category' | 'requiredLevel' | 'redLine' | 'remoteAcceptance'>>): ModelTask {
  const next = { ...task, ...patch };
  const categoryChanged = patch.category !== undefined && patch.category !== task.category;
  if (categoryChanged) next.requiredLevel = MIN_LEVEL[next.category];
  next.requiredLevel = Math.max(MIN_LEVEL[next.category], next.requiredLevel) as Level;
  // rote linie gibt es nur in kategorie c
  next.redLine = next.redLine && next.category === 'C';
  // standard beim wechsel der kategorie: alle c brauchen die fernabnahme
  if (categoryChanged) next.remoteAcceptance = next.category === 'C';
  if (next.redLine) next.remoteAcceptance = true;
  return next;
}

export const newTask = (id: string): ModelTask => ({
  id,
  title: untranslated(''),
  category: 'A',
  requiredLevel: MIN_LEVEL.A,
  redLine: false,
  remoteAcceptance: needsRemoteAcceptance({ category: 'A', requiredLevel: MIN_LEVEL.A, redLine: false }),
});

// alte einträge können noch den zusatz „(fiktiv)“ tragen, er wird entfernt
const modelName = (name: string): L10n => fictional(name.replace(/\((fiktiv|fiktif|fictional)\)/gi, '').trim());

// anleitungen kennen ihren fehlercode, so verknüpft sich ein code mit der passenden aufgabe
export type CodeOf = (instructionId: string) => string | undefined;

export function buildModel(d: Draft, id: string, createdAt: string, manufacturer: L10n, codeOf: CodeOf): MachineModel {
  const errorCodes: ModelErrorCode[] = filledCodes(d).map((c) => {
    const code = normalizeSerial(c.code);
    const task = d.tasks.find((t) => t.instructionId && codeOf(t.instructionId) === code);
    return { code, title: untranslated(c.title.trim()), instructionId: task?.instructionId };
  });
  return {
    id,
    name: modelName(d.name),
    type: untranslated(d.type.trim()),
    manufacturer,
    modelFile: d.modelFile,
    errorCodes,
    tasks: d.tasks,
    warrantyMonths: Number(d.warrantyMonths),
    masterId: d.masterId,
    distributorId: d.distributorId,
    partnerId: d.partnerId,
    createdAt,
  };
}

// die garantie beginnt in der demo mit dem anlegen
export const buildMachines = (d: Draft, modelId: string, createdAt: string): InstalledMachine[] =>
  filledSerials(d).map((s) => ({
    serial: normalizeSerial(s.serial),
    modelId,
    plantId: s.plantId,
    warrantyUntil: addMonths(createdAt.slice(0, 10), Number(d.warrantyMonths)),
    createdAt,
  }));
