// erzeugt die ansagen der app vorab als mp3 mit elevenlabs (natürliche stimme, offline abspielbar).
//
//   npm run voice -- --count            zählt zeichen, zeigt, was neu erzeugt würde (ohne schlüssel, ohne kosten)
//   npm run voice -- --voices           listet die stimmen des kontos (schlüssel nötig)
//   npm run voice -- --sample de        erzeugt eine hörprobe je sprache nach .tmp/voice-sample-<lang>.mp3
//   npm run voice                       erzeugt alle fehlenden ansagen, schreibt public/voice/ und src/data/voice-manifest.json
//   npm run voice -- --only de          nur eine sprache
//   npm run voice -- --group bs-1,live  nur diese maschinen (modell-id) oder die live-demo, zum beispiel erst das pitch-material
//   npm run voice -- --prune            löscht ansagen, deren text es nicht mehr gibt
//
// schlüssel: ELEVENLABS_API_KEY in prototype/.env.voice (ignoriert) oder als umgebungsvariable. nur dieses skript nutzt ihn.
// einstellungen (stimmen, modell, aussprache): content/voice/config.json
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import i18next from 'i18next';
import { de } from '../src/i18n/de';
import { demoDe } from '../src/i18n/demo-de';
import { demoEn } from '../src/i18n/demo-en';
import { demoId } from '../src/i18n/demo-id';
import { en } from '../src/i18n/en';
import { id } from '../src/i18n/id';
import { LIBRARY } from '../src/data/library';
import { SAMPLE_INSTRUCTION, SAMPLE_SESSION } from '../src/data/sample';
import { setupFor } from '../src/data/training';
import { taskTodo, trainingSteps } from '../src/lib/training';
import { isCommand } from '../src/lib/segment';
import { LANGS } from '../src/lib/types';
import type { Lang } from '../src/lib/types';
import { stepUtterance, textUtterance, voiceKey } from '../src/lib/voiceText';
import type { VoiceManifest } from '../src/lib/voiceManifest';

const ROOT = process.cwd();
const CONFIG_FILE = join(ROOT, 'content/voice/config.json');
const MANIFEST_FILE = join(ROOT, 'src/data/voice-manifest.json');
const OUT_DIR = join(ROOT, 'public/voice');

interface Config {
  model: string;
  format: string;
  voices: Record<Lang, string>;
  settings: { stability: number; similarity_boost: number; style: number; use_speaker_boost: boolean; speed?: number };
  // aussprache: nur für die stimme ersetzt, der angezeigte text und der schlüssel bleiben gleich
  say: Record<Lang | 'all', Record<string, string>>;
}

interface Item {
  key: string;
  lang: Lang;
  text: string;
  // maschine (modell-id der anleitung) oder „live“, damit die app je maschine offline laden kann
  group: string;
}

// ---- alle texte, die die app vorliest ----

async function collect(): Promise<Item[]> {
  const t = i18next.createInstance();
  await t.init({
    resources: {
      en: { translation: { ...en, demo: demoEn } },
      id: { translation: { ...id, demo: demoId } },
      de: { translation: { ...de, demo: demoDe } },
    },
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  const items = new Map<string, Item>();
  const add = (lang: Lang, text: string, group: string) => {
    if (!text) return;
    const key = voiceKey(lang, text);
    if (!items.has(key)) items.set(key, { key, lang, text, group });
  };
  for (const lang of LANGS) {
    const tl = t.getFixedT(lang);
    const tr = (k: string, v?: Record<string, string>) => tl(k, v) as string;
    // anleitungen aller maschinen, wie in der anleitung (Guide.tsx) und im vr-training (Training.tsx)
    // anleitungen im entwurf (platzhalter) bekommen keine ansagen, dort liest weiter die gerätestimme
    for (const ins of LIBRARY.filter((i) => !i.placeholder)) {
      for (const step of ins.steps) add(lang, stepUtterance(step, lang), ins.machineId);
      const setup = setupFor(ins);
      const plan = trainingSteps(ins, setup);
      plan.forEach((s, i) => s.tasks.forEach((_, k) => add(lang, textUtterance(taskTodo(plan, i, k, setup, tr)), ins.machineId)));
    }
    // vr-testmodus der jury (/uji, screens/Uji.tsx): begrüßung und lob, die seite spricht nur indonesisch
    if (lang === 'id') for (const k of ['uji.welcome.title', 'uji.welcome.task', 'uji.welcome.controls', 'uji.welcome.safety', 'uji.praisePassed', 'uji.praiseTried']) add(lang, textUtterance(tr(k)), 'bs-1');
    // live-demo: schritte der vorbereiteten aufnahme und die sprachspur des meisters (Technician.tsx, state/voice.ts)
    for (const step of SAMPLE_INSTRUCTION.steps) add(lang, textUtterance(step.text[lang]), 'live');
    for (const v of SAMPLE_SESSION.voice) if (!isCommand(v)) add(lang, textUtterance(v.text[lang]), 'live');
  }
  return [...items.values()];
}

// ---- aussprache und einstellungen ----

const config = (): Config => JSON.parse(readFileSync(CONFIG_FILE, 'utf8')) as Config;

function spoken(item: Item, cfg: Config): string {
  let s = item.text;
  for (const [from, to] of Object.entries({ ...cfg.say.all, ...cfg.say[item.lang] })) {
    // ganze wörter oder zeichenfolgen, ohne regex-sonderzeichen
    const esc = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    s = s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'gu'), to);
  }
  return s;
}

