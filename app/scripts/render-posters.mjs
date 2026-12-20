// Rendert die Bilder der Maschinen (public/machines/<id>/poster.jpg) aus dem 3D-Modell, mit der Ansicht der App
// (scene/ModelViewer.tsx: gleiches Raumlicht, Kamera fasst das Modell automatisch). Reproduzierbar statt Handarbeit.
//
//   npm run preview:prod   (oder npm run dev)
//   node scripts/render-posters.mjs http://localhost:3000 [bs-1 ...]
//
// Das Portal zeigt nur Maschinen des gewählten Herstellers, darum wählt das Skript je Modell den Hersteller.
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { chromiumPath } from './shot.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// modell → gestaltung des herstellers im portal (data/brands.ts)
const BRAND_OF = { 'bs-1': 'bortheim', 'vm-200': 'merovia' };
const WIDTH = 960;
const HEIGHT = 720;

const [base, ...wanted] = process.argv.slice(2);
if (!base) throw new Error('Aufruf: node scripts/render-posters.mjs <basis-url> [modell …]');
const models = wanted.length ? wanted : Object.keys(BRAND_OF);

const browser = await chromium.launch({ executablePath: chromiumPath(), args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'] });
for (const id of models) {
  const brand = BRAND_OF[id];
  if (!brand) throw new Error(`Kein Hersteller für ${id} in BRAND_OF`);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' });
  const page = await ctx.newPage();
  await page.addInitScript((b) => {
    localStorage.setItem('bm.lang', 'de');
    localStorage.setItem('bm.profile', JSON.stringify({ level: 2, role: 'manufacturer' }));
    localStorage.setItem('bm.brand', b);
  }, brand);
  await page.goto(`${base}/portal/machines`, { waitUntil: 'networkidle' });
  // überlagerungen des 3d-fensters (zum beispiel „bild zeigen“) gehören nicht ins poster, vor dem laden ausblenden
  await page.addStyleTag({ content: 'button.viewer-chip, .viewer-overlay { opacity: 0 !important; }' });
  await page.getByRole('button', { name: 'In 3D drehen' }).first().click();
  // modell laden und eine weile stehen lassen, damit licht und schatten fertig sind
  const canvas = page.locator('canvas').first();
  await canvas.waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForTimeout(9000);
  const shot = await canvas.screenshot();
  const out = join(ROOT, 'public', 'machines', id, 'poster.jpg');
  // 4:3, mittig beschnitten, klein genug für die liste
  await sharp(shot).resize(WIDTH, HEIGHT, { fit: 'cover', position: 'centre' }).jpeg({ quality: 78, mozjpeg: true }).toFile(out);
  console.log(`${id}: ${out}`);
  await ctx.close();
}
await browser.close();
