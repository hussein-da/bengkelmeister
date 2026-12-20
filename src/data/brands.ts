import { fictional } from '../lib/fictional';
import type { L10n } from '../lib/types';

// gestaltung je hersteller: nur logo und hauptfarbe. sicherheitsfarben, schrift und layout sind fest
export const BRAND_TOKENS = ['brand', 'brand-ink', 'brand-soft'] as const;
export type BrandToken = (typeof BRAND_TOKENS)[number];

export interface BrandTheme {
  id: string;
  // anzeige in den entwicklerwerkzeugen
  name: L10n;
  // einfarbige zeichen in einem feld von 48 mal 48, farbe ist die hauptfarbe
  logo: string[];
  tokens: Record<BrandToken, string>;
  // eigene stufen für den dunkelmodus: hellere hauptfarbe mit dunkler schrift, nicht automatisch umgedreht
  dark: Record<BrandToken, string>;
}

// beide gestaltungen sind erfunden. bortheim (bs-1) ist der erste partner im pitch und die vorgabe (entscheidung 09.12.),
// darum trägt bortheim das kobaltblau des designsystems
export const BRANDS: BrandTheme[] = [
  {
    id: 'bortheim',
    name: fictional('Bortheim Maschinenbau AG'),
    logo: ['M24 3a21 21 0 1 0 0 42 21 21 0 0 0 0-42Zm0 5a16 16 0 1 1 0 32 16 16 0 0 1 0-32Z', 'M17 14h9a6 6 0 0 1 3.6 10.6A6.4 6.4 0 0 1 26.4 34H17Zm4.6 4v4h3.6a2 2 0 0 0 0-4Zm0 8v4h4a2 2 0 0 0 0-4Z'],
    tokens: { brand: '#1f4fd1', 'brand-ink': '#ffffff', 'brand-soft': '#e8eefc' },
    dark: { brand: '#8ea8ff', 'brand-ink': '#0b1324', 'brand-soft': '#1d2a4f' },
  },
  {
    id: 'merovia',
    name: fictional('Merovia Verpackungstechnik GmbH'),
    logo: ['M24 3 43 13.5v21L24 45 5 34.5v-21Z M24 8.6 10 16.4v15.2l14 7.8 14-7.8V16.4Z', 'M14 31V17h4.6L24 24.6 29.4 17H34v14h-4.6v-7L24 31.2 18.6 24v7Z'],
    tokens: { brand: '#5b2a86', 'brand-ink': '#ffffff', 'brand-soft': '#efe4f7' },
    dark: { brand: '#cfa8f0', 'brand-ink': '#1b0b29', 'brand-soft': '#2f2142' },
  },
];

// alte kennungen der gestaltung (platzhalternamen) → neue
const LEGACY_BRAND_IDS: Record<string, string> = { muster: 'merovia', beispiel: 'bortheim' };

export const brandById = (id: string | null): BrandTheme => BRANDS.find((b) => b.id === (id && (LEGACY_BRAND_IDS[id] ?? id))) ?? BRANDS[0];
