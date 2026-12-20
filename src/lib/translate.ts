import type { L10n } from './types';

// simulierte übersetzung: kleines glossar plus platzhaltertext, kein echter dienst
// jeder eintrag: deutsch (kleingeschrieben) -> [englisch, indonesisch]
export const GLOSSARY: Record<string, [string, string]> = {
  schutzhaube: ['guard hood', 'tutup pelindung'],
  lichtschranke: ['light barrier', 'sensor fotoelektrik'],
  siegelbacken: ['sealing jaws', 'rahang penyegel'],
  folienrolle: ['foil roll', 'gulungan film'],
  förderband: ['conveyor belt', 'ban berjalan'],
  schaltschrank: ['control cabinet', 'panel kontrol'],
  hauptschalter: ['main switch', 'sakelar utama'],
  sensorlinse: ['sensor lens', 'lensa sensor'],
  linse: ['lens', 'lensa'],
  kabel: ['cable', 'kabel'],
  steckkontakt: ['connector', 'konektor'],
  stecker: ['plug', 'konektor'],
  registermarke: ['registration mark', 'tanda registrasi'],
  folie: ['film', 'film'],
  maschine: ['machine', 'mesin'],
  testlauf: ['test run', 'uji coba'],
  reinigen: ['clean', 'bersihkan'],
  trocknen: ['dry', 'keringkan'],
  öffnen: ['open', 'buka'],
  schließen: ['close', 'tutup'],
  prüfen: ['check', 'periksa'],
  stoppen: ['stop', 'hentikan'],
};

export const PLACEHOLDER_EN = '';
export const PLACEHOLDER_ID = '';

function replaceTerms(text: string, index: 0 | 1): string {
  // längere begriffe zuerst, damit "sensorlinse" vor "linse" greift
  const terms = Object.keys(GLOSSARY).sort((a, b) => b.length - a.length);
  let out = text;
  for (const term of terms) {
    out = out.replace(new RegExp(term, 'gi'), GLOSSARY[term][index]);
  }
  return out;
}

// deutscher text rein, drei sprachen raus; en und id über das glossar, ohne hinweis in der oberfläche
export function simulateTranslation(de: string): L10n {
  const clean = de.trim();
  return {
    de: clean,
    en: replaceTerms(clean, 0),
    id: replaceTerms(clean, 1),
  };
}

// entfernt den hinweis „übersetzung simuliert“ vor dem vorlesen
export const stripSimulatedMarker = (text: string): string => text.replace(/^\[[^\]]+\]\s*/, '');
