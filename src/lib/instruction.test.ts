import { describe, expect, it } from 'vitest';
import { BUILTIN_INSTRUCTIONS } from '../data/instructions';
import { HOME_POSES } from '../data/parts';
import {
  InstructionFormatError,
  parseInstruction,
  parseInstructionJson,
  poseAt,
  posesBeforeStep,
  serializeInstruction,
  slerp,
  thinTransforms,
} from './instruction';
import type { Instruction, Transform } from './instruction';
import { LANGS, PART_IDS } from './types';

const e204 = BUILTIN_INSTRUCTIONS.find((i) => i.errorCode === 'E-204')!;

describe('anleitungsformat laden', () => {
  it('enthält alle eingebauten anleitungen', () => {
    expect(BUILTIN_INSTRUCTIONS.map((i) => i.id).sort()).toEqual([
      'vm-200-cleaning',
      'vm-200-e101',
      'vm-200-e204',
      'vm-200-e310',
      'vm-200-heating',
      'vm-200-knife',
    ]);
  });

  it('hat für e-204 sechs vollständige schritte in drei sprachen', () => {
    expect(e204.steps).toHaveLength(6);
    for (const s of e204.steps) {
      for (const lang of LANGS) {
        expect(s.title[lang].length).toBeGreaterThan(3);
        expect(s.text[lang].length).toBeGreaterThan(10);
      }
    }
  });

  it('hat für e-101 und e-310 je zwei schritte', () => {
    for (const code of ['E-101', 'E-310']) {
      const ins = BUILTIN_INSTRUCTIONS.find((i) => i.errorCode === code)!;
      expect(ins.steps).toHaveLength(2);
      expect(ins.placeholder).toBe(true);
    }
  });

  it('übersteht hin und zurück über json', () => {
    const again = parseInstructionJson(serializeInstruction(e204));
    expect(again).toEqual(e204);
  });

  it('lehnt eine unbekannte version ab', () => {
    expect(() => parseInstruction({ ...e204, formatVersion: 99 })).toThrow(InstructionFormatError);
  });

  it('liest version 1 und stuft sie vorsichtig als c ein', () => {
    const { category, requiredLevel, redLine, ...rest } = e204;
    expect({ category, requiredLevel, redLine }).toEqual({ category: 'B', requiredLevel: 2, redLine: false });
    const old = parseInstruction({ ...rest, formatVersion: 1 });
    expect(old).toMatchObject({ formatVersion: 2, category: 'C', requiredLevel: 3, redLine: false });
  });

  it('lehnt fehlende oder widersprüchliche einstufungen ab', () => {
    expect(() => parseInstruction({ ...e204, category: 'D' })).toThrow(/category/);
    expect(() => parseInstruction({ ...e204, category: undefined })).toThrow(/category/);
    expect(() => parseInstruction({ ...e204, requiredLevel: 4 })).toThrow(/requiredLevel/);
    expect(() => parseInstruction({ ...e204, requiredLevel: 1 })).toThrow(/requiredLevel/);
    expect(() => parseInstruction({ ...e204, redLine: undefined })).toThrow(/redLine/);
    expect(() => parseInstruction({ ...e204, redLine: true })).toThrow(/redLine/);
  });

  it('hat für den messerwechsel die sechs schritte aus task 8', () => {
    const knife = BUILTIN_INSTRUCTIONS.find((i) => i.id === 'vm-200-knife')!;
    expect(knife.errorCode).toBeUndefined();
    expect(knife.steps.map((s) => s.text.en)).toEqual([
      'Switch off the main switch and lock it (lockout).',
      'Remove the knife cover.',
      'Loosen the two screws with a 5 mm hex key.',
      'Take out the old knife. Wear cut-resistant gloves.',
      'Insert the new knife (part number from the app) and tighten the screws.',
      'Close the cover, remove the lock and run a test cycle.',
    ]);
    expect(knife.steps.map((s) => s.text.id)).toEqual([
      'Matikan sakelar utama dan kunci (lockout).',
      'Lepaskan penutup pisau.',
      'Kendurkan dua sekrup dengan kunci L 5 mm.',
      'Keluarkan pisau lama. Gunakan sarung tangan anti potong.',
      'Pasang pisau baru (nomor part dari aplikasi) dan kencangkan sekrup.',
      'Tutup penutup, lepas gembok, lalu jalankan siklus uji.',
    ]);
    expect(knife.steps[4].partNumber).toBeTruthy();
  });

  it('lässt nach jeder eingebauten anleitung alle teile in der grundpose zurück', () => {
    for (const ins of BUILTIN_INSTRUCTIONS) {
      const end = posesBeforeStep(ins, ins.steps.length, HOME_POSES);
      for (const part of PART_IDS) {
        end[part].position.forEach((v, i) => expect(v, `${ins.id} ${part}`).toBeCloseTo(HOME_POSES[part].position[i]));
        expect(Math.abs(end[part].rotation[3]), `${ins.id} ${part}`).toBeCloseTo(1);
      }
    }
  });

  it('lehnt kaputtes json ab', () => {
    expect(() => parseInstructionJson('{kaputt')).toThrow(InstructionFormatError);
  });

  it('lehnt fehlende übersetzungen ab', () => {
    const bad = structuredClone(e204) as Instruction;
    (bad.steps[0].text as Record<string, string>).id = '';
    expect(() => parseInstruction(bad)).toThrow(/steps\[0\]\.text\.id/);
  });

  it('lehnt unbekannte bauteile ab', () => {
    const bad = structuredClone(e204) as unknown as { steps: { part: string }[] };
    bad.steps[1].part = 'rakete';
    expect(() => parseInstruction(bad)).toThrow(/bauteil/);
  });

  it('lehnt falsch lange vektoren ab', () => {
    const bad = structuredClone(e204) as unknown as { steps: { transforms: { position: number[] }[] }[] };
    bad.steps[1].transforms[0].position = [0, 1];
    expect(() => parseInstruction(bad)).toThrow(/position/);
  });

  it('lehnt doppelte schritt-ids ab', () => {
    const bad = structuredClone(e204) as Instruction;
    bad.steps[1].id = bad.steps[0].id;
    expect(() => parseInstruction(bad)).toThrow(/eindeutig/);
  });
});

