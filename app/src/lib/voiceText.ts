import type { Lang, L10n } from './types';
import { stripSimulatedMarker } from './translate';

// was vorgelesen wird, an einer stelle: die app und scripts/voice.ts (erzeugt die ansagen vorab) bauen denselben text.
// ändert sich hier etwas, erzeugt das skript nur die betroffenen ansagen neu

interface SpokenStep {
  title: L10n;
  text: L10n;
  safety?: L10n;
}

const clean = (s: string): string => stripSimulatedMarker(s).replace(/\s+/g, ' ').trim();

// sätze verbinden: ein punkt nur dort, wo noch kein satzzeichen steht
export function joinSentences(parts: (string | undefined)[]): string {
  return parts
    .map((p) => (p ? clean(p) : ''))
    .filter(Boolean)
    .map((p, i, all) => (i < all.length - 1 && !/[.!?:…]$/.test(p) ? `${p}.` : p))
    .join(' ');
}

// ein schritt der anleitung: titel, sicherheitshinweis, text
export const stepUtterance = (step: SpokenStep, lang: Lang): string => joinSentences([step.title[lang], step.safety?.[lang], step.text[lang]]);

// nur der text eines schritts (live-demo)
export const textUtterance = (text: string): string => clean(text);

// schlüssel einer ansage: sprache und text, als kurzer prüfwert (cyrb53, 53 bit). gleicher text, gleiche datei
export function voiceKey(lang: Lang, text: string): string {
  const s = `${lang}|${text}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
