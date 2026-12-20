import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, parseProfile } from './profile';

const none = { role: null, level: null, k3: null };

describe('profil', () => {
  it('gilt ohne speicherstand als vorgabe ohne rolle', () => {
    expect(parseProfile(null, none)).toEqual(DEFAULT_PROFILE);
  });

  it('liest rolle, stufe und lizenz', () => {
    const p = { role: 'partner' as const, level: 3 as const, k3LicenceNumber: 'K3-DEMO-0001' };
    expect(parseProfile(JSON.stringify(p), none)).toEqual(p);
  });

  it('übernimmt die alten einzelschlüssel, der experte wird zum meister', () => {
    expect(parseProfile(null, { role: 'expert', level: '3', k3: 'K3-DEMO-0001' })).toEqual({
      role: 'master',
      level: 3,
      k3LicenceNumber: 'K3-DEMO-0001',
    });
  });

  it('verwirft ungültige werte', () => {
    expect(parseProfile('{kaputt', none)).toEqual(DEFAULT_PROFILE);
    expect(parseProfile('null', none)).toEqual(DEFAULT_PROFILE);
    expect(parseProfile(JSON.stringify({ role: 'chef', level: 9, k3LicenceNumber: 5 }), none)).toEqual(DEFAULT_PROFILE);
  });
});
