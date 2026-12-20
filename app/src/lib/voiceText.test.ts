import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../data/library';
import type { VoiceManifest } from './voiceManifest';
import { joinSentences, stepUtterance, textUtterance, voiceKey } from './voiceText';

describe('vorlesetext', () => {
  it('verbindet sätze mit genau einem satzzeichen', () => {
    expect(joinSentences(['Schrauben lösen', 'Gefahr: Spannung.', undefined, 'Messwert notieren.'])).toBe('Schrauben lösen. Gefahr: Spannung. Messwert notieren.');
    expect(joinSentences(['Titel:', 'Text'])).toBe('Titel: Text');
  });

  it('entfernt die markierung maschineller übersetzung und doppelte leerzeichen', () => {
    expect(textUtterance('[MT]  Linse   reinigen ')).toBe('Linse reinigen');
    expect(textUtterance(textUtterance('[MT] Linse reinigen'))).toBe('Linse reinigen');
  });

  it('gibt jedem text je sprache einen festen, eigenen schlüssel', () => {
    expect(voiceKey('de', 'Linse reinigen')).toBe(voiceKey('de', 'Linse reinigen'));
    expect(voiceKey('de', 'Linse reinigen')).not.toBe(voiceKey('id', 'Linse reinigen'));
    expect(voiceKey('de', 'Linse reinigen')).toMatch(/^[0-9a-z]+$/);
    const keys = new Set(LIBRARY.flatMap((ins) => ins.steps.flatMap((s) => (['de', 'en', 'id'] as const).map((l) => voiceKey(l, stepUtterance(s, l))))));
    const texts = new Set(LIBRARY.flatMap((ins) => ins.steps.flatMap((s) => (['de', 'en', 'id'] as const).map((l) => `${l}|${stepUtterance(s, l)}`))));
    expect(keys.size).toBe(texts.size);
  });

  it('findet jede datei aus dem verzeichnis der ansagen', () => {
    const manifest = JSON.parse(readFileSync(new URL('../data/voice-manifest.json', import.meta.url), 'utf8')) as VoiceManifest;
    for (const e of Object.values(manifest.entries)) expect(existsSync(new URL(`../../public/voice/${e.f}`, import.meta.url)), e.f).toBe(true);
  });
});
