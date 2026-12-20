import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hasLernenCookie, isLernenPath, lernenAllowed, lernenCache, lernenCookie, lernenFile, lernenPolicy } from './lernen';
import { accessCookie } from './security';
// @ts-expect-error reines skript ohne typen
import { LERNEN_COPY, LERNEN_SOURCE, lernenIncluded } from '../scripts/sync-lernen.mjs';

const liste = (ordner: string): string[] =>
  readdirSync(ordner)
    .map((name) => join(ordner, name))
    .filter((f) => lernenIncluded(f))
    .flatMap((f) => (statSync(f).isDirectory() ? liste(f) : [f]));

const basic = (user: string, pass: string) => `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;

describe('lernapp unter /lernen', () => {
  it('erkennt nur ihre eigenen adressen', () => {
    for (const p of ['/lernen', '/lernen/app.js', '/lernen/kompakt']) expect(isLernenPath(p)).toBe(true);
    for (const p of ['/', '/lernenx', '/learn', '/api/lernen']) expect(isLernenPath(p)).toBe(false);
    expect(lernenFile('/lernen')).toBe('/');
    expect(lernenFile('/lernen/data/audio.js')).toBe('/data/audio.js');
  });

  it('öffnet nur mit passwort oder dem cookie daraus', () => {
    expect(lernenAllowed(basic('demo', 'geheim'), undefined, 'geheim')).toBe(true);
    expect(lernenAllowed(basic('demo', 'falsch'), undefined, 'geheim')).toBe(false);
    expect(lernenAllowed(undefined, undefined, 'geheim')).toBe(false);
    const cookie = lernenCookie('geheim', true).split(';')[0];
    expect(lernenAllowed(undefined, cookie, 'geheim')).toBe(true);
    expect(hasLernenCookie(cookie, 'neues-passwort')).toBe(false);
    // der zugangsschlüssel aus den qr-codes der maschinen reicht nicht
    expect(lernenAllowed(undefined, accessCookie('geheim', true).split(';')[0], 'geheim')).toBe(false);
  });

  it('gibt das cookie nur an /lernen und ohne das passwort', () => {
    const c = lernenCookie('geheim', true);
    expect(c).toContain('Path=/lernen');
    expect(c).toContain('HttpOnly');
    expect(c).toContain('Secure');
    expect(c).not.toContain('geheim');
    expect(lernenCookie('geheim', false)).not.toContain('Secure');
  });

  it('erlaubt genau die skripte der seite', () => {
    const hash = createHash('sha256').update('window.BL = {};').digest('base64');
    const csp = lernenPolicy('<script>window.BL = {};</script><script src="app.js"></script>', 'a.example', true);
    expect(csp).toContain(`script-src 'self' 'sha256-${hash}';`);
    expect(lernenPolicy('', 'a.example', true)).toContain("script-src 'self';");
  });

  it('lässt nichts in geteilten speichern', () => {
    expect(lernenCache('/index.html')).toBe('private, no-cache');
    expect(lernenCache('/audio/abc.mp3')).toBe('private, max-age=86400');
  });

  it.skipIf(!existsSync(LERNEN_SOURCE))('hat eine aktuelle kopie in prototype/lernen (sonst: npm run bump)', () => {
    const namen = (ordner: string) => liste(ordner).map((f) => relative(ordner, f)).sort();
    expect(namen(LERNEN_COPY)).toEqual(namen(LERNEN_SOURCE));
    const anders = namen(LERNEN_SOURCE).filter((n) => !readFileSync(join(LERNEN_SOURCE, n)).equals(readFileSync(join(LERNEN_COPY, n))));
    expect(anders).toEqual([]);
  });
});
