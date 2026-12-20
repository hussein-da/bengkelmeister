import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { de } from './de';
import { demoDe } from './demo-de';
import { demoEn } from './demo-en';
import { demoId } from './demo-id';
import { en } from './en';
import { id } from './id';
import { readLinkParams } from '../lib/deeplink';
import { LANGS } from '../lib/types';
import type { Lang } from '../lib/types';

export function storedGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function storedSet(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // speicher kann gesperrt sein
  }
}

export function initialLang(): Lang {
  // sprache aus dem link (?lang=id) geht vor. der bundler garantiert nicht, dass state/boot.ts vorher läuft
  const linked = typeof location === 'undefined' ? undefined : readLinkParams(location.search).lang;
  if (linked) return linked;
  const saved = storedGet('bm.lang');
  if (saved && (LANGS as readonly string[]).includes(saved)) return saved as Lang;
  // hauptnutzer sind techniker in indonesien
  return 'id';
}

void i18next.use(initReactI18next).init({
  resources: {
    en: { translation: { ...en, demo: demoEn } },
    id: { translation: { ...id, demo: demoId } },
    de: { translation: { ...de, demo: demoDe } },
  },
  lng: initialLang(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export const i18n = i18next;
