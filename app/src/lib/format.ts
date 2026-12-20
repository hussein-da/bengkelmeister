import type { Lang } from './types';

// locale je sprache für datum, uhrzeit und zahlen, englisch mit 24-stunden-zeit
export const LOCALE: Record<Lang, string> = {
  en: 'en-GB',
  id: 'id-ID',
  de: 'de-DE',
};

// sprachnamen in der jeweiligen sprache
export const LANG_NAMES: Record<Lang, string> = {
  en: 'English',
  id: 'Bahasa Indonesia',
  de: 'Deutsch',
};

// codes für die web-speech-api
export const SPEECH_LANG: Record<Lang, string> = {
  en: 'en-US',
  id: 'id-ID',
  de: 'de-DE',
};

export function formatDate(d: Date, lang: Lang, timeZone?: string): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { dateStyle: 'medium', timeZone }).format(d);
}

export function formatTime(d: Date, lang: Lang, timeZone?: string): string {
  return new Intl.DateTimeFormat(LOCALE[lang], {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(d);
}

export function formatWeekdayDate(d: Date, lang: Lang, timeZone?: string): string {
  return new Intl.DateTimeFormat(LOCALE[lang], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(d);
}

export const formatNumber = (n: number, lang: Lang, digits = 0) =>
  new Intl.NumberFormat(LOCALE[lang], { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);

export const formatPercent = (fraction: number, lang: Lang) =>
  new Intl.NumberFormat(LOCALE[lang], { style: 'percent', maximumFractionDigits: 0 }).format(fraction);

export const formatMonth = (d: Date, lang: Lang) =>
  new Intl.DateTimeFormat(LOCALE[lang], { month: 'short', timeZone: 'UTC' }).format(d);

// indonesische mobilnummer aus ziffern mit ländervorwahl, z. b. 6281234567801 → +62 812-3456-7801
export function formatPhoneId(digits: string): string {
  const m = /^62(\d{3})(\d{4})(\d+)$/.exec(digits);
  return m ? `+62 ${m[1]}-${m[2]}-${m[3]}` : `+${digits}`;
}
