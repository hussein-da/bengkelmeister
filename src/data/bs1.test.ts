import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { posesBeforeStep } from '../lib/instruction';
import { safetyLevel } from '../lib/safety';
import { trainingSteps } from '../lib/training';
import { setupFor } from './training';
import { BS_PART_IDS } from '../lib/types';
import { BS1, BS1_INSTRUCTIONS, BS1_MACHINE, BS1_MODEL } from './bs1';
import { BUILTIN_MACHINES } from './machines';
import { HOME_POSES } from './parts';
import { PLANTS } from './plants';

// prüft die inhalte der echten maschine, egal ob platzhalter oder aus content/bs-1/ importiert
const file = (src: string) => `public/${src.split('?')[0]}`;

describe('bs-1 (werkstatt bandung)', () => {
  it('hat eine feste seriennummer, die auf jedem gerät bekannt ist', () => {
    expect(BS1_MACHINE.serial).toBe('BS1-2021-00088');
    expect(BUILTIN_MACHINES.some((m) => m.serial === 'BS1-2021-00088')).toBe(true);
    expect(PLANTS.find((p) => p.id === BS1_MACHINE.plantId)).toBeTruthy();
  });

  it('trägt einen erfundenen hersteller und keine hinweise auf platzhalter', () => {
    for (const l of ['en', 'id', 'de'] as const) {
      expect(BS1_MODEL.manufacturer[l]).toBe('Bortheim Maschinenbau AG');
      expect(BS1.type[l]).not.toMatch(/anonym|dianonimkan|platzhalter|placeholder|contoh/i);
    }
  });

  it('stuft sicherheitstexte in allen sprachen gleich ein (gefahr, warnung, hinweis)', () => {
    const notes = BS1_INSTRUCTIONS.flatMap((i) => i.steps.flatMap((s) => (s.safety ? [s.safety] : [])));
    for (const n of notes) {
      const level = safetyLevel(n);
      expect(n.en, n.en).toMatch(/^(Danger|Warning|Notice):/);
      expect(safetyLevel({ en: n.de, id: n.de, de: n.de }), n.de).toBe(level);
      expect(n.de).toMatch(/^(Gefahr|Warnung|Hinweis):/);
      expect(n.id).toMatch(/^(Bahaya|Peringatan|Perhatian):/);
      expect({ danger: 'Bahaya', warning: 'Peringatan', notice: 'Perhatian' }[level]).toBe(n.id.split(':')[0]);
    }
  });

  it('beginnt jede anleitung mit dem lockout und nutzt nur bs-teile', () => {
    expect(BS1_INSTRUCTIONS.length).toBeGreaterThan(0);
    for (const ins of BS1_INSTRUCTIONS) {
      expect(ins.machineId).toBe(BS1.id);
      expect(ins.steps[0].lockout).toBe(true);
      expect(ins.steps.length).toBeGreaterThanOrEqual(2);
      for (const s of ins.steps) expect(BS_PART_IDS as readonly string[]).toContain(s.part);
    }
  });

  it('lässt am ende alle teile in der grundpose', () => {
    for (const ins of BS1_INSTRUCTIONS) {
      const end = posesBeforeStep(ins, ins.steps.length, HOME_POSES);
      for (const id of BS_PART_IDS) end[id].position.forEach((v, i) => expect(v, `${ins.id} ${id}`).toBeCloseTo(HOME_POSES[id].position[i]));
    }
  });

  it('findet jede datei, auf die die anleitung oder das modell zeigt', () => {
    for (const ins of BS1_INSTRUCTIONS) for (const s of ins.steps) for (const m of s.media ?? []) expect(existsSync(file(m.src)), m.src).toBe(true);
    for (const a of BS1.assets) expect(existsSync(file(a.src)), a.src).toBe(true);
    if (BS1.model) {
      expect(existsSync(file(BS1.model.src))).toBe(true);
      for (const src of Object.values(BS1.model.parts)) expect(existsSync(file(src!))).toBe(true);
    }
  });

  it('übt den lockout als netzstecker ziehen und ablegen', () => {
    for (const ins of BS1_INSTRUCTIONS) {
      const plan = trainingSteps(ins, setupFor(ins));
      expect(plan[0].tasks).toEqual([expect.objectContaining({ kind: 'move', body: 'bs_plug' })]);
      const t = plan[0].tasks[0];
      if (t.kind === 'move') expect(t.target.position).toEqual(BS1.lockout.plugTarget);
      // jeder weitere schritt hat eine aufgabe
      for (const s of plan.slice(1)) expect(s.tasks.length, `${ins.id} ${s.stepIndex}`).toBeGreaterThan(0);
    }
  });

  it('bleibt mit allen dateien zum offline-laden unter 20 mb', () => {
    expect(BS1.assets.reduce((s, a) => s + a.bytes, 0)).toBeLessThan(20 * 1024 * 1024);
  });
});
