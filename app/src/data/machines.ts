import type { BrandTheme } from './brands';
import { needsRemoteAcceptance } from '../lib/access';
import { fictional } from '../lib/fictional';
import type { InstalledMachine, MachineModel, ModelTask } from '../lib/machines';
import { DEMO_PLANT_ID } from '../lib/plant';
import { ERROR_CODES, MACHINE_ID } from './errors';
import { BUILTIN_INSTRUCTIONS } from './instructions';
import { EXPERTS } from './mock';
import { DISTRIBUTOR } from './partners';
import { BS1_MACHINE, BS1_MODEL } from './bs1';
import { RA_MACHINE, RA_MODEL } from './robot';
import { LC_MACHINE, LC_MODEL } from './lc3015';
import { SG_MACHINE, SG_MODEL } from './sg4';

// alle maschinen, seriennummern und daten sind erfunden
export const MANUFACTURER = fictional('Merovia Verpackungstechnik GmbH');

export const DEFAULT_SERIAL = '200-2023-00417';

// sechs aufgaben der vm-200, dienen im assistenten auch als vorlage
export const DEMO_TASKS: ModelTask[] = BUILTIN_INSTRUCTIONS.map((ins) => ({
  id: ins.id,
  title: ins.title,
  category: ins.category,
  requiredLevel: ins.requiredLevel,
  redLine: ins.redLine,
  remoteAcceptance: needsRemoteAcceptance(ins),
  instructionId: ins.id,
}));

export const BUILTIN_MODEL: MachineModel = {
  id: MACHINE_ID,
  name: fictional('VM-200'),
  type: {
    en: 'Vertical form-fill-seal machine for food factories',
    id: 'Mesin pengemas vertikal (vertical form-fill-seal) untuk pabrik makanan',
    de: 'Vertikale Schlauchbeutelmaschine für Lebensmittelfabriken',
  },
  manufacturer: MANUFACTURER,
  errorCodes: ERROR_CODES.map(({ code, title, instructionId }) => ({ code, title, instructionId })),
  tasks: DEMO_TASKS,
  warrantyMonths: 24,
  masterId: EXPERTS[0].id,
  distributorId: DISTRIBUTOR.id,
  createdAt: '2026-11-15T00:00:00.000Z',
};

const CREATED = '2026-11-15T00:00:00.000Z';
// reihenfolge der liste in der app: zuerst die detaillierten maschinen, dann die vm-200 (nur eine, in der auswahl der maschinen ausgeblendet, sie gehört zur live-demo)
export const BUILTIN_MACHINES: InstalledMachine[] = [
  BS1_MACHINE,
  RA_MACHINE,
  SG_MACHINE,
  LC_MACHINE,
  { serial: DEFAULT_SERIAL, modelId: MACHINE_ID, plantId: DEMO_PLANT_ID, warrantyUntil: '2027-06-30', lastService: '2026-10-12', createdAt: CREATED },
];

// eingebaute modelle: vm-200, bs-1, ra-6, sg-4000 und lc-3015
export const BUILTIN_MODELS: MachineModel[] = [BUILTIN_MODEL, BS1_MODEL, RA_MODEL, SG_MODEL, LC_MODEL];

// maschine des gewählten herstellers: Siegel und Prüfseite nennen so den hersteller der Ansicht (Standard Bortheim mit der BS-1)
// und nicht fest den der VM-200
export const modelOfBrand = (brand: BrandTheme): MachineModel => BUILTIN_MODELS.find((m) => m.manufacturer.en === brand.name.en) ?? BUILTIN_MODEL;

// alte maschinennummern (bis dez. 2026) → nummer im format des typenschilds: modell-baujahr-laufende nummer.
// einzige stelle der zuordnung, gespeicherte einträge mit alter nummer werden darüber erkannt
export const LEGACY_SERIALS: Record<string, string> = {
  'VM200-0001': '200-2023-00417',
  // die beiden weiteren vm-200 gibt es nicht mehr, alte einträge gehören zur verbliebenen
  'VM200-0002': '200-2023-00417',
  'VM200-0003': '200-2023-00417',
  'BS1-0001': 'BS1-2021-00088',
};

// einträge aus der zeit vor den seriennummern gehören zur ersten vm-200
export const canonicalMachineId = (id: string | undefined): string =>
  !id || id === MACHINE_ID ? DEFAULT_SERIAL : (LEGACY_SERIALS[id] ?? id);
