import { describe, expect, it } from 'vitest';
import { BUILTIN_MACHINES, BUILTIN_MODEL, DEMO_TASKS, MANUFACTURER, canonicalMachineId } from '../data/machines';
import { BUILTIN_INSTRUCTIONS } from '../data/instructions';
import { canOpen } from './access';
import { addMonths, applyModelRules, machineFor, machineUrl } from './machines';
import { finishStatus } from './proof';
import { SERIAL_STEP, WIZARD_PAGES, buildMachines, buildModel, changeTask, checkPage, checkStep, newTask } from './wizard';
import type { Draft } from './wizard';

const none = { names: [], serials: [] };
const existing = { names: ['VM-200 (fiktiv)'], serials: ['200-2023-00417'] };
const draft = (over: Partial<Draft> = {}): Draft => ({
  name: 'VM-300',
  type: 'Schlauchbeutelmaschine',
  modelFile: 'vm300.glb',
  codes: [
    { code: 'e-204', title: 'Registermarke fehlt' },
    { code: 'E-900', title: 'Druckluft fehlt' },
  ],
  tasks: DEMO_TASKS,
  warrantyMonths: '24',
  masterId: 'a',
  distributorId: 'pt-mesin-jaya',
  partnerId: 'cv-teknik-maju',
  serials: [{ serial: 'vm300-0001', plantId: 'demo-plant' }],
  ...over,
});
const codeOf = (id: string) => BUILTIN_INSTRUCTIONS.find((i) => i.id === id)?.errorCode;
const task = (id: string) => DEMO_TASKS.find((t) => t.id === id)!;

describe('assistent prüft jeden schritt', () => {
  it('lässt einen vollständigen entwurf durch alle schritte', () => {
    for (let s = 1; s <= SERIAL_STEP; s++) expect(checkStep(draft(), s, existing), `schritt ${s}`).toBeNull();
  });

  it('fasst die schritte in drei seiten zusammen und meldet das erste problem einer seite', () => {
    expect(WIZARD_PAGES).toHaveLength(3);
    expect(WIZARD_PAGES.flat()).toEqual([1, 2, 3, 4, 5, SERIAL_STEP]);
    for (let p = 1; p <= 3; p++) expect(checkPage(draft(), p, existing), `seite ${p}`).toBeNull();
    // auf seite 1 kommt der name vor der 3d-datei
    expect(checkPage(draft({ name: '', modelFile: '' }), 1, none)).toBe('name');
    expect(checkPage(draft({ modelFile: '' }), 1, none)).toBe('file');
    expect(checkPage(draft({ tasks: [] }), 2, none)).toBe('tasks');
    expect(checkPage(draft({ serials: [{ serial: '', plantId: 'demo-plant' }] }), 3, existing)).toBe('serials');
    expect(checkPage(draft(), 4, none)).toBeNull();
  });

  it('verlangt stammdaten und einen neuen namen', () => {
    expect(checkStep(draft({ name: ' ' }), 1, none)).toBe('name');
    expect(checkStep(draft({ name: '(fiktiv)' }), 1, none)).toBe('name');
    expect(checkStep(draft({ type: '' }), 1, none)).toBe('type');
    expect(checkStep(draft({ name: 'vm-200' }), 1, existing)).toBe('nameTaken');
    expect(checkStep(draft({ name: 'VM-200 (fictional)' }), 1, existing)).toBe('nameTaken');
  });

  it('verlangt modell, fehlercodes und aufgaben', () => {
    expect(checkStep(draft({ modelFile: '' }), 2, none)).toBe('file');
    expect(checkStep(draft({ codes: [{ code: '', title: '' }] }), 3, none)).toBe('codes');
    expect(checkStep(draft({ codes: [{ code: 'E-1', title: '' }] }), 3, none)).toBe('codes');
    expect(checkStep(draft({ codes: [{ code: 'E-1', title: 'a' }, { code: 'e-1 ', title: 'b' }] }), 3, none)).toBe('codeTwice');
    expect(checkStep(draft({ tasks: [] }), 4, none)).toBe('tasks');
    expect(checkStep(draft({ tasks: [newTask('x')] }), 4, none)).toBe('tasks');
  });

  it('verlangt garantie und zuordnung', () => {
    for (const warrantyMonths of ['', '0', '1.5', '200', 'x']) expect(checkStep(draft({ warrantyMonths }), 5, none)).toBe('warranty');
    expect(checkStep(draft({ partnerId: '' }), 5, none)).toBe('assign');
    expect(checkStep(draft({ masterId: '' }), 5, none)).toBe('assign');
  });

  it('prüft seriennummern', () => {
    const s = (...list: string[]) => draft({ serials: list.map((serial) => ({ serial, plantId: 'demo-plant' })) });
    expect(checkStep(s(''), SERIAL_STEP, existing)).toBe('serials');
    expect(checkStep(draft({ serials: [{ serial: 'VM300-1', plantId: '' }] }), SERIAL_STEP, existing)).toBe('serials');
    expect(checkStep(s('a/b'), SERIAL_STEP, existing)).toBe('serialFormat');
    expect(checkStep(s('VM300-1', 'vm300-1'), SERIAL_STEP, existing)).toBe('serialTwice');
    expect(checkStep(s('200-2023-00417'), SERIAL_STEP, existing)).toBe('serialTaken');
    expect(checkStep(s('VM300-1', ''), SERIAL_STEP, existing)).toBeNull();
  });
});

