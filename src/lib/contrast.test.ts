import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BRANDS, BRAND_TOKENS } from '../data/brands';
import { BUILTIN_INSTRUCTIONS } from '../data/instructions';
import { PALETTE } from './palette';
import { isDanger } from './safety';

// wcag 2.2 kontrast der design-tokens aus index.css prüfen
// zeilenenden vereinheitlichen: unter windows checkt git die datei mit crlf aus, die suche unten rechnet mit \n
const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function tokens(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)) out[m[1]] = m[2];
  return out;
}

const base = tokens(css.slice(css.indexOf('@theme'), css.indexOf('}', css.indexOf('@theme'))));
const richStart = css.indexOf(":root[data-variant='rich']");
const rich = { ...base, ...tokens(css.slice(richStart, css.indexOf('}', richStart))) };

// dunkelmodus: eigene stufen je token, die hauptfarbe kommt vom hersteller (im css steht merovia als rückfall)
const darkStart = css.indexOf("@media screen {\n  :root[data-mode='dark']");
const darkBlock = css.slice(darkStart, css.indexOf('}', darkStart));
const dark = tokens(darkBlock);
const fallbacks = (block: string, prefix: string) =>
  Object.fromEntries([...block.matchAll(new RegExp(`--color-(brand[a-z-]*):\\s*var\\(--${prefix}[a-z-]*,\\s*(#[0-9a-fA-F]{6})\\)`, 'g'))].map((m) => [m[1], m[2]]));
const darkBrand = fallbacks(darkBlock, 'brand-dark');
const lightStart = css.indexOf(':root {\n  --color-brand: var(--brand,');
const lightBrand = fallbacks(css.slice(lightStart, css.indexOf('}', lightStart)), 'brand');

const channel = (v: number) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// alle paare aus text und hintergrund, die in der oberfläche vorkommen, mindestens 4,5 zu 1
const textPairs: [string, string][] = [
  ...['ink', 'ink-soft', 'brand', 'learn'].flatMap((fg) => ['canvas', 'surface'].map((bg): [string, string] => [fg, bg])),
  ['header-ink', 'header'],
  ['surface', 'ink'],
  ['surface', 'ink-soft'],
  ['brand-ink', 'brand'],
  ['surface', 'brand'],
  ['brand', 'brand-soft'],
  ['ink', 'brand-soft'],
  ['ink-soft', 'brand-soft'],
  ['learn-ink', 'learn'],
  ['learn', 'learn-soft'],
  ['ink', 'learn-soft'],
  ['ink-soft', 'learn-soft'],
  ['safety-ink', 'safety'],
  ['danger-ink', 'danger'],
  ['danger', 'surface'],
  ['danger', 'canvas'],
  ['ok-ink', 'ok'],
  ['ok', 'surface'],
  ['ok', 'canvas'],
  ['badge-ink', 'badge-bg'],
  ['ink', 'hall'],
  // chips
  ['cat-a-ink', 'cat-a-bg'],
  ['cat-b-ink', 'cat-b-bg'],
  ['cat-c-ink', 'cat-c-bg'],
  ['neutral-ink', 'neutral-bg'],
  ['neutral-ink', 'surface'],
  // abgelaufener partner auf der karte: weiße zahl auf grauem pin
  ['surface', 'neutral-ink'],
  // stufen bronze, silber, gold: schrift auf der eigenen fläche und auf weiß
  ...[1, 2, 3].flatMap((n): [string, string][] => [
    [`level${n}-ink`, `level${n}-bg`],
    [`level${n}-ink`, 'surface'],
  ]),
  ['ok-strong', 'ok-soft'],
  ['bad-strong', 'bad-soft'],
  ['learn-tint-ink', 'learn-tint'],
  // bereichsfarben: violett (hilfe) und gold (zertifikate) wie petrol (lernen): als schrift, als gefüllte fläche mit heller
  // schrift (Fassung C: aktiver reiter, symbol im gefüllten kreis) und auf der eigenen hellen fläche
  ...['help', 'gold'].flatMap((a): [string, string][] => [
    [a, 'canvas'],
    [a, 'surface'],
    [`${a}-ink`, a],
    [a, `${a}-soft`],
    ['ink', `${a}-soft`],
    ['ink-soft', `${a}-soft`],
  ]),
  // in den getönten kacheln der Fassung C stehen die status-hinweise auf der bereichsfarbe
  ...['brand-soft', 'learn-soft', 'help-soft', 'gold-soft'].flatMap((bg): [string, string][] => [
    ['ok-strong', bg],
    ['danger', bg],
  ]),
  // unterschrift und stempel auf dem zertifikat
  ['pen', 'surface'],
  ['stamp', 'surface'],
  ['neutral-ink', 'canvas'],
  ['ok-strong', 'surface'],
  ['danger', 'danger-soft'],
  ['ink', 'danger-soft'],
  // sicherheitsblau für hinweise und helles gelb hinter warnungen
  ['notice-ink', 'notice'],
  ['ink', 'safety-soft'],
  ['ok-strong', 'safety-soft'],
];

// ränder und zeichen, mindestens 3 zu 1
const shapePairs: [string, string][] = [
  ['line-strong', 'surface'],
  ['line-strong', 'canvas'],
  ['right', 'surface'],
  ['right', 'ok-soft'],
  ['notice', 'surface'],
  // rahmen der stufen-chips (medaille und text tragen die bedeutung, der rahmen ist zusatz)
  ['level1-ring', 'surface'],
  ['level2-ring', 'surface'],
  ['level3-ring', 'surface'],
  // leerer kreis einer offenen aufgabe
  ['todo-ring', 'surface'],
  ['todo-ring', 'canvas'],
  // goldlinie unter der dunkelblauen kopfleiste
  ['header-line', 'header'],
  ...['brand', 'learn', 'help', 'gold', 'ok', 'danger'].flatMap((fg) => ['surface', 'canvas'].map((bg): [string, string] => [fg, bg])),
];

