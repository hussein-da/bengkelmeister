// Messtabelle der 3D-Modelle (Entwicklerwerkzeug, nicht Teil des Builds).
//
//   node scripts/measure-3d.mjs [basis-url]      z. b. http://localhost:3000 (npm run preview:prod)
//
// Ohne URL nur die Dateiwerte (Größe, Dreiecke, Teile, Materialien, Texturen). Mit URL zusätzlich je Maschine
// ein kalter Aufruf von Schritt 1 der ersten Anleitung in Chromium, gedrosselt wie die DevTools-Profile
// „Fast 4G“ und „Slow 4G“ (CPU 4x langsamer), ohne Service Worker und ohne Cache. Gemessen werden Ladezeit
// der Modelldateien, Zeit bis zum fertigen Bild und Draw-Calls je Bild (gezählt an WebGL, Schatten inklusive).
// Ausgabe als Markdown-Tabelle für docs/3d-messung.md.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { chromiumPath } from './shot.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MODELS = join(ROOT, 'public', 'models');
const MACHINES = [
  { id: 'bs-1', guide: 'bs-1-belt' },
  { id: 'ra-6', guide: 'ra-6-gripper' },
  { id: 'sg-4', guide: 'sg-4-battery' },
  { id: 'lc-3015', guide: 'lc-3015-slat' },
];
// devtools-profile: durchsatz in bit/s, rtt in ms (so wie chrome sie anwendet)
const PROFILES = [
  { name: 'Fast 4G', down: 9_000_000, up: 1_500_000, latency: 165 },
  { name: 'Slow 4G', down: 1_600_000, up: 750_000, latency: 562.5 },
];

