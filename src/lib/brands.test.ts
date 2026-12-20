import { describe, expect, it } from 'vitest';
import { BRANDS, brandById } from '../data/brands';
import { BUILTIN_MODELS } from '../data/machines';
import { modelsOf } from './machines';

// das portal eines herstellers zeigt nur seine eigenen maschinen (entscheidung 09.12.: bortheim und bs-1 im pitch)
describe('maschinen je hersteller', () => {
  it('zeigt bortheim nur die bs-1 und merovia nur die vm-200', () => {
    expect(modelsOf(BUILTIN_MODELS, brandById('bortheim').name).map((m) => m.id)).toEqual(['bs-1']);
    expect(modelsOf(BUILTIN_MODELS, brandById('merovia').name).map((m) => m.id)).toEqual(['vm-200']);
  });

  it('jedes eingebaute modell gehört genau einem hersteller, keines zwei', () => {
    for (const m of BUILTIN_MODELS) expect(BUILTIN_MODELS.filter((x) => x.manufacturer.de === m.manufacturer.de).length, m.id).toBe(1);
  });

  it('beginnt mit bortheim, alte kennungen führen zur neuen gestaltung', () => {
    expect(brandById(null).id).toBe('bortheim');
    expect(brandById('muster').id).toBe('merovia');
    expect(brandById('beispiel').id).toBe('bortheim');
    for (const b of BRANDS) expect(b.id).not.toMatch(/muster|beispiel|contoh|demo/);
  });
});
