// teilt ein detailliertes 3d-modell (glb mit vielen benannten objekten) in eine feste kulisse und bewegliche bauteile.
// das ergebnis ist die eingabe für scripts/import-content.mjs (scan/scan_full_raw.glb und scan/part_<name>_raw.glb).
//
//   node scripts/split-model.mjs <modell, z. B. bs-1>
//
// liest content/<modell>/split.json:
//   source    pfad zur roh-datei (glb), relativ zu prototype/
//   rotateY   drehung um die hochachse in grad, damit die schauseite nach +z zeigt
//   scale     maßstab, damit die maschine in meter passt
//   at        { x, z } mittelpunkt der standfläche in meter, y = 0 ist der boden
//   parts     { <teilname>: [regex auf objektnamen, …] }, alles andere bleibt in der kulisse
//   drop      optional, [regex auf objektnamen, …]: diese objekte entfallen ganz (zum Beispiel Schriftzüge aus Geometrie)
//   retouch   optional, [{ texture, regions: [[x, y, breite, höhe, "#rrggbb"], …] }]: übermalt stellen einer textur (zum Beispiel Markenschriftzüge)
//             mit fester Farbe oder, ohne Farbe, mit dem Mittelwert des Streifens darüber. texture ist der Index in der glb, x und y in Pixeln der Originaltextur.
//
// ausgabe: content/<modell>/scan/*.glb (von git ignoriert) und eine tabelle mit den mittelpunkten der teile
// in meter. diese zahlen gehören in content/<modell>/config.json unter parts.<id>.position.
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds, prune } from '@gltf-transform/functions';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// 4x4-matrizen, spaltenweise wie in gltf
const mul = (a, b) => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
const rotY = (deg) => {
  const t = (deg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
};
const scale = (s) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1];
const move = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);


// stellen einer textur übermalen, einmal berechnet und für alle teile wiederverwendet
const retouched = new Map();
async function retouch(doc, recipe) {
  for (const r of recipe.retouch ?? []) {
    const tex = doc.getRoot().listTextures()[r.texture];
    if (!tex) throw new Error(`retouch: Textur ${r.texture} fehlt`);
    if (!retouched.has(r.texture)) {
      const input = Buffer.from(tex.getImage());
      const { width, height } = await sharp(input).metadata();
      const overlays = [];
      for (const [x, y, w, h, color] of r.regions) {
        // mit fester farbe ("#rrggbb") oder dem mittelwert des streifens über der stelle
        let [R, G, B] = color ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) : [0, 0, 0];
        if (!color) {
          const band = await sharp(input).extract({ left: x, top: Math.max(0, y - 45), width: Math.min(w, width - x), height: 30 }).stats();
          [R, G, B] = band.channels.map((c) => Math.round(c.mean));
        }
        overlays.push({ input: { create: { width: Math.min(w, width - x), height: Math.min(h, height - y), channels: 3, background: { r: R, g: G, b: B } } }, left: x, top: y });
      }
      const out = sharp(input).composite(overlays);
      // das format der textur bleibt erhalten, sonst stimmt der mime-typ in der glb nicht mehr
      retouched.set(r.texture, await (tex.getMimeType() === 'image/jpeg' ? out.jpeg({ quality: 92 }) : out.png()).toBuffer());
    }
    tex.setImage(retouched.get(r.texture));
  }
}

