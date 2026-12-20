import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { de } from './de';
import { demoDe } from './demo-de';
import { demoEn } from './demo-en';
import { demoId } from './demo-id';
import { en } from './en';
import { id } from './id';

type Tree = { [k: string]: string | Tree };

function leaves(tree: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(tree)) {
    if (typeof v === 'string') out[prefix + k] = v;
    else Object.assign(out, leaves(v, `${prefix}${k}.`));
  }
  return out;
}

const placeholders = (s: string) => [...s.matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1]).sort();

const merged = (dict: object, demo: object): Tree => ({ ...(dict as Tree), demo: demo as Tree });

describe('sprachdateien', () => {
  const base = leaves(merged(en, demoEn));

  it('sprechen formell an: deutsch mit sie, indonesisch ohne kamu (task 8)', () => {
    for (const [key, value] of Object.entries(leaves(merged(de, demoDe)))) {
      expect(value, key).not.toMatch(/(?<!\p{L})(du|dich|dir|dein\p{L}*|euch|euer)(?!\p{L})/iu);
      // befehle in der du-form stehen am satzanfang
      expect(value, key).not.toMatch(/(?:^|[.!?:] )(Ruf|Sag|Wähle|Probier|Tipp|Schau|Nimm|Drück|Zieh|Geh)(?!\p{L})/u);
    }
    for (const [key, value] of Object.entries(leaves(merged(id, demoId)))) {
      expect(value, key).not.toMatch(/(?<!\p{L})(kamu|kau|engkau)(?!\p{L})/iu);
    }
  });

  it('versprechen nirgends anonymität, meldungen sind no-blame (nfr06)', () => {
    for (const dict of [merged(en, demoEn), merged(id, demoId), merged(de, demoDe)]) {
      for (const [key, value] of Object.entries(leaves(dict))) {
        expect(value, key).not.toMatch(/anonym|tanpa nama/i);
      }
    }
  });

  for (const [name, dict] of [
    ['id', merged(id, demoId)],
    ['de', merged(de, demoDe)],
  ] as const) {
    const other = leaves(dict);
    it(`${name} hat dieselben schlüssel wie en`, () => {
      expect(Object.keys(other).sort()).toEqual(Object.keys(base).sort());
    });
    it(`${name} hat keine leeren texte und gleiche platzhalter`, () => {
      for (const [key, value] of Object.entries(other)) {
        expect(value.trim(), key).not.toBe('');
        expect(placeholders(value), key).toEqual(placeholders(base[key]));
      }
    });
  }
});

// code-scan: jeder feste schlüssel aus t('...') muss in der englischen datei stehen
const sourceFiles = (dir: string): string[] =>
  readdirSync(new URL(dir, import.meta.url), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sourceFiles(`${dir}${e.name}/`) : /\.tsx?$/.test(e.name) && !e.name.endsWith('.test.ts') ? [`${dir}${e.name}`] : [],
  );

describe('code-scan der texte', () => {
  it('findet alle verwendeten schlüssel', () => {
    const keys = new Set(Object.keys(leaves(merged(en, demoEn))));
    const missing: string[] = [];
    for (const file of sourceFiles('../')) {
      // schlüssel, die mit einem punkt enden, werden im code zusammengesetzt
      for (const m of readFileSync(new URL(file, import.meta.url), 'utf8').matchAll(/\bt\(\s*'([A-Za-z0-9_.]+)'/g)) {
        if (!m[1].endsWith('.') && !keys.has(m[1]) && !['parts'].includes(m[1])) missing.push(`${m[1]} in ${file}`);
      }
    }
    expect(missing).toEqual([]);
  });
});

// die indonesischen texte sind noch nicht von muttersprachlern geprüft und müssen so markiert bleiben
describe('prüfhinweis für indonesisch', () => {
  it('steht in den indonesischen sprachdateien', () => {
    for (const file of ['id.ts', 'demo-id.ts']) expect(readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')).toContain('PRÜFUNG OFFEN');
  });
});
