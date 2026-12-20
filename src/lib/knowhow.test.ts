import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BUILTIN_INSTRUCTIONS } from '../data/instructions';
import { MODULES } from '../data/modules';
import { dimensionsIn, isDeviceId, newDeviceId, watermarkText } from './knowhow';
import { LANGS } from './types';
import type { L10n } from './types';

describe('wasserzeichen', () => {
  it('nennt rolle, gerät und zeit, aber keine person', () => {
    const text = watermarkText({ role: 'Techniker', device: 'BM-7K2P', date: '29.11.2026', time: '20:15' });
    for (const part of ['Techniker', 'BM-7K2P', '29.11.2026', '20:15']) expect(text).toContain(part);
    expect(text).toBe('Techniker · BM-7K2P · 29.11.2026 20:15');
  });

  it('hat eine kurze gerätekennung ohne verwechselbare zeichen', () => {
    for (let i = 0; i < 200; i++) expect(isDeviceId(newDeviceId())).toBe(true);
    expect(newDeviceId(() => 0)).toBe('BM-AAAA');
    expect(newDeviceId(() => 0.999)).toBe('BM-9999');
    for (const bad of [null, '', 'BM-12', 'BM-OOOO', 'Budi']) expect(isDeviceId(bad)).toBe(false);
  });

  it('liegt auf anleitung, übung und training', () => {
    const source = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
    // die übung nutzt denselben bildschirm wie die anleitung
    expect(source('../screens/Guide.tsx')).toContain('<Watermark />');
    expect(source('../screens/Learn.tsx')).toContain('<GuideScreen');
    expect(source('../screens/Training.tsx')).toContain('<Watermark />');
    // im headset auf der tafel und vor der maschine
    expect(source('../scene/TrainingScene.tsx')).toContain('<SceneMark');
    expect(source('../scene/TextPanel.tsx')).toContain('watermark');
  });
});

describe('maße', () => {
  it('werden erkannt', () => {
    for (const text of ['5 mm', '5-mm-Schlüssel', '12,5 cm', '0.3 m', '2 inch', '3 Zoll', 'Ø 20', '⌀8', 'Schraube M6', '20 x 30', '100×50 mm']) expect(dimensionsIn(text).length, text).toBeGreaterThan(0);
  });

  it('werden nicht mit teilenummern, schritten oder zeiten verwechselt', () => {
    for (const text of ['VM200-HE-01', 'VM-200', 'E-204', 'Schritt 3 von 6', '2 Minuten', '13:00 WIB', '148,5 °C', 'zwei Schrauben', 'VM200-M6-01', '3 Maschinen', '27 Std.']) expect(dimensionsIn(text), text).toEqual([]);
  });

  // der schlüssel ist ein werkzeug, kein bauteil. der satz steht wörtlich in task 8 der case study
  const TOOL_SIZES = new Set(['vm-200-knife/s3']);

  it('stehen in keiner eingebauten anleitung, bauteile haben nur teilenummern', () => {
    const found: string[] = [];
    for (const ins of BUILTIN_INSTRUCTIONS) {
      for (const s of ins.steps) {
        if (s.partNumber) expect(s.partNumber).toMatch(/^VM200-[A-Z]{2}-\d{2}$/);
        for (const text of [s.title, s.text, s.safety].filter((x): x is L10n => x !== undefined)) {
          for (const lang of LANGS) for (const d of dimensionsIn(text[lang])) found.push(`${ins.id}/${s.id}:${d}`);
        }
      }
      for (const lang of LANGS) expect(dimensionsIn(ins.title[lang]), ins.id).toEqual([]);
    }
    expect(found.filter((x) => !TOOL_SIZES.has(x.split(':')[0]))).toEqual([]);
    // die ausnahme bleibt eng: nur die schlüsselweite, einmal je sprache
    expect(found).toHaveLength(3);
    for (const x of found) expect(x).toMatch(/5[\s-]mm$/);
  });

  it('stehen in keinem lernmodul', () => {
    for (const m of MODULES) {
      for (const text of [m.title, ...m.questions.flatMap((q) => [q.text, q.why, ...q.options])]) for (const lang of LANGS) expect(dimensionsIn(text[lang]), m.id).toEqual([]);
    }
  });
});
