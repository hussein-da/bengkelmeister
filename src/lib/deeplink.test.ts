import { describe, expect, it } from 'vitest';
import { MODULES } from '../data/modules';
import { CONSUMED_PARAMS, readLinkParams, stripParams } from './deeplink';
import { EMPTY_LEARNING, certifiedLevel } from './learning';
import { ONBOARDING, ROLE_NAV, pathForRole } from './nav';
import { clearAppKeys } from './reset';

describe('deep-links', () => {
  it('liest sprache und rolle aus dem link', () => {
    expect(readLinkParams('?lang=id&role=technician')).toEqual({ lang: 'id', role: 'technician' });
    expect(readLinkParams('?lang=DE&role=Meister')).toEqual({ lang: 'de', role: 'master' });
    expect(readLinkParams('?lang=fr&role=boss')).toEqual({});
    expect(readLinkParams('')).toEqual({});
  });

  it('entfernt nur die ausgewerteten schalter', () => {
    expect(stripParams('?lang=id&role=technician&test=T1-03&key=abc&dev=1', CONSUMED_PARAMS)).toBe('?dev=1');
    expect(stripParams('?lang=id', CONSUMED_PARAMS)).toBe('');
  });

  it('führt nach dem onboarding zum ursprünglichen ziel, wenn es zur rolle passt', () => {
    expect(pathForRole('technician', '/machine/200-2023-00417')).toBe('/machine/200-2023-00417');
    expect(pathForRole('technician', '/check/abc')).toBe('/check/abc');
    expect(pathForRole('manufacturer', '/machine/200-2023-00417')).toBe(ROLE_NAV.manufacturer.home);
    expect(pathForRole('master', '/master/call/3')).toBe('/master/call/3');
    expect(pathForRole('partner', ONBOARDING)).toBe(ROLE_NAV.partner.home);
    expect(pathForRole('technician', null)).toBe('/');
  });
});

describe('zertifikat und zurücksetzen', () => {
  it('stellt für eine von hand gesetzte stufe kein zertifikat aus', () => {
    expect(certifiedLevel(3, 2, EMPTY_LEARNING, MODULES)).toBe(2);
    expect(certifiedLevel(2, 2, EMPTY_LEARNING, MODULES)).toBe(2);
    // von hand niedriger gesetzt: nicht mehr als eingestellt
    expect(certifiedLevel(1, 2, EMPTY_LEARNING, MODULES)).toBe(1);
  });

  it('behält beim zurücksetzen die entwicklerwerkzeuge', () => {
    const data = new Map([
      ['bm.dev', '1'],
      ['bm.profile', '{}'],
      ['other', 'x'],
    ]);
    const storage = {
      get length() {
        return data.size;
      },
      key: (i: number) => [...data.keys()][i] ?? null,
      removeItem: (k: string) => void data.delete(k),
    };
    expect(clearAppKeys(storage)).toBe(1);
    expect([...data.keys()].sort()).toEqual(['bm.dev', 'other']);
  });
});
