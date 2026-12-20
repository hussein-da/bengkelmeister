import { describe, expect, it } from 'vitest';
import { simulateTranslation } from './translate';

describe('simulierte übersetzung', () => {
  it('ersetzt glossarbegriffe ohne hinweis im text', () => {
    const t = simulateTranslation('Schutzhaube öffnen');
    expect(t.de).toBe('Schutzhaube öffnen');
    expect(t.en).toBe('guard hood open');
    expect(t.id).toBe('tutup pelindung buka');
  });

  it('nimmt den längeren begriff zuerst', () => {
    expect(simulateTranslation('Sensorlinse').en).toContain('sensor lens');
  });

  it('lässt unbekannte wörter stehen', () => {
    expect(simulateTranslation('Dreimal klopfen').en).toContain('Dreimal klopfen');
  });
});

describe('vorlesetext', () => {
  it('entfernt nur den simulationshinweis am anfang', async () => {
    const { stripSimulatedMarker } = await import('./translate');
    expect(stripSimulatedMarker('[Translation simulated] guard hood open')).toBe('guard hood open');
    expect(stripSimulatedMarker('Open the hood [now]')).toBe('Open the hood [now]');
  });
});