// liest die json-hälfte einer glb-datei und zählt, was die grafikkarte bekommt
function glbFacts(file) {
  const buf = readFileSync(file);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file} ist keine GLB-Datei`);
  const len = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
  const bin = buf.subarray(20 + len + 8);
  let triangles = 0;
  let primitives = 0;
  for (const mesh of json.meshes ?? []) {
    for (const p of mesh.primitives) {
      primitives++;
      const count = p.indices !== undefined ? json.accessors[p.indices].count : json.accessors[p.attributes.POSITION].count;
      if ((p.mode ?? 4) === 4) triangles += count / 3;
    }
  }
  // instanzen: ein mesh an mehreren knoten wird mehrfach gezeichnet
  const uses = new Map();
  for (const n of json.nodes ?? []) if (n.mesh !== undefined) uses.set(n.mesh, (uses.get(n.mesh) ?? 0) + 1);
  let drawn = 0;
  for (const [m, k] of uses) for (const p of json.meshes[m].primitives) drawn += k * ((p.mode ?? 4) === 4 ? (p.indices !== undefined ? json.accessors[p.indices].count : json.accessors[p.attributes.POSITION].count) / 3 : 0);
  let maxTex = 0;
  for (const img of json.images ?? []) {
    const view = json.bufferViews[img.bufferView];
    const data = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    const size = imageSize(data);
    if (size) maxTex = Math.max(maxTex, size[0], size[1]);
  }
  return { bytes: buf.length, triangles: drawn || triangles, primitives, materials: json.materials?.length ?? 0, textures: json.images?.length ?? 0, maxTex };
}

function imageSize(d) {
  if (d[0] === 0x89 && d[1] === 0x50) return [d.readUInt32BE(16), d.readUInt32BE(20)];
  if (d[0] === 0xff && d[1] === 0xd8) {
    let i = 2;
    while (i < d.length) {
      const marker = d[i + 1];
      const size = d.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return [d.readUInt16BE(i + 7), d.readUInt16BE(i + 5)];
      i += 2 + size;
    }
  }
  if (d.subarray(0, 4).toString() === 'RIFF') {
    const kind = d.subarray(12, 16).toString();
    if (kind === 'VP8X') return [1 + d.readUIntLE(24, 3), 1 + d.readUIntLE(27, 3)];
    if (kind === 'VP8 ') return [d.readUInt16LE(26) & 0x3fff, d.readUInt16LE(28) & 0x3fff];
    if (kind === 'VP8L') {
      const bits = d.readUInt32LE(21);
      return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
    }
  }
  return null;
}

function fileTable() {
  const files = readdirSync(MODELS).filter((f) => f.endsWith('.glb'));
  return MACHINES.map(({ id }) => {
    const own = files.filter((f) => f === `${id}.glb` || f.startsWith(`${id}-`));
    const facts = own.map((f) => glbFacts(join(MODELS, f)));
    const sum = (k) => facts.reduce((a, f) => a + f[k], 0);
    return { id, files: own.length, bytes: sum('bytes'), triangles: Math.round(sum('triangles')), primitives: sum('primitives'), materials: sum('materials'), textures: sum('textures'), maxTex: Math.max(...facts.map((f) => f.maxTex)) };
  });
}

// zählt draw-calls je bild: eigene raf-schleife schneidet die aufrufe in bilder
const COUNTER = () => {
  const frames = [];
  let calls = 0;
  let tris = 0;
  for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) {
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const orig = C.prototype[name];
      if (!orig) continue;
      C.prototype[name] = function (mode, a, b, c, d) {
        calls++;
        // drawElements(mode, count, …), drawArrays(mode, first, count, …)
        const count = name.startsWith('drawElements') ? a : b;
        const inst = name === 'drawElementsInstanced' ? d : name === 'drawArraysInstanced' ? c : 1;
        if (mode === 4) tris += (count / 3) * inst;
        return orig.apply(this, arguments);
      };
    }
  }
  const tick = () => {
    if (calls) frames.push({ t: performance.now(), calls, tris: Math.round(tris) });
    calls = 0;
    tris = 0;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  window.__frames = frames;
};

async function measure(browser, base, machine, profile) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block' });
  await ctx.addInitScript(() => {
    localStorage.setItem('bm.lang', 'de');
    localStorage.setItem('bm.profile', JSON.stringify({ level: 2, role: 'technician' }));
  });
  await ctx.addInitScript(COUNTER);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: profile.latency, downloadThroughput: profile.down / 8, uploadThroughput: profile.up / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const models = [];
  page.on('requestfinished', (r) => {
    if (/\/models\/.+\.glb/.test(r.url())) models.push(r.timing().startTime + r.timing().responseEnd);
  });
  const start = Date.now();
  await page.goto(`${base}/guide/${machine.guide}?role=technician`, { waitUntil: 'load', timeout: 180_000 });
  // fertig: alle modelldateien da, danach 3 s ruhe im netz
  await page.waitForLoadState('networkidle', { timeout: 180_000 });
  await page.waitForTimeout(3000);
  const navStart = await page.evaluate(() => performance.timeOrigin);
  const frames = await page.evaluate(() => window.__frames);
  await ctx.close();
  const max = Math.max(0, ...frames.map((f) => f.calls));
  const full = frames.find((f) => f.calls >= max * 0.9);
  const last = frames.filter((f) => f.calls === max).at(-1);
  return {
    models: models.length,
    modelsMs: models.length ? Math.round(Math.max(...models) - navStart) : null,
    readyMs: full ? Math.round(full.t) : null,
    drawCalls: max,
    tris: last?.tris ?? 0,
    wallMs: Date.now() - start,
    navStart,
  };
}

const mb = (b) => (b / 1024 / 1024).toFixed(1).replace('.', ',');
const s = (ms) => (ms === null ? '–' : `${(ms / 1000).toFixed(1).replace('.', ',')} s`);
const k = (n) => n.toLocaleString('de-DE');

const table = fileTable();
console.log('| Maschine | Dateien | Größe | Dreiecke | Teil-Meshes | Materialien | Texturen (größte) |');
console.log('|---|---|---|---|---|---|---|');
for (const r of table) console.log(`| ${r.id} | ${r.files} | ${mb(r.bytes)} MB | ${k(r.triangles)} | ${r.primitives} | ${r.materials} | ${r.textures} (${r.maxTex} px) |`);

const base = process.argv[2];
if (base) {
  const browser = await chromium.launch({ executablePath: chromiumPath(), args: ['--use-angle=metal', '--enable-gpu'] });
  console.log('');
  console.log(`| Maschine | Profil | Modelle geladen | Bild fertig | Draw-Calls je Bild | Dreiecke je Bild |`);
  console.log('|---|---|---|---|---|---|');
  for (const m of MACHINES) {
    for (const p of PROFILES) {
      const r = await measure(browser, base.replace(/\/$/, ''), m, p);
      console.log(`| ${m.id} | ${p.name} | ${s(r.modelsMs)} (${r.models} Dateien) | ${s(r.readyMs)} | ${r.drawCalls} | ${k(r.tris)} |`);
    }
  }
  await browser.close();
}