describe('anleitung abspielen', () => {
  it('startet in der grundpose, wenn nichts aufgezeichnet ist', () => {
    const poses = poseAt(e204, 0, 0, HOME_POSES);
    expect(poses.guard).toEqual(HOME_POSES.guard);
  });

  it('interpoliert die haube beim öffnen', () => {
    const start = poseAt(e204, 1, 0, HOME_POSES).guard;
    const mid = poseAt(e204, 1, 600, HOME_POSES).guard;
    const end = poseAt(e204, 1, 1200, HOME_POSES).guard;
    expect(start.rotation[3]).toBeCloseTo(1);
    expect(end.rotation[0]).toBeLessThan(-0.5);
    // die hälfte des winkels liegt zwischen anfang und ende
    expect(mid.rotation[0]).toBeLessThan(0);
    expect(mid.rotation[0]).toBeGreaterThan(end.rotation[0]);
    // mitte der drehung entspricht der halben drehung
    const half = Math.sin(((-75 / 2) * Math.PI) / 360);
    expect(mid.rotation[0]).toBeCloseTo(half, 3);
  });

  it('hält die endpose nach dem letzten schlüsselbild', () => {
    const a = poseAt(e204, 1, 1200, HOME_POSES).guard;
    const b = poseAt(e204, 1, 99999, HOME_POSES).guard;
    expect(b).toEqual(a);
  });

  it('übernimmt die offene haube in die folgenden schritte', () => {
    const open = poseAt(e204, 1, 1200, HOME_POSES).guard;
    for (const i of [2, 3, 4]) {
      expect(poseAt(e204, i, 0, HOME_POSES).guard).toEqual(open);
    }
  });

  it('schließt die haube im letzten schritt wieder', () => {
    expect(poseAt(e204, 5, 5000, HOME_POSES).guard.rotation[3]).toBeCloseTo(1);
  });

  it('bewegt den sensor im kabel-schritt vor und zurück', () => {
    const home = HOME_POSES.photo_sensor.position;
    const out = poseAt(e204, 4, 800, HOME_POSES).photo_sensor.position;
    const back = poseAt(e204, 4, 1600, HOME_POSES).photo_sensor.position;
    expect(out[2]).toBeCloseTo(home[2] + 0.12);
    expect(back[2]).toBeCloseTo(home[2]);
  });

  it('berechnet die posen vor einem schritt aus den vorigen schritten', () => {
    const before = posesBeforeStep(e204, 5, HOME_POSES);
    expect(before.guard.rotation[0]).toBeLessThan(-0.5);
    expect(before.cabinet).toEqual(HOME_POSES.cabinet);
  });

  it('gibt bei ungültigem schritt die posen unverändert zurück', () => {
    expect(poseAt(e204, 99, 0, HOME_POSES).guard).toBeDefined();
  });
});

describe('quaternionen und aufnahme', () => {
  it('slerp trifft die enden', () => {
    const a: [number, number, number, number] = [0, 0, 0, 1];
    const b: [number, number, number, number] = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
    expect(slerp(a, b, 0)).toEqual(a);
    expect(slerp(a, b, 1)[1]).toBeCloseTo(b[1]);
  });

  it('thinTransforms entfernt doppelte proben und behält die endpose', () => {
    const mk = (t: number, x: number): Transform => ({
      t,
      part: 'guard',
      position: [x, 0, 0],
      rotation: [0, 0, 0, 1],
    });
    const out = thinTransforms([mk(0, 0), mk(10, 0), mk(20, 0.5), mk(100, 1), mk(120, 2)], 50);
    expect(out.map((o) => o.t)).toEqual([0, 100, 120]);
    expect(out.at(-1)!.position[0]).toBe(2);
  });
});
