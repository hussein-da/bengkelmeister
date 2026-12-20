import { describe, expect, it } from 'vitest';
import { pseudoLocalize } from './pseudo';

describe('pseudo-lokalisierung', () => {
  it('macht texte mindestens 40 prozent länger', () => {
    for (const s of ['Maschine scannen', 'Hi', 'Schutzhaube vollständig schließen und Testlauf starten']) {
      expect(pseudoLocalize(s).length).toBeGreaterThanOrEqual(Math.ceil(s.length * 1.4));
    }
  });

  it('ersetzt vokale durch akzentzeichen und lässt ziffern stehen', () => {
    expect(pseudoLocalize('E-204 open')).toContain('É-204 öpéñ');
  });
});