// fingerabdruck von stimme, modell und gesprochenem text: ändert sich etwas davon, wird die ansage neu erzeugt
const fingerprint = (item: Item, cfg: Config): string =>
  createHash('sha256')
    .update(JSON.stringify([cfg.model, cfg.format, cfg.voices[item.lang], cfg.settings, spoken(item, cfg)]))
    .digest('base64url')
    .slice(0, 16);

const readManifest = (): VoiceManifest => (existsSync(MANIFEST_FILE) ? (JSON.parse(readFileSync(MANIFEST_FILE, 'utf8')) as VoiceManifest) : { entries: {} });

function writeManifest(m: VoiceManifest) {
  const sorted = Object.fromEntries(Object.entries(m.entries).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(MANIFEST_FILE, `${JSON.stringify({ entries: sorted }, null, 1)}\n`);
}

// ---- elevenlabs ----

function apiKey(): string {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY.trim();
  const file = join(ROOT, '.env.voice');
  if (existsSync(file)) {
    const m = /^ELEVENLABS_API_KEY\s*=\s*(.+)$/m.exec(readFileSync(file, 'utf8'));
    if (m) return m[1].trim().replace(/^["']|["']$/g, '');
  }
  throw new Error('ELEVENLABS_API_KEY fehlt (prototype/.env.voice oder Umgebungsvariable).');
}

// verbrauchte zeichen laut elevenlabs (antwort-kopf „character-cost“), sonst die länge des textes
let used = 0;

async function tts(text: string, lang: Lang, cfg: Config, key: string, context?: { previous?: string; next?: string }): Promise<Buffer> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${cfg.voices[lang]}?output_format=${cfg.format}`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: cfg.model, voice_settings: cfg.settings, previous_text: context?.previous, next_text: context?.next }),
    });
    if (res.ok) {
      const cost = Number(res.headers.get('character-cost'));
      used += Number.isFinite(cost) && cost > 0 ? cost : text.length;
      return Buffer.from(await res.arrayBuffer());
    }
    const body = await res.text();
    // zu viele anfragen oder kurzer ausfall: warten und erneut versuchen
    if ((res.status === 429 || res.status >= 500) && attempt < 5) {
      await new Promise((r) => setTimeout(r, 2000 * attempt));
      continue;
    }
    throw new Error(`ElevenLabs ${res.status}: ${body.slice(0, 300)}`);
  }
}

// ---- ablauf ----

async function main() {
  const args = process.argv.slice(2);
  const only = args.includes('--only') ? (args[args.indexOf('--only') + 1] as Lang) : null;
  const groups = args.includes('--group') ? args[args.indexOf('--group') + 1].split(',').map((g) => g.trim()) : null;
  const cfg = config();
  const all = await collect();
  if (groups) {
    const known = new Set(all.map((i) => i.group));
    const unknown = groups.filter((g) => !known.has(g));
    if (unknown.length) throw new Error(`Unbekannte Gruppe: ${unknown.join(', ')}. Bekannt: ${[...known].join(', ')}`);
  }
  const items = all.filter((i) => (!only || i.lang === only) && (!groups || groups.includes(i.group)));
  const manifest = readManifest();
  const todo = items.filter((i) => manifest.entries[i.key]?.v !== fingerprint(i, cfg) || !existsSync(join(OUT_DIR, manifest.entries[i.key].f)));

  if (args.includes('--count')) {
    const chars = (list: Item[]) => list.reduce((n, i) => n + spoken(i, cfg).length, 0);
    for (const lang of LANGS) {
      const all = items.filter((i) => i.lang === lang);
      const open = todo.filter((i) => i.lang === lang);
      console.log(`${lang}: ${all.length} Ansagen, ${chars(all)} Zeichen · neu zu erzeugen: ${open.length} (${chars(open)} Zeichen)`);
    }
    const groups = [...new Set(items.map((i) => i.group))];
    for (const g of groups) console.log(`  ${g}: ${items.filter((i) => i.group === g).length} Ansagen, ${chars(items.filter((i) => i.group === g))} Zeichen`);
    console.log(`Gesamt: ${chars(items)} Zeichen, davon neu ${chars(todo)}.`);
    if (args.includes('--list')) for (const i of items) console.log(`[${i.lang}] ${args.includes('--keys') ? `${i.key} ` : ''}${spoken(i, cfg)}`);
    return;
  }

  const key = apiKey();

  if (args.includes('--voices')) {
    const res = await fetch('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': key } });
    if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const { voices } = (await res.json()) as { voices: { voice_id: string; name: string; labels?: Record<string, string>; category?: string }[] };
    for (const v of voices) console.log(`${v.voice_id}  ${v.name}  ${v.category ?? ''}  ${JSON.stringify(v.labels ?? {})}`);
    return;
  }

  if (args.includes('--sample')) {
    const langs = only ? [only] : LANGS;
    mkdirSync(join(ROOT, '.tmp'), { recursive: true });
    for (const lang of langs) {
      // ein typischer schritt mit sicherheitshinweis, damit man stimme und aussprache beurteilen kann
      const sample = items.find((i) => i.lang === lang && /BS1|bs-1/i.test(i.group) && i.text.length > 160) ?? items.find((i) => i.lang === lang)!;
      const out = join(ROOT, `.tmp/voice-sample-${lang}.mp3`);
      writeFileSync(out, await tts(spoken(sample, cfg), lang, cfg, key));
      console.log(`${out}\n  „${spoken(sample, cfg)}“`);
    }
    console.log(`Verbraucht: ${used} Zeichen.`);
    return;
  }

  console.log(`${todo.length} Ansagen zu erzeugen.`);
  let done = 0;
  for (const item of todo) {
    const file = `${item.lang}/${item.key}.mp3`;
    const path = join(OUT_DIR, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, await tts(spoken(item, cfg), item.lang, cfg, key));
    manifest.entries[item.key] = { f: file, b: statSync(path).size, g: item.group, l: item.lang, v: fingerprint(item, cfg) };
    done++;
    // zwischendurch speichern, damit ein abbruch nichts verliert
    if (done % 10 === 0 || done === todo.length) writeManifest(manifest);
    process.stdout.write(`\r${done}/${todo.length}`);
  }
  if (todo.length) console.log('');

  if (args.includes('--prune')) {
    // aufgeräumt wird immer gegen alle texte, nicht nur gegen die auswahl
    const keep = new Set(all.map((i) => i.key));
    for (const k of Object.keys(manifest.entries)) {
      if (keep.has(k)) continue;
      const p = join(OUT_DIR, manifest.entries[k].f);
      if (existsSync(p)) unlinkSync(p);
      delete manifest.entries[k];
    }
    // dateien ohne eintrag
    for (const lang of LANGS) {
      const dir = join(OUT_DIR, lang);
      if (!existsSync(dir)) continue;
      for (const f of readdirSync(dir)) if (!manifest.entries[f.replace(/\.mp3$/, '')]) unlinkSync(join(dir, f));
    }
  }
  writeManifest(manifest);
  const bytes = Object.values(manifest.entries).reduce((n, e) => n + e.b, 0);
  console.log(`Fertig. ${Object.keys(manifest.entries).length} Ansagen, ${(bytes / 1e6).toFixed(1)} MB. Verbraucht in diesem Lauf: ${used} Zeichen.`);
}

await main();
