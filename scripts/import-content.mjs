// erzeugt aus prototype/content/<modell>/ die daten der echten maschine:
//   src/data/content/<modell>.json        maschine, bauteile, anleitung, fehler, liste der dateien
//   public/machines/<modell>/photos/*.webp fotos, lange kante 1280 px, ohne metadaten (auch ohne gps)
//   public/machines/<modell>/video/*.mp4   kurze clips je schritt (höchstens 15 mb)
//   public/models/<modell>*.glb             verkleinerter scan und einzelteile (scripts/prepare-model.mjs)
//
//   node scripts/import-content.mjs bs-1 [--skip-model]
//
// danach: npm test (prüft die anleitung mit demselben parser wie die app), npm run build, committen.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { prepareModel } from './prepare-model.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LANGS = ['en', 'id', 'de'];
const MAX_VIDEO = 15 * 1024 * 1024;
const I = [0, 0, 0, 1];
const warnings = [];
const warn = (m) => {
  warnings.push(m);
  console.warn(`  Hinweis: ${m}`);
};

// ---- csv: komma oder semikolon (excel in de und id), anführungszeichen, utf-8 mit oder ohne bom ----
export function parseCsv(text) {
  const src = text.replace(/^﻿/, '');
  const first = src.split(/\r?\n/)[0] ?? '';
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim() !== ''));
  const keys = (head ?? []).map((h) => h.trim().toLowerCase());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

const hash = (file) => createHash('sha1').update(readFileSync(file)).digest('hex').slice(0, 8);
const yes = (v) => /^(yes|ya|ja|y|1|true|x)$/i.test(v ?? '');

function l10n(row, key, fallbackLabel) {
  const out = {};
  for (const l of LANGS) out[l] = row[`${key}_${l}`] ?? '';
  if (!out.id && !out.en) return null;
  if (!out.en) {
    warn(`${fallbackLabel}: englischer Text fehlt, der indonesische steht dort`);
    out.en = out.id;
  }
  if (!out.id) {
    warn(`${fallbackLabel}: indonesischer Text fehlt, der englische steht dort`);
    out.id = out.en;
  }
  if (!out.de) out.de = out.en;
  return out;
}

