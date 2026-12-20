import { describe, expect, it } from 'vitest';
// @ts-expect-error reines javascript-skript ohne typen
import { checkTexts } from '../../scripts/check-texts.mjs';

// stilguide und glossar als test (docs/stilguide-sprache.md, docs/glossar.md): gleiche platzhalter, keine verbotenen
// wörter wie „demo“ oder „fiktiv“ in sichtbaren texten, ein begriff ein wort in allen drei sprachen
describe('texte nach glossar und stilguide', () => {
  it('hat keine fehler', async () => {
    const { count, errors } = (await checkTexts()) as { count: number; errors: string[] };
    expect(count).toBeGreaterThan(1000);
    expect(errors).toEqual([]);
  });
});
