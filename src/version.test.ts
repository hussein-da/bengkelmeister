import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// app-version: eine quelle (package.json), schritte von 0,1 (5.5, 5.6 …), siehe scripts/bump-version.mjs
describe('app-version', () => {
  it('steht in package.json und package-lock.json gleich, in der form x.y.0', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
    const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8')) as { version: string; packages: Record<string, { version?: string }> };
    expect(pkg.version).toMatch(/^\d+\.\d\.0$/);
    expect(lock.version).toBe(pkg.version);
    expect(lock.packages[''].version).toBe(pkg.version);
  });
});