export async function importContent(model, { skipModel = false } = {}) {
  const dir = join(ROOT, 'content', model);
  const config = JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8'));
  const stepsFile = join(dir, 'texts', 'steps.csv');
  if (!existsSync(stepsFile)) throw new Error(`${stepsFile} fehlt. Vorlage: texts/steps.example.csv`);
  const rows = parseCsv(readFileSync(stepsFile, 'utf8')).sort((a, b) => Number(a.step) - Number(b.step));
  if (rows.length < 2 || rows.length > 12) throw new Error(`steps.csv: ${rows.length} Schritte, erwartet 2 bis 12`);
  let deMissing = false;

  const partOf = (name, where) => {
    const id = config.partNames[name?.toLowerCase()] ?? (config.parts[name] ? name : null);
    if (!id) throw new Error(`${where}: Bauteil "${name}" ist in config.json unter partNames nicht bekannt`);
    return id;
  };

  // ---- fotos und videos ----
  const out = join(ROOT, 'public', 'machines', model);
  // nur die eigenen ordner leeren: poster.jpg im selben ordner stammt aus einem anderen schritt und bleibt
  for (const sub of ['photos', 'video']) rmSync(join(out, sub), { recursive: true, force: true });
  mkdirSync(join(out, 'photos'), { recursive: true });
  mkdirSync(join(out, 'video'), { recursive: true });
  const assets = [];
  const addAsset = (rel, file) => {
    const src = `${rel}?v=${hash(file)}`;
    assets.push({ src, bytes: statSync(file).size });
    return src;
  };
  const photosIn = join(dir, 'photos');
  const photoFiles = existsSync(photosIn) ? readdirSync(photosIn).filter((f) => /\.(jpe?g|png|webp|heic)$/i.test(f)).sort() : [];
  const converted = new Map();
  for (const f of photoFiles) {
    const name = basename(f).replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
    const target = join(out, 'photos', `${name}.webp`);
    // rotate() übernimmt die ausrichtung aus exif, danach fallen alle metadaten weg (auch gps)
    await sharp(join(photosIn, f)).rotate().resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true }).webp({ quality: 75 }).toFile(target);
    converted.set(name, addAsset(`machines/${model}/photos/${name}.webp`, target));
  }
  const videosIn = join(dir, 'video');
  const videos = new Map();
  for (const f of existsSync(videosIn) ? readdirSync(videosIn).filter((x) => /^s\d+.*\.mp4$/i.test(x)) : []) {
    const file = join(videosIn, f);
    if (statSync(file).size > MAX_VIDEO) {
      warn(`${f} ist größer als 15 MB und wird nicht übernommen. Bitte kürzen oder kleiner exportieren.`);
      continue;
    }
    const name = f.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-');
    const target = join(out, 'video', name);
    copyFileSync(file, target);
    videos.set(name, addAsset(`machines/${model}/video/${name}`, target));
  }

  // ---- 3d ----
  let modelInfo = null;
  const scanDir = join(dir, 'scan');
  const full = join(scanDir, 'scan_full_raw.glb');
  if (!skipModel && existsSync(full)) {
    console.log('Scan verkleinern …');
    // modelOptions.lit: ein detailliertes modell mit eigenen materialien behält seine beleuchtung (sonst gilt „unlit“ wie bei scans)
    const lit = config.modelOptions?.lit === true;
    const maxMetal = config.modelOptions?.maxMetal ?? null;
    const r = await prepareModel(full, model, { lit, maxMetal });
    console.log(`  ${model}.glb: ${r.before} → ${r.tris} Dreiecke, ${(r.bytes / 1e6).toFixed(2)} MB`);
    if (r.bytes > 5 * 1024 * 1024) warn(`${model}.glb ist größer als 5 MB`);
    const parts = {};
    for (const f of readdirSync(scanDir).filter((x) => /^part_.+_raw\.glb$/i.test(x))) {
      const name = f.replace(/^part_/i, '').replace(/_raw\.glb$/i, '').toLowerCase();
      const id = partOf(name, f);
      // modelOptions.partTexture: kleinere texturen für die teile, wenn die maschine sonst über 8 mb offline-größe kommt
      const p = await prepareModel(join(scanDir, f), `${model}-${name}`, { center: true, maxTris: 20_000, texture: config.modelOptions?.partTexture ?? 1024, lit, maxMetal });
      console.log(`  ${model}-${name}.glb: ${p.tris} Dreiecke, ${(p.bytes / 1e6).toFixed(2)} MB`);
      parts[id] = addAsset(`models/${model}-${name}.glb`, p.out);
    }
    const src = addAsset(`models/${model}.glb`, r.out);
    modelInfo = { src, parts, bytes: r.bytes };
  } else if (skipModel) {
    // nur texte und fotos neu: das schon importierte modell bleibt
    const previous = join(ROOT, 'src', 'data', 'content', `${model}.json`);
    const old = existsSync(previous) ? JSON.parse(readFileSync(previous, 'utf8')) : null;
    if (old?.model) {
      modelInfo = old.model;
      for (const a of old.assets ?? []) if (a.src.startsWith('models/')) assets.push(a);
    }
  } else warn('scan/scan_full_raw.glb fehlt, es bleibt der Platzhalter aus Grundformen');

  // ---- anleitung ----
  const home = Object.fromEntries(Object.entries(config.parts).map(([id, p]) => [id, p.position]));
  const ins = config.instruction;
  // schritte einer anleitung aus ihrer tabelle. fotos und videos (sXX_…) gehören zur hauptanleitung
  const buildSteps = (rows, moves, withMedia) => {
  const pose = { ...home };
  const steps = rows.map((r, i) => {
    const n = Number(r.step);
    if (n !== i + 1) throw new Error(`steps.csv: Schritte müssen 1, 2, 3 … heißen (gefunden ${r.step})`);
    const where = `Schritt ${n}`;
    const title = l10n(r, 'title', `${where}, Titel`);
    const text = l10n(r, 'text', `${where}, Text`);
    if (!title || !text) throw new Error(`${where}: Titel und Text fehlen`);
    if (!r.title_de || !r.text_de) deMissing = true;
    const safety = l10n(r, 'safety', `${where}, Sicherheit`);
    const part = partOf(r.part, where);
    // bewegungen aus config.json: zur zielposition oder zurück in die grundpose
    const transforms = (moves?.[String(n)] ?? []).flatMap((m) => {
      const id = partOf(m.part, `${where}, moves`);
      const from = pose[id];
      const to = m.home ? home[id] : m.to;
      pose[id] = to;
      return [
        { t: 0, part: id, position: from, rotation: I },
        { t: 1600, part: id, position: to, rotation: I },
      ];
    });
    const tag = `s${String(n).padStart(2, '0')}`;
    const media = !withMedia ? [] : [
      ...[...converted.entries()].filter(([name]) => name === tag || name.startsWith(`${tag}_`)).map(([name, src], k) => ({ kind: 'photo', src, alt: { en: `${title.en} (photo ${k + 1})`, id: `${title.id} (foto ${k + 1})`, de: `${title.de} (Foto ${k + 1})` }, name })),
      ...[...videos.entries()].filter(([name]) => name.startsWith(tag)).map(([, src]) => ({ kind: 'video', src, alt: { en: `${title.en} (video)`, id: `${title.id} (video)`, de: `${title.de} (Video)` } })),
    ]
      // vorher vor nachher
      .sort((a, b) => (a.name?.includes('before') ? -1 : 0) - (b.name?.includes('before') ? -1 : 0))
      .map(({ name: _name, ...m }) => m);
    return {
      id: `s${n}`,
      part,
      title,
      text,
      ...(safety ? { safety } : {}),
      ...(n === 1 ? { lockout: true } : yes(r.proof) ? { critical: true } : {}),
      camera: config.parts[part].camera,
      durationMs: 2000,
      transforms,
      ...(media.length ? { media } : {}),
    };
  });
  for (const [id, p] of Object.entries(pose)) if (p.join() !== home[id].join()) warn(`${id} ist am Ende nicht in der Grundpose. Fehlt in config.json unter moves ein "home": true?`);
  return steps;
  };
  const steps = buildSteps(rows, config.moves, true);

  // weitere anleitungen derselben maschine (config.extraInstructions), je eine tabelle in texts/
  const extra = (config.extraInstructions ?? []).map((x) => {
    const file = join(dir, 'texts', x.steps);
    if (!existsSync(file)) throw new Error(`${file} fehlt (extraInstructions ${x.id})`);
    const xrows = parseCsv(readFileSync(file, 'utf8')).sort((a, b) => Number(a.step) - Number(b.step));
    if (xrows.length < 2 || xrows.length > 12) throw new Error(`${x.steps}: ${xrows.length} Schritte, erwartet 2 bis 12`);
    return { ins: x, steps: buildSteps(xrows, x.moves, false) };
  });
  if (deMissing) warn('Deutsche Texte fehlen (Spalten title_de, text_de), dort steht vorerst Englisch. Die Anleitung bleibt ein Entwurf.');

  const faultsFile = join(dir, 'texts', 'faults.csv');
  const faults = existsSync(faultsFile)
    ? parseCsv(readFileSync(faultsFile, 'utf8')).map((f, i) => ({
        code: `${config.faultPrefix ?? 'BS'}-${String(i + 1).padStart(2, '0')}`,
        title: l10n(f, 'symptom', `Fehler ${i + 1}`) ?? { en: '?', id: '?', de: '?' },
        instructionId: ins.id,
      }))
    : [];

  // offline nur, was eine anleitung wirklich zeigt, dazu die modelle
  const used = new Set(steps.flatMap((s) => (s.media ?? []).map((m) => m.src)));
  const needed = assets.filter((a) => used.has(a.src) || a.src.startsWith('models/'));
  if (needed.length < assets.length) warn(`${assets.length - needed.length} Fotos gehören zu keinem Schritt (Name nicht sXX_…) und werden offline nicht mitgeladen`);

  const tools = Object.fromEntries([
    ...Object.entries(config.tools ?? {}).map(([n, tool]) => [`${ins.id}/s${n}`, tool]),
    ...extra.flatMap(({ ins: x }) => Object.entries(x.tools ?? {}).map(([n, tool]) => [`${x.id}/s${n}`, tool])),
  ]);
  const asInstruction = (x, xsteps) => ({
    formatVersion: 2,
    id: x.id,
    machineId: config.id,
    category: x.category,
    requiredLevel: x.requiredLevel,
    redLine: x.redLine,
    ...(x.remoteAcceptance !== undefined ? { remoteAcceptance: x.remoteAcceptance } : {}),
    title: x.title,
    source: 'builtin',
    review: 'draft',
    author: 'Jonas Weber',
    translationSimulated: false,
    placeholder: false,
    createdAt: new Date().toISOString(),
    steps: xsteps,
  });
  const content = {
    _hinweis: `Erzeugt von scripts/import-content.mjs am ${new Date().toISOString().slice(0, 10)}. Nicht von Hand pflegen, sondern content/${model}/ ändern und neu importieren.`,
    id: config.id,
    serial: config.serial,
    placeholder: false,
    name: config.name,
    type: config.type,
    model: modelInfo,
    backdrop: config.backdrop,
    parts: Object.fromEntries(Object.entries(config.parts).map(([id, p]) => [id, { position: p.position, rotation: p.rotation ?? I, camera: p.camera }])),
    lockout: config.lockout,
    tools,
    faults,
    instructions: [asInstruction(ins, steps), ...extra.map(({ ins: x, steps: xs }) => asInstruction(x, xs))],
    assets: needed,
  };
  const target = join(ROOT, 'src', 'data', 'content', `${model}.json`);
  writeFileSync(target, JSON.stringify(content, null, 2) + '\n');
  return { target, steps: steps.length, photos: converted.size, videos: videos.size, model: modelInfo, assets, warnings };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const model = process.argv[2];
  if (!model || !/^[a-z0-9-]+$/.test(model)) {
    console.error('Aufruf: node scripts/import-content.mjs <modell, z. B. bs-1> [--skip-model]');
    process.exit(1);
  }
  try {
    const r = await importContent(model, { skipModel: process.argv.includes('--skip-model') });
    const mb = r.assets.reduce((s, a) => s + a.bytes, 0) / 1e6;
    console.log(`\n${r.target}`);
    console.log(`  ${r.steps} Schritte, ${r.photos} Fotos, ${r.videos} Videos, Modell: ${r.model ? 'ja' : 'Platzhalter'}, zusammen ${mb.toFixed(1)} MB zum Offline-Laden`);
    console.log(`  ${r.warnings.length} Hinweise. Jetzt: npm test && npm run build`);
  } catch (e) {
    console.error(`FEHLER: ${e.message}`);
    process.exit(1);
  }
}