async function load(recipe, T) {
  const doc = await io.read(resolve(ROOT, recipe.source));
  await retouch(doc, recipe);
  // animationen würden die neue lage überschreiben, und animierte objekte lassen sich nicht einfach flachziehen
  for (const a of doc.getRoot().listAnimations()) a.dispose();
  const scene = doc.getRoot().listScenes()[0];
  let meshNodes = doc.getRoot().listNodes().filter((n) => n.getMesh());
  const world = new Map(meshNodes.map((n) => [n, n.getWorldMatrix()]));
  // objekte, die ganz entfallen sollen (zum beispiel schriftzüge und logos aus geometrie)
  const drops = (recipe.drop ?? []).map((d) => new RegExp(d));
  for (const n of meshNodes) if (drops.some((re) => re.test(clean(n.getName())))) n.dispose();
  const base = mul(scale(recipe.scale), rotY(recipe.rotateY));
  // jedes objekt mit seiner weltlage direkt unter die szene hängen, dann drehen, skalieren und verschieben
  meshNodes = meshNodes.filter((n) => !n.isDisposed());
  for (const n of meshNodes) {
    scene.addChild(n);
    n.setMatrix(T ? mul(T, mul(base, world.get(n))) : mul(base, world.get(n)));
  }
  return doc;
}

const clean = (s) => s.replace(/[^\x20-\x7e]/g, '?');

async function keep(doc, wanted) {
  for (const n of doc.getRoot().listNodes()) if (n.getMesh() && !wanted(clean(n.getName()))) n.dispose();
  await doc.transform(prune());
}

const center = (doc) => {
  const b = getBounds(doc.getRoot().listScenes()[0]);
  return { min: b.min, max: b.max, c: [0, 1, 2].map((i) => (b.min[i] + b.max[i]) / 2) };
};
const r3 = (v) => Math.round(v * 1000) / 1000;

export async function splitModel(model) {
  const dir = join(ROOT, 'content', model);
  const recipe = JSON.parse(readFileSync(join(dir, 'split.json'), 'utf8'));
  const out = join(dir, 'scan');
  mkdirSync(out, { recursive: true });

  // erst drehen und skalieren, dann auf den boden stellen und mittig setzen
  const probe = await load(recipe, null);
  const b = getBounds(probe.getRoot().listScenes()[0]);
  const T = move(recipe.at.x - (b.min[0] + b.max[0]) / 2, -b.min[1], recipe.at.z - (b.min[2] + b.max[2]) / 2);

  const groups = Object.entries(recipe.parts).map(([name, patterns]) => ({ name, res: patterns.map((p) => new RegExp(p)) }));
  const claimed = new Map();
  const rows = [];
  for (const g of groups) {
    const doc = await load(recipe, T);
    await keep(doc, (n) => {
      const hit = g.res.some((re) => re.test(n));
      if (hit) claimed.set(n, g.name);
      return hit;
    });
    const n = doc.getRoot().listNodes().filter((x) => x.getMesh()).length;
    if (!n) throw new Error(`Teil "${g.name}": kein Objekt passt zu den Mustern`);
    const c = center(doc);
    await io.write(join(out, `part_${g.name}_raw.glb`), doc);
    rows.push({ name: g.name, objects: n, position: c.c.map(r3), size: [0, 1, 2].map((i) => r3(c.max[i] - c.min[i])) });
  }
  const full = await load(recipe, T);
  await keep(full, (n) => !claimed.has(n));
  await io.write(join(out, 'scan_full_raw.glb'), full);
  const f = center(full);
  return { rows, rest: full.getRoot().listNodes().filter((x) => x.getMesh()).length, bounds: { min: f.min.map(r3), max: f.max.map(r3) }, out };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const model = process.argv[2];
  if (!model || !/^[a-z0-9-]+$/.test(model)) {
    console.error('Aufruf: node scripts/split-model.mjs <modell, z. B. bs-1>');
    process.exit(1);
  }
  try {
    const r = await splitModel(model);
    console.log(`Ausgabe: ${r.out}`);
    console.log(`Kulisse: ${r.rest} Objekte, von ${r.bounds.min.join(', ')} bis ${r.bounds.max.join(', ')} (Meter)`);
    for (const p of r.rows) console.log(`  ${p.name.padEnd(12)} ${String(p.objects).padStart(3)} Objekte  Mitte [${p.position.join(', ')}]  Größe [${p.size.join(', ')}]`);
  } catch (e) {
    console.error(`FEHLER: ${e.message}`);
    process.exit(1);
  }
}