describe('aufgaben halten die regeln aus access.ts ein', () => {
  it('die kategorie setzt die nötige stufe und die fernabnahme', () => {
    const c = changeTask(task('vm-200-knife'), { category: 'C' });
    expect(c).toMatchObject({ category: 'C', requiredLevel: 3, redLine: false, remoteAcceptance: true });
    expect(changeTask(c, { category: 'A' })).toMatchObject({ category: 'A', requiredLevel: 1, remoteAcceptance: false });
  });

  it('die stufe liegt nie unter der kategorie', () => {
    expect(changeTask(task('vm-200-knife'), { requiredLevel: 1 }).requiredLevel).toBe(2);
    expect(changeTask(task('vm-200-knife'), { requiredLevel: 3 }).requiredLevel).toBe(3);
  });

  it('rote linie gibt es nur in c und verlangt immer die fernabnahme', () => {
    expect(changeTask(task('vm-200-knife'), { redLine: true }).redLine).toBe(false);
    const red = changeTask(task('vm-200-heating'), { remoteAcceptance: false });
    expect(red).toMatchObject({ redLine: true, remoteAcceptance: true });
    expect(changeTask(red, { category: 'B' })).toMatchObject({ redLine: false, remoteAcceptance: false });
    // ohne rote linie darf der hersteller auf die fernabnahme verzichten
    expect(changeTask(changeTask(red, { redLine: false }), { remoteAcceptance: false }).remoteAcceptance).toBe(false);
  });

  it('die vorlage hat sechs aufgaben, alle c mit fernabnahme', () => {
    expect(DEMO_TASKS).toHaveLength(6);
    for (const t of DEMO_TASKS) expect(t.remoteAcceptance, t.id).toBe(t.category === 'C');
  });
});

describe('neues modell', () => {
  const model = buildModel(draft(), 'm-1', '2026-11-29T00:00:00.000Z', MANUFACTURER, codeOf);

  it('trägt keinen zusatz fiktiv, ein eingetippter zusatz wird entfernt', () => {
    expect(model.name).toEqual({ de: 'VM-300', en: 'VM-300', id: 'VM-300' });
    expect(buildModel(draft({ name: 'VM-300 (fiktiv)' }), 'm', '', MANUFACTURER, codeOf).name.de).toBe('VM-300');
    expect(model.manufacturer.de).not.toContain('(fiktiv)');
  });

  it('verknüpft fehlercodes mit vorhandenen anleitungen', () => {
    expect(model.errorCodes.map((c) => [c.code, c.instructionId])).toEqual([
      ['E-204', 'vm-200-e204'],
      ['E-900', undefined],
    ]);
  });

  it('legt maschinen mit werk und garantie an', () => {
    expect(buildMachines(draft(), 'm-1', '2026-11-29T00:00:00.000Z')).toEqual([
      { serial: 'VM300-0001', modelId: 'm-1', plantId: 'demo-plant', warrantyUntil: '2028-11-29', createdAt: '2026-11-29T00:00:00.000Z' },
    ]);
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
  });

  it('führt der qr-code zur maschine', () => {
    expect(machineUrl('https://demo.local', 'VM300-0001')).toBe('https://demo.local/machine/VM300-0001');
  });
});

describe('regeln je modell', () => {
  const knife = BUILTIN_INSTRUCTIONS.find((i) => i.id === 'vm-200-knife')!;
  const strict = buildModel(
    draft({ tasks: DEMO_TASKS.map((t) => (t.id === knife.id ? changeTask(t, { category: 'C' }) : t)) }),
    'm-1',
    '2026-11-29T00:00:00.000Z',
    MANUFACTURER,
    codeOf,
  );
  const machines = [...BUILTIN_MACHINES, ...buildMachines(draft(), 'm-1', '2026-11-29T00:00:00.000Z')];
  const models = [BUILTIN_MODEL, strict];

  it('dieselbe anleitung kann je modell anders eingestuft sein', () => {
    const on200 = applyModelRules(knife, BUILTIN_MODEL);
    const on300 = applyModelRules(knife, strict);
    expect(canOpen({ level: 2 }, on200).allowed).toBe(true);
    expect(canOpen({ level: 2 }, on300)).toMatchObject({ allowed: false, neededLevel: 3 });
    expect(finishStatus(on200)).toBe('done');
    expect(finishStatus(on300)).toBe('awaitingAcceptance');
    // die anleitung selbst bleibt unverändert
    expect(knife.category).toBe('B');
    expect(applyModelRules(knife, undefined)).toBe(knife);
  });

  it('nimmt die gescannte maschine, wenn die anleitung dazu passt', () => {
    expect(machineFor(knife, machines, models, 'VM300-0001')?.serial).toBe('VM300-0001');
    expect(canonicalMachineId('VM200-0002')).toBe('200-2023-00417');
    expect(machineFor(knife, machines, models, null)?.serial).toBe('200-2023-00417');
    expect(machineFor(knife, machines, models, 'gibt-es-nicht')?.serial).toBe('200-2023-00417');
    // ein modell ohne diese aufgabe passt nicht
    const without = { ...strict, tasks: [] };
    expect(machineFor(knife, machines, [BUILTIN_MODEL, without], 'VM300-0001')?.serial).toBe('200-2023-00417');
  });

  it('ordnet alte einträge ohne seriennummer der ersten vm-200 zu', () => {
    expect(canonicalMachineId('vm-200')).toBe('200-2023-00417');
    expect(canonicalMachineId(undefined)).toBe('200-2023-00417');
    expect(canonicalMachineId('VM300-0001')).toBe('VM300-0001');
  });
});
