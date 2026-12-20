import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// der große vr-emulator bleibt aus dem offline-speicher. eigene dateien dürfen nicht genauso anfangen,
// sonst fehlen offline alle ansichten, die sie laden
describe('offline-speicher', () => {
  it('lässt keine eigene datei aus', () => {
    const config = readFileSync(new URL('../../vite.config.ts', import.meta.url), 'utf8');
    const ignores = [.../globIgnores: \[([^\]]*)\]/.exec(config)![1].matchAll(/'\*\*\/([^']+)'/g)].map((m) => m[1]);
    expect(ignores).toContain('emulate-*.js');
    const patterns = ignores.map((g) => new RegExp(`^${g.replace(/[.]/g, '\.').replace(/\*/g, '.*')}$`));
    const files = (dir: string): string[] =>
      readdirSync(new URL(dir, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}${e.name}/`) : /(?<!\.test|\.d)\.tsx?$/.test(e.name) ? [e.name] : []));
    for (const f of files('../')) {
      const chunk = `${f.replace(/\.tsx?$/, '')}-AbCd1234.js`;
      expect(patterns.some((p) => p.test(chunk)), f).toBe(false);
    }
  });
});
