// verkleinert einen 3d-scan (glb) für handy und quest:
// höchstens 100 000 dreiecke, texturen höchstens 2048 px als webp, quantisierung, ziel unter 5 mb.
// kein draco und kein meshopt in der ausgabe: beides bräuchte webassembly, das die csp der app nicht erlaubt.
//
//   node scripts/prepare-model.mjs <eingabe.glb> <name> [--max-tris 100000] [--texture 2048] [--center] [--lit] [--max-metal 0.3]
//
// ausgabe: public/models/<name>.glb. --center legt den mittelpunkt auf den ursprung (für einzelteile).
// --lit behält die beleuchtung, sonst gilt KHR_materials_unlit (die farben eines scans sind schon „gebacken“).
import { mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsUnlit } from '@gltf-transform/extensions';
import { center, dedup, prune, quantize, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TARGET_BYTES = 5 * 1024 * 1024;
const LIMIT_BYTES = 10 * 1024 * 1024;
const FORBIDDEN = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_texture_basisu', 'EXT_texture_avif'];

function args(argv) {
  const out = { maxTris: 100_000, texture: 2048, center: false, lit: false, maxMetal: null, rest: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--max-tris') out.maxTris = Number(argv[++i]);
    else if (a === '--texture') out.texture = Number(argv[++i]);
    else if (a === '--center') out.center = true;
    else if (a === '--lit') out.lit = true;
    else if (a === '--max-metal') out.maxMetal = Number(argv[++i]);
    else out.rest.push(a);
  }
  return out;
}

export function triangles(doc) {
  let n = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue;
      const idx = prim.getIndices();
      n += Math.floor((idx ? idx.getCount() : prim.getAttribute('POSITION')?.getCount() ?? 0) / 3);
    }
  }
  return n;
}

const mb = (b) => `${(b / 1024 / 1024).toFixed(2)} MB`;

export async function prepareModel(input, name, opts = {}) {
  const o = { maxTris: 100_000, texture: 2048, center: false, lit: false, maxMetal: null, ...opts };
  await MeshoptDecoder.ready;
  await MeshoptSimplifier.ready;
  // lesen kann auch meshopt-komprimierte dateien, geschrieben wird ohne
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(input);
  const before = triangles(doc);

  await doc.transform(dedup(), weld());
  let tris = triangles(doc);
  // schrittweise vereinfachen, bis die grenze passt
  for (let round = 0; tris > o.maxTris && round < 6; round++) {
    const ratio = Math.max(0.01, (o.maxTris / tris) * 0.95);
    await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.002 + round * 0.004 }), weld());
    tris = triangles(doc);
  }

  await doc.transform(
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [o.texture, o.texture], quality: 80 }),
    ...(o.center ? [center({ pivot: 'center' })] : []),
    prune(),
    quantize(),
  );

  // die szenen der app haben kein umgebungslicht zum spiegeln: voll metallische flächen würden schwarz. daher begrenzen.
  if (o.maxMetal !== null) for (const m of doc.getRoot().listMaterials()) m.setMetallicFactor(Math.min(m.getMetallicFactor(), o.maxMetal));

  if (!o.lit) {
    const unlit = doc.createExtension(KHRMaterialsUnlit);
    for (const m of doc.getRoot().listMaterials()) m.setExtension('KHR_materials_unlit', unlit.createUnlit());
  }

  // verbotene erweiterungen entfernen, die app könnte sie nicht lesen
  for (const ext of doc.getRoot().listExtensionsUsed()) if (FORBIDDEN.includes(ext.extensionName)) ext.dispose();

  const outDir = resolve(ROOT, 'public', 'models');
  mkdirSync(outDir, { recursive: true });
  const out = resolve(outDir, `${name}.glb`);
  await io.write(out, doc);
  const bytes = statSync(out).size;
  const textures = doc.getRoot().listTextures().map((t) => t.getImage()?.byteLength ?? 0);
  return { out, bytes, before, tris, textures: textures.length, textureBytes: textures.reduce((a, b) => a + b, 0) };
}

// als kommandozeile
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = args(process.argv.slice(2));
  const [input, name] = a.rest;
  if (!input || !name || !/^[a-z0-9-]+$/.test(name)) {
    console.error('Aufruf: node scripts/prepare-model.mjs <eingabe.glb> <name aus a-z, 0-9, -> [--max-tris 100000] [--texture 2048] [--center] [--lit] [--max-metal 0.3]');
    process.exit(1);
  }
  const r = await prepareModel(resolve(input), name, a);
  console.log(`${r.out}`);
  console.log(`  Dreiecke: ${r.before} → ${r.tris} (Grenze ${a.maxTris})`);
  console.log(`  Texturen: ${r.textures}, zusammen ${mb(r.textureBytes)}, höchstens ${a.texture} px, WebP`);
  console.log(`  Datei: ${mb(r.bytes)} (Ziel unter ${mb(TARGET_BYTES)})`);
  if (r.bytes > LIMIT_BYTES) {
    console.error(`  ZU GROSS: über ${mb(LIMIT_BYTES)}. Mit --max-tris 60000 --texture 1024 noch einmal versuchen.`);
    process.exit(2);
  }
  if (r.bytes > TARGET_BYTES) console.warn('  Hinweis: über 5 MB. Für Handys mit 3 GB RAM besser --texture 1024.');
}
