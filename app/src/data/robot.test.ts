import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { posesBeforeStep } from '../lib/instruction';
import { safetyLevel } from '../lib/safety';
import { trainingSteps } from '../lib/training';
import { setupFor } from './training';
import { PART_IDS, RA_PART_IDS } from '../lib/types';
import { BUILTIN_MACHINES } from './machines';
import { HOME_POSES } from './parts';
import { PLANTS } from './plants';
import { RA, RA_INSTRUCTIONS, RA_MACHINE, RA_MODEL } from './robot';

// prüft die inhalte des roboterarms ra-6 (aus content/ra-6/ importiert)
const file = (src: string) => `public/${src.split('?')[0]}`;

describe('ra-6 (roboterarm)', () => {
  it('hat eine feste seriennummer im format des typenschilds und gehört zu einem werk', () => {
    expect(RA_MACHINE.serial).toMatch(/^RA6-\d{4}-\d{5}$/);
    expect(BUILTIN_MACHINES.some((m) => m.serial === RA_MACHINE.serial)).toBe(true);
    expect(PLANTS.find((p) => p.id === RA_MACHINE.plantId)).toBeTruthy();
  });

  it('trägt einen erfundenen hersteller und keine hinweise auf demo oder platzhalter', () => {
    for (const l of ['en', 'id', 'de'] as const) {
      expect(RA_MODEL.manufacturer[l]).toBe('Kestrel Automation GmbH');
      expect(`${RA.name[l]} ${RA.type[l]}`).not.toMatch(/fiktiv|fictional|fiktif|demo|platzhalter|placeholder|contoh/i);
    }
  });

  it('kennt alle ra-teile, mit position und kamera', () => {
    for (const id of RA_PART_IDS) {
      expect(PART_IDS as readonly string[]).toContain(id);
      expect(HOME_POSES[id].position, id).toHaveLength(3);
      // lockout: die kamera zeigt stecker und ablageplatz zugleich, sie zielt auf die mitte dazwischen
      const aim = id === 'ra_plug' ? RA.parts[id].position.map((v, k) => (v + RA.lockout.plugTarget[k]) / 2) : RA.parts[id].position;
      RA.parts[id].camera.target.forEach((v, k) => expect(v, id).toBeCloseTo(aim[k], 2));
    }
  });

  it('stuft sicherheitstexte in allen sprachen gleich ein (gefahr, warnung, hinweis)', () => {
    const notes = RA_INSTRUCTIONS.flatMap((i) => i.steps.flatMap((s) => (s.safety ? [s.safety] : [])));
    expect(notes.length).toBeGreaterThan(0);
    for (const n of notes) {
      const level = safetyLevel(n);
      expect(n.en, n.en).toMatch(/^(Danger|Warning|Notice):/);
      expect(safetyLevel({ en: n.de, id: n.de, de: n.de }), n.de).toBe(level);
      expect(n.de).toMatch(/^(Gefahr|Warnung|Hinweis):/);
      expect(n.id).toMatch(/^(Bahaya|Peringatan|Perhatian):/);
      expect({ danger: 'Bahaya', warning: 'Peringatan', notice: 'Perhatian' }[level]).toBe(n.id.split(':')[0]);
    }
  });

  it('beginnt jede anleitung mit dem lockout und nutzt nur ra-teile', () => {
    expect(RA_INSTRUCTIONS.length).toBeGreaterThan(0);
    for (const ins of RA_INSTRUCTIONS) {
      expect(ins.machineId).toBe(RA.id);
      expect(ins.steps[0].lockout).toBe(true);
      for (const s of ins.steps) expect(RA_PART_IDS as readonly string[]).toContain(s.part);
    }
  });

  it('lässt am ende alle teile in der grundpose', () => {
    for (const ins of RA_INSTRUCTIONS) {
      const end = posesBeforeStep(ins, ins.steps.length, HOME_POSES);
      for (const id of RA_PART_IDS) end[id].position.forEach((v, i) => expect(v, `${ins.id} ${id}`).toBeCloseTo(HOME_POSES[id].position[i]));
    }
  });

  it('übt den lockout als netzstecker der steuerung ziehen und ablegen', () => {
    for (const ins of RA_INSTRUCTIONS) {
      const plan = trainingSteps(ins, setupFor(ins));
      expect(plan[0].tasks).toEqual([expect.objectContaining({ kind: 'move', body: 'ra_plug' })]);
      const t = plan[0].tasks[0];
      if (t.kind === 'move') expect(t.target.position).toEqual(RA.lockout.plugTarget);
      for (const s of plan.slice(1)) expect(s.tasks.length, `${ins.id} ${s.stepIndex}`).toBeGreaterThan(0);
    }
  });

  it('liefert modell und alle bauteil-dateien, zusammen unter 20 mb', () => {
    expect(RA.model, 'Modell fehlt').not.toBeNull();
    expect(existsSync(file(RA.model!.src))).toBe(true);
    for (const src of Object.values(RA.model!.parts)) expect(existsSync(file(src!)), src).toBe(true);
    expect(RA.assets.reduce((s, a) => s + a.bytes, 0)).toBeLessThan(20 * 1024 * 1024);
  });
});
