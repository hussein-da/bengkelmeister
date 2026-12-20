import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PARTNERS } from '../data/partners';

// ein einfacher speicher statt des browsers
let data: Record<string, string>;
beforeEach(() => {
  data = {};
  vi.stubGlobal('localStorage', { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => (data[k] = v), removeItem: (k: string) => delete data[k] });
});
afterEach(() => vi.unstubAllGlobals());

describe('werkstatt für siegel und lernpfad', () => {
  it('ist ohne wahl die erste und merkt sich eine gewählte, unbekannte fallen zurück', async () => {
    const { sealPartnerId, setSealPartner } = await import('./acceptances');
    expect(sealPartnerId()).toBe(PARTNERS[0].id);
    setSealPartner(PARTNERS[2].id);
    expect(sealPartnerId()).toBe(PARTNERS[2].id);
    setSealPartner('gibt-es-nicht');
    expect(sealPartnerId()).toBe(PARTNERS[2].id);
    data['bm.sealPartner'] = 'kaputt';
    expect(sealPartnerId()).toBe(PARTNERS[0].id);
  });
});
