import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { XR_ASSET_DIR, XR_PROFILES, xrAssetOptions } from './xrAssets';

const dir = join('public', XR_ASSET_DIR);

describe('controller- und handmodelle im eigenen build', () => {
  it('liegen lokal, mit liste, profil und modell je hand', () => {
    const list = JSON.parse(readFileSync(join(dir, 'profilesList.json'), 'utf8')) as Record<string, { path: string }>;
    for (const id of XR_PROFILES) expect(list[id], id).toBeTruthy();
    for (const [id, { path }] of Object.entries(list)) {
      expect(existsSync(join(dir, path)), `${id} → ${path}`).toBe(true);
      const profile = JSON.parse(readFileSync(join(dir, path), 'utf8')) as { layouts: Record<string, { assetPath?: string }> };
      for (const layout of Object.values(profile.layouts)) if (layout.assetPath) expect(existsSync(join(dir, path, '..', layout.assetPath)), `${id} ${layout.assetPath}`).toBe(true);
    }
    for (const side of ['left', 'right']) expect(existsSync(join(dir, 'generic-hand', `${side}.glb`))).toBe(true);
    expect(existsSync(join(dir, 'LICENSE.md'))).toBe(true);
  });

  it('ohne draco und meshopt (csp)', () => {
    for (const id of XR_PROFILES)
      for (const side of ['left', 'right']) {
        const b = readFileSync(join(dir, id, `${side}.glb`));
        const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')) as { extensionsUsed?: string[] };
        expect((json.extensionsUsed ?? []).filter((e) => /draco|meshopt/i.test(e)), `${id} ${side}`).toEqual([]);
      }
  });

  it('zeigen auf den eigenen server, nicht auf ein cdn', () => {
    const o = xrAssetOptions();
    expect(o.baseAssetPath).toMatch(/\/models\/xr\/$/);
    expect(o.baseAssetPath).not.toMatch(/jsdelivr/);
    expect(XR_PROFILES).toContain(o.defaultControllerProfileId as (typeof XR_PROFILES)[number]);
  });

  it('jeder vr-store der app nutzt sie', () => {
    // bildschirme und die gemeinsame vr-sitzung des trainings (scene/trainingStore.ts, auch für /uji)
    const files = ['src/screens', 'src/scene'].flatMap((dir) => readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.test.ts')).map((f) => join(dir, f)));
    let count = 0;
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      // die ersten zeilen jedes aufrufs, die optionen stehen am anfang
      for (const m of src.matchAll(/createXRStore\(\{/g)) {
        count++;
        expect(src.slice(m.index, m.index + 200), f).toContain('xrAssetOptions()');
      }
    }
    expect(count).toBeGreaterThanOrEqual(4);
  });
});
