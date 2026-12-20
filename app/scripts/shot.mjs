// Bildschirmfotos der App für die Prüfung von Hand (Entwicklerwerkzeug, nicht Teil des Builds).
//
//   node scripts/shot.mjs <basis-url> <ausgabe-ordner> <plan.json>
//
// plan.json: [{ "name": "k3-sperre", "path": "/guide/vm-200-heating", "width": 390, "dark": false,
//               "storage": { "bm.profile": "{\"level\":3,\"role\":\"technician\"}" },
//               "clicks": ["text=K3-Lizenz eintragen"], "wait": 600 }]
//
// Jeder Eintrag startet mit leerem Speicher. Gemeldet werden Konsolenfehler, waagerechter Überlauf und
// Bedienziele unter 44 px. Browser: Chromium aus dem Playwright-Cache oder CHROMIUM_PATH.
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

export function chromiumPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const cache = join(homedir(), 'Library', 'Caches', 'ms-playwright');
  const linux = join(homedir(), '.cache', 'ms-playwright');
  for (const dir of [cache, linux]) {
    if (!existsSync(dir)) continue;
    const builds = readdirSync(dir).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse();
    for (const b of builds) {
      for (const rel of [
        'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
        'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
        'chrome-linux/chrome',
        'chrome-linux64/chrome',
      ]) {
        const p = join(dir, b, rel);
        if (existsSync(p)) return p;
      }
    }
  }
  throw new Error('Kein Chromium gefunden. CHROMIUM_PATH setzen.');
}

// prüft die seite auf überlauf und zu kleine bedienziele
export async function inspect(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const overflow = doc.scrollWidth > doc.clientWidth + 1 ? doc.scrollWidth - doc.clientWidth : 0;
    const small = [];
    for (const el of document.querySelectorAll('button, a[href], input, select, textarea, [role="button"], summary')) {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      // unsichtbare elemente (zum beispiel der sprunglink mit 1 px) zählen nicht
      if (r.width <= 1 || r.height <= 1 || style.visibility === 'hidden') continue;
      // links im fließtext zählen nicht (wcag 2.5.8, ausnahme inline)
      if (el.tagName === 'A' && style.display === 'inline') continue;
      // ein kästchen in einer beschriftung: tippbar ist die ganze zeile
      const label = el.tagName === 'INPUT' ? el.closest('label') : null;
      if (label) {
        const lr = label.getBoundingClientRect();
        if (lr.height >= 44 && lr.width >= 44) continue;
      }
      if (r.height < 44 || r.width < 44) small.push(`${el.tagName.toLowerCase()} ${Math.round(r.width)}x${Math.round(r.height)} „${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)}“`);
    }
    return { overflow, small };
  });
}

async function main() {
  const [base, out, planFile] = process.argv.slice(2);
  if (!base || !out || !planFile) throw new Error('Aufruf: node scripts/shot.mjs <basis-url> <ausgabe-ordner> <plan.json>');
  mkdirSync(out, { recursive: true });
  const plan = JSON.parse(readFileSync(planFile, 'utf8'));
  const browser = await chromium.launch({ executablePath: chromiumPath() });
  let problems = 0;
  for (const item of plan) {
    const ctx = await browser.newContext({
      viewport: { width: item.width ?? 390, height: item.height ?? 844 },
      deviceScaleFactor: 2,
      colorScheme: item.dark ? 'dark' : 'light',
      hasTouch: true,
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    // speicher vor dem ersten laden setzen
    await page.addInitScript((storage) => {
      if (sessionStorage.getItem('__shot')) return;
      sessionStorage.setItem('__shot', '1');
      localStorage.clear();
      for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
    }, item.storage ?? {});
    await page.goto(base + item.path, { waitUntil: 'networkidle' });
    for (const c of item.clicks ?? []) {
      // „goto:/pfad“ wechselt die seite im selben speicher, sonst ist es ein klick auf den ersten treffer
      // „wait:ms“ wartet, „setfile:selektor“ wählt ein kleines testbild in einem dateifeld
      if (c.startsWith('wait:')) {
        await page.waitForTimeout(Number(c.slice(5)));
        continue;
      }
      if (c.startsWith('setfile:')) {
        const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
        await page.locator(c.slice(8)).first().setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: png });
        await page.waitForTimeout(300);
        continue;
      }
      if (c.startsWith('goto:')) {
        await page.goto(base + c.slice(5), { waitUntil: 'networkidle' });
        continue;
      }
      await page.locator(c).first().click();
      await page.waitForTimeout(300);
    }
    await page.waitForTimeout(item.wait ?? 500);
    const { overflow, small } = await inspect(page);
    await page.screenshot({ path: join(out, `${item.name}.png`), fullPage: item.fullPage ?? false });
    const bad = errors.length > 0 || overflow > 0;
    if (bad) problems++;
    console.log(`${bad ? '✗' : '✓'} ${item.name}  ${page.url().replace(base, '')}${overflow ? `  Überlauf ${overflow}px` : ''}`);
    for (const e of errors) console.log(`    Konsole: ${e.slice(0, 200)}`);
    for (const s of small) console.log(`    klein: ${s}`);
    await ctx.close();
  }
  await browser.close();
  process.exitCode = problems > 0 ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