// trägt nichts, was man lesen muss: nur feine linien
const DECORATIVE = ['line'];

const sets: [string, Record<string, string>][] = [
  ['kompakt', base],
  ['indonesisch', rich],
  ...BRANDS.map((b): [string, Record<string, string>] => [`hersteller ${b.id}`, { ...base, ...b.tokens }]),
  ['dunkel', { ...base, ...dark, ...darkBrand }],
  ...BRANDS.map((b): [string, Record<string, string>] => [`dunkel hersteller ${b.id}`, { ...base, ...dark, ...b.dark }]),
];

describe('kontrast nach wcag 2.2 aa', () => {
  for (const [name, set] of sets) {
    for (const [fg, bg] of textPairs) {
      it(`${name}: ${fg} auf ${bg}`, () => {
        expect(set[fg], `token ${fg}`).toBeDefined();
        expect(set[bg], `token ${bg}`).toBeDefined();
        expect(ratio(set[fg], set[bg])).toBeGreaterThanOrEqual(4.5);
      });
    }
    for (const [fg, bg] of shapePairs) {
      it(`${name}: form ${fg} auf ${bg}`, () => {
        expect(ratio(set[fg], set[bg])).toBeGreaterThanOrEqual(3);
      });
    }
  }

  it('prüft jedes farb-token in mindestens einem paar', () => {
    const tested = new Set([...textPairs, ...shapePairs].flat());
    expect(Object.keys(base).filter((k) => !tested.has(k) && !DECORATIVE.includes(k))).toEqual([]);
  });
});

describe('tokens', () => {
  // designsystem vom 07.12.: kobaltblau als marke, neutraltöne mit blaustich, signalfarben nach iso 3864 (docs/ux-plan.md)
  it('sind die vereinbarten farben', () => {
    expect(base).toMatchObject({ brand: '#1f4fd1', learn: '#0f766e', safety: '#ffd400', danger: '#c62828', ok: '#15803d', notice: '#1d5aa8', canvas: '#f4f6f9', ink: '#0b1324' });
    // bereichsfarben vom 09.12.: violett für hilfe, gold (dunkler als #a37a00, das auf weiß durchfällt) für zertifikate
    expect(base).toMatchObject({ help: '#6941c6', 'help-soft': '#efe9fb', gold: '#866300', 'gold-soft': '#fbf1cf' });
  });

  it('sind in der indonesischen variante gleich, nur größer', () => {
    expect(rich).toEqual(base);
    const block = css.slice(richStart, css.indexOf('}', richStart));
    expect(block).toMatch(/font-size: 112\.5%/);
    expect(block).toMatch(/--tap: 3\.5rem/);
  });

  it('legen im dunkelmodus jedes token eigens fest, nichts fällt auf hell zurück', () => {
    expect(darkStart).toBeGreaterThan(0);
    expect(Object.keys(base).filter((k) => !(k in dark) && !(k in darkBrand))).toEqual([]);
    expect(darkBlock).toMatch(/color-scheme: dark/);
  });

  it('der hersteller tauscht nur die hauptfarbe, alles andere ist fest', () => {
    for (const b of BRANDS) expect(Object.keys(b.tokens).sort()).toEqual([...BRAND_TOKENS].sort());
    for (const b of BRANDS) expect(Object.keys(b.dark).sort()).toEqual([...BRAND_TOKENS].sort());
    // ohne einstellung gilt merovia, hell wie dunkel
    expect(lightBrand).toEqual(BRANDS[0].tokens);
    expect(darkBrand).toEqual(BRANDS[0].dark);
    expect(BRANDS[0].tokens).toEqual(Object.fromEntries(BRAND_TOKENS.map((k) => [k, base[k]])));
    // die hauptfarbe darf nicht wie eine sicherheitsfarbe aussehen
    for (const b of BRANDS) for (const fixed of ['safety', 'danger', 'ok']) expect(b.tokens.brand).not.toBe(base[fixed]);
  });

  it('gelten auch für 3d-szenen und gezeichnete tafeln', () => {
    for (const [k, v] of Object.entries(PALETTE)) expect(v, k).toBe(base[k]);
  });

  it('stehen nirgends in der oberfläche als feste werte', () => {
    const files = (dir: string): string[] => readdirSync(new URL(dir, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}${e.name}/`) : e.name.endsWith('.tsx') ? [`${dir}${e.name}`] : []));
    for (const f of [...files('../components/'), ...files('../screens/')]) {
      const found = readFileSync(new URL(f, import.meta.url), 'utf8').match(/#[0-9a-fA-F]{6}\b/g) ?? [];
      // der angedeutete qr-code muss schwarz auf weiß bleiben
      expect(f.endsWith('/Machine.tsx') ? found.filter((c) => !['#ffffff', '#101820'].includes(c)) : found, f).toEqual([]);
    }
  });

  it('rot heißt gefahr: sicherheitstexte sind in allen sprachen gleich eingestuft', () => {
    const notes = BUILTIN_INSTRUCTIONS.flatMap((i) => i.steps.flatMap((s) => (s.safety ? [s.safety] : [])));
    expect(notes.length).toBeGreaterThan(5);
    for (const n of notes) {
      expect(n.en).toMatch(/^(Danger|Warning):/);
      expect(/^Gefahr:/.test(n.de)).toBe(isDanger(n));
      expect(/^Bahaya:/.test(n.id)).toBe(isDanger(n));
    }
  });
});
