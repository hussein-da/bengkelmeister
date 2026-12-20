import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PREFIX, clearAppKeys } from './reset';

function storage(entries: Record<string, string>) {
  const map = new Map(Object.entries(entries));
  return { get length() { return map.size; }, key: (i: number) => [...map.keys()][i] ?? null, removeItem: (k: string) => void map.delete(k), keys: () => [...map.keys()] };
}

describe('demo zurücksetzen', () => {
  it('entfernt alle schlüssel der app und lässt andere stehen', () => {
    const s = storage({ 'bm.profile': '{}', 'bm.lang': 'de', fremd: '1', 'bm.session.vm-200-knife': 'x', 'bm.step.1': '3', bmx: '1' });
    expect(clearAppKeys(s)).toBe(4);
    expect(s.keys()).toEqual(['fremd', 'bmx']);
    expect(clearAppKeys(s)).toBe(0);
  });

  it('erreicht jeden schlüssel, den der code benutzt', () => {
    const files = (dir: string): string[] =>
      readdirSync(new URL(dir, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}${e.name}/`) : /(?<!\.test)\.tsx?$/.test(e.name) ? [`${dir}${e.name}`] : []));
    const found = new Set<string>();
    for (const f of files('../')) {
      const source = readFileSync(new URL(f, import.meta.url), 'utf8');
      for (const m of source.matchAll(/(?:storedGet|storedSet|once|getItem|setItem)\(\s*['`]([^'`$]+)/g)) found.add(m[1]);
      for (const m of source.matchAll(/(?:KEY|[a-zA-Z]+Key)\b[^=\n]*= *(?:\([^)]*\) *=> *)?['`](bm\.[^'`$]*)/g)) found.add(m[1]);
    }
    expect(found.size).toBeGreaterThan(8);
    for (const key of found) expect(key.startsWith(PREFIX), key).toBe(true);
  });
});
