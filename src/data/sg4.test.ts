import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { posesBeforeStep } from '../lib/instruction';
import { safetyLevel } from '../lib/safety';
import { trainingSteps } from '../lib/training';
import { setupFor } from './training';
import { PART_IDS, SG_PART_IDS } from '../lib/types';
import { BUILTIN_MACHINES } from './machines';
import { HOME_POSES } from './parts';
import { PLANTS } from './plants';
import { SG, SG_INSTRUCTIONS, SG_MACHINE, SG_MODEL } from './sg4';

// prüft die inhalte des stromaggregats sg-4000 (aus content/sg-4/ importiert)
const file = (src: string) => `public/${src.split('?')[0]}`;

describe('sg-4000 (stromaggregat)', () => {
  it('hat eine feste seriennummer im format des typenschilds und gehört zu einem werk', () => {
    expect(SG_MACHINE.serial).toMatch(/^SG4-\d{4}-\d{5}$/);
    expect(BUILTIN_MACHINES.some((m) => m.serial === SG_MACHINE.serial)).toBe(true);
    expect(PLANTS.find((p) => p.id === SG_MACHINE.plantId)).toBeTruthy();
  });

  it('trägt einen erfundenen hersteller und keine hinweise auf demo oder platzhalter', () => {
    for (const l of ['en', 'id', 'de'] as const) {
      expect(SG_MODEL.manufacturer[l]).toBe('Norden Energietechnik GmbH');
      expect(`${SG.name[l]} ${SG.type[l]}`).not.toMatch(/fiktiv|fictional|fiktif|demo|platzhalter|placeholder|contoh/i);
    }
  });

  it('kennt alle sg-teile, mit position und kamera', () => {
    for (const id of SG_PART_IDS) {
      expect(PART_IDS as readonly string[]).toContain(id);
      expect(HOME_POSES[id].position, id).toHaveLength(3);
      // lockout: die kamera zeigt stecker und ablageplatz zugleich, sie zielt auf die mitte dazwischen
      const aim = id === 'sg_plug' ? SG.parts[id].position.map((v, k) => (v + SG.lockout.plugTarget[k]) / 2) : SG.parts[id].position;
      SG.parts[id].camera.target.forEach((v, k) => expect(v, id).toBeCloseTo(aim[k], 2));
    }
  });

  it('stuft sicherheitstexte in allen sprachen gleich ein (gefahr, warnung, hinweis)', () => {
    const notes = SG_INSTRUCTIONS.flatMap((i) => i.steps.flatMap((s) => (s.safety ? [s.safety] : [])));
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

  it('beginnt jede anleitung mit dem lockout und nutzt nur sg-teile', () => {
    expect(SG_INSTRUCTIONS.length).toBeGreaterThan(0);
    for (const ins of SG_INSTRUCTIONS) {
      expect(ins.machineId).toBe(SG.id);
      expect(ins.steps[0].lockout).toBe(true);
      for (const s of ins.steps) expect(SG_PART_IDS as readonly string[]).toContain(s.part);
    }
  });

  it('lässt am ende alle teile in der grundpose', () => {
    for (const ins of SG_INSTRUCTIONS) {
      const end = posesBeforeStep(ins, ins.steps.length, HOME_POSES);
      for (const id of SG_PART_IDS) end[id].position.forEach((v, i) => expect(v, `${ins.id} ${id}`).toBeCloseTo(HOME_POSES[id].position[i]));
    }
  });

  it('übt den lockout als stecker des verbrauchers ziehen und ablegen', () => {
    for (const ins of SG_INSTRUCTIONS) {
      const plan = trainingSteps(ins, setupFor(ins));
      expect(plan[0].tasks).toEqual([expect.objectContaining({ kind: 'move', body: 'sg_plug' })]);
      const t = plan[0].tasks[0];
      if (t.kind === 'move') expect(t.target.position).toEqual(SG.lockout.plugTarget);
      for (const s of plan.slice(1)) expect(s.tasks.length, `${ins.id} ${s.stepIndex}`).toBeGreaterThan(0);
    }
  });

  it('liefert modell und alle bauteil-dateien, zusammen unter 20 mb', () => {
    expect(SG.model, 'Modell fehlt').not.toBeNull();
    expect(existsSync(file(SG.model!.src))).toBe(true);
    for (const src of Object.values(SG.model!.parts)) expect(existsSync(file(src!)), src).toBe(true);
    expect(SG.assets.reduce((s, a) => s + a.bytes, 0)).toBeLessThan(20 * 1024 * 1024);
  });
});
