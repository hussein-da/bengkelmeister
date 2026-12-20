// Prüft alle Texte der App in de, en und id gegen Stilguide und Glossar (docs/stilguide-sprache.md, docs/glossar.md).
//
//   node scripts/check-texts.mjs          # Fehler und Hinweise
//   node scripts/check-texts.mjs --quiet  # nur Fehler
//
// Fehler (Exit-Code 1): ungleiche Platzhalter, verbotene Wörter in sichtbaren Texten, Verstöße gegen das Glossar.
// Hinweise: unübersetzte Texte, doppelte Leerzeichen, gerade Anführungszeichen, auffällige Längenverhältnisse.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LANGS = ['de', 'en', 'id'];
const quiet = process.argv.includes('--quiet');

const flatten = (o, p = '', out = {}) => {
  for (const [k, v] of Object.entries(o)) typeof v === 'object' && v !== null ? flatten(v, `${p}${k}.`, out) : (out[`${p}${k}`] = String(v));
  return out;
};

export async function checkTexts() {
  // sprachdateien der app und der live-demo
  const TEXTS = Object.fromEntries(LANGS.map((l) => [l, {}]));
  for (const lang of LANGS) {
    const main = Object.values(await import(join(ROOT, 'src', 'i18n', `${lang}.ts`)))[0];
    const demo = Object.values(await import(join(ROOT, 'src', 'i18n', `demo-${lang}.ts`)))[0];
    Object.assign(TEXTS[lang], flatten(main), flatten(demo, 'demo.'));
  }
  // anleitungen der maschinen (titel, text, sicherheit je schritt)
  for (const file of readdirSync(join(ROOT, 'src', 'data', 'content')).filter((f) => f.endsWith('.json'))) {
    const c = JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'content', file), 'utf8'));
    for (const ins of c.instructions ?? []) {
      const add = (key, l10n) => l10n && LANGS.forEach((l) => l10n[l] && (TEXTS[l][key] = l10n[l]));
      add(`content.${ins.id}.title`, ins.title);
      for (const s of ins.steps ?? []) {
        add(`content.${ins.id}.${s.id}.title`, s.title);
        add(`content.${ins.id}.${s.id}.text`, s.text);
        add(`content.${ins.id}.${s.id}.safety`, s.safety);
      }
    }
  }

  const errors = [];
  const notes = [];
  const keys = new Set(LANGS.flatMap((l) => Object.keys(TEXTS[l])));

  // nur für vortragende sichtbar (regie, simulationsliste): dort dürfen „vorbereitet“ und ähnliche wörter stehen
  const PRESENTER_ONLY = /^demo\.(regie|sim)\./;
  // in schlüsseln mit diesen teilen sind gleiche texte in allen sprachen gewollt (namen, codes, einheiten)
  const SAME_OK = /(^app\.name$|\.code$|hours$|unit|\.serial|logo|brand|^content\..*\.title$|^seal\.line|^accept\.notice$|^portal\.(distributor|machineLabel)$)/;

  const placeholders = (s) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(',');

  // verbotene wörter in allem, was nutzer und jury sehen (claude.md: der pitch tritt wie ein echtes projekt auf)
  const FORBIDDEN = {
    de: [/\bfiktiv/i, /\bdemo\b/i, /\bmock-?up\b/i, /\bsimulier/i, /\bbeispieldatei\b/i, /\bcontoh\b/i],
    en: [/\bfictional\b/i, /\bfictitious\b/i, /\bdemo\b/i, /\bmock-?up\b/i, /\bsimulated\b/i, /\bsample file\b/i],
    id: [/\bfiktif\b/i, /\bdemo\b/i, /\bmock-?up\b/i, /\bsimulasi\b/i, /\bcontoh\b/i],
  };
  // glossar: ein begriff, ein wort (docs/glossar.md)
  const GLOSSARY = {
    de: [
      [/\bAbnahme|\babgenommen/i, '„Kontrolle“ statt „Abnahme“'],
      [/Hilfe in drei Stufen|Hilfestufe/i, '„Hilfe in drei Ebenen“, „Stufe“ nur für die Qualifikation'],
    ],
    en: [[/\bacceptance\b/i, '„inspection“ statt „acceptance“']],
    id: [
      [/\bpenerimaan\b/i, '„pemeriksaan“ für die Kontrolle'],
      [/\bmaster\b/, '„Meister“ statt „master“'],
      [/halaman pemeriksaan|pemeriksaan segel|pemeriksaan kredensial/i, '„verifikasi“ für die Prüfseite'],
    ],
  };

  for (const key of [...keys].sort()) {
    const v = Object.fromEntries(LANGS.map((l) => [l, TEXTS[l][key]]));
    const missing = LANGS.filter((l) => v[l] === undefined);
    if (missing.length && !key.startsWith('content.')) errors.push(`${key}: fehlt in ${missing.join(', ')}`);
    const present = LANGS.filter((l) => v[l] !== undefined);
    if (present.length < 2) continue;
    // platzhalter gleich in allen sprachen
    const ph = new Set(present.map((l) => placeholders(v[l])));
    if (ph.size > 1) errors.push(`${key}: ungleiche Platzhalter ${present.map((l) => `${l}=[${placeholders(v[l])}]`).join(' ')}`);
    for (const l of present) {
      const s = v[l];
      if (!PRESENTER_ONLY.test(key)) for (const re of FORBIDDEN[l]) if (re.test(s)) errors.push(`${key} (${l}): verbotenes Wort ${re} in „${s.slice(0, 80)}“`);
      for (const [re, why] of GLOSSARY[l]) if (re.test(s)) errors.push(`${key} (${l}): Glossar ${why}: „${s.slice(0, 80)}“`);
      if (/ {2}/.test(s)) notes.push(`${key} (${l}): doppeltes Leerzeichen`);
      if (/ [.,:;!?]/.test(s.replace(/ ·/g, ''))) notes.push(`${key} (${l}): Leerzeichen vor Satzzeichen: „${s.slice(0, 60)}“`);
      if (/"/.test(s)) notes.push(`${key} (${l}): gerade Anführungszeichen: „${s.slice(0, 60)}“`);
    }
    // unübersetzt: gleicher text in allen sprachen, länger als ein wort
    if (present.length === 3 && v.de === v.en && v.en === v.id && /\s/.test(v.en) && !SAME_OK.test(key)) notes.push(`${key}: in allen Sprachen gleich („${v.en.slice(0, 50)}“)`);
    // länge: deutsch und bahasa laufen länger, mehr als das doppelte ist verdächtig
    if (v.en && v.en.length > 25) for (const l of ['de', 'id']) if (v[l] && v[l].length > v.en.length * 2.1) notes.push(`${key} (${l}): ${Math.round((v[l].length / v.en.length) * 100)} % der englischen Länge`);
  }


  return { count: keys.size, errors, notes };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { count, errors, notes } = await checkTexts();
  console.log(`${count} Texte je Sprache geprüft.`);
  for (const e of errors) console.log(`✗ ${e}`);
  if (!quiet) for (const n of notes) console.log(`· ${n}`);
  console.log(`\n${errors.length} Fehler, ${notes.length} Hinweise.`);
  process.exitCode = errors.length > 0 ? 1 : 0;
}
