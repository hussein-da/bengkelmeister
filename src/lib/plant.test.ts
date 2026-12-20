import { describe, expect, it } from 'vitest';
import { BUILTIN_MACHINES } from '../data/machines';
import { DEFAULT_PLANT, parsePlants, plantRules } from './plant';

describe('regeln je werk', () => {
  it('sind ohne einstellung ohne handyverbot', () => {
    expect(plantRules(parsePlants(null), 'a')).toEqual(DEFAULT_PLANT);
  });

  it('gelten je werk getrennt', () => {
    const plants = parsePlants(JSON.stringify({ a: { phoneBan: true }, b: { phoneBan: false } }));
    expect(plantRules(plants, 'a').phoneBan).toBe(true);
    expect(plantRules(plants, 'b').phoneBan).toBe(false);
    expect(plantRules(plants, 'c').phoneBan).toBe(false);
  });

  it('gelten für das werk der maschine, ein anderes werk bleibt ohne handyverbot', () => {
    const plants = parsePlants(JSON.stringify({ 'plant-bekasi': { phoneBan: true } }));
    const ban = (serial: string) => plantRules(plants, BUILTIN_MACHINES.find((m) => m.serial === serial)!.plantId).phoneBan;
    // der roboter ra-6 steht im werk bekasi, die vm-200 im werk cikarang
    expect(ban('RA6-2024-00231')).toBe(true);
    expect(ban('200-2023-00417')).toBe(false);
  });

  it('verwerfen kaputte einträge', () => {
    expect(parsePlants('{kaputt')).toEqual({});
    expect(parsePlants('null')).toEqual({});
    expect(plantRules(parsePlants('{"a":{"phoneBan":"ja"},"b":5}'), 'a').phoneBan).toBe(false);
  });
});
