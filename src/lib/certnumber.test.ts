import { describe, expect, it } from 'vitest';
import { certNumber, sealNumber } from './certnumber';

describe('zertifikatsnummer', () => {
  it('hat das format BM-jahr-land-sechs ziffern und bleibt gleich', () => {
    const n = certNumber('abc123', 2, '2026-12-07T10:00:00.000Z');
    expect(n).toMatch(/^BM-2026-ID-\d{6}$/);
    expect(certNumber('abc123', 2, '2026-12-07T10:00:00.000Z')).toBe(n);
  });
  it('unterscheidet stufen', () => {
    expect(certNumber('abc123', 1, '2026-01-01')).not.toBe(certNumber('abc123', 2, '2026-01-01'));
  });
  it('siegelnummer hat das format BM-S-jahr-land-sechs ziffern und unterscheidet werkstätten', () => {
    expect(sealNumber('cv-teknik-maju', '2026-03-01')).toMatch(/^BM-S-2026-ID-\d{6}$/);
    expect(sealNumber('cv-teknik-maju', '2026-03-01')).toBe(sealNumber('cv-teknik-maju', '2026-03-01'));
    expect(sealNumber('cv-teknik-maju', '2026-03-01')).not.toBe(sealNumber('cv-sinar-servis', '2026-03-01'));
  });
});
