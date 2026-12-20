// Rundgang durch alle Seiten jeder Rolle (Entwicklerwerkzeug, nicht Teil des Builds, Phase 8).
//
//   node scripts/sweep.mjs <basis-url> [--quick]
//
// Jede Seite in vier Durchgängen: 390 px hell de, 390 px dunkel id (längste Texte, Ziele 56 px), 768 px hell en,
// 1280 px dunkel de. --quick nur der erste Durchgang. Geprüft wird, was ohne Augen sicher messbar ist:
// waagerechter Überlauf, Bedienziele unter 48 px (Indonesisch 56 px Höhe), Bedienelemente ohne Namen, Bilder ohne alt,
// Felder ohne Beschriftung, doppelte ids, Sprachattribut, genau eine h1, Schrift unter 12 px, Konsolenfehler.
// Zeilen mit „→“ sind die erste Detailseite einer Liste (erste Zeile angetippt).
import { chromium } from 'playwright-core';
import { chromiumPath } from './shot.mjs';

const base = (process.argv[2] ?? '').replace(/\/$/, '');
if (!base) {
  console.error('Aufruf: node scripts/sweep.mjs <basis-url> [--quick]');
  process.exit(1);
}
const quick = process.argv.includes('--quick');

const ROUTES = {
  technician: ['/', '/machine', '/machine/BS1-2021-00088', '/guides', '/guide/bs-1-belt', '/repairs', '/settings', '/learn', '/learn/care', '/learn/care/quiz', '/training', '/help', '/help/chat', '/call', '/passport', '/passport/certificate'],
  partner: ['/overview', '/partner/requests→', '/partner/acceptances→', '/partner/seal', '/learn'],
  master: ['/overview', '/recorder', '/master/slots', '/master/acceptances→'],
  manufacturer: ['/overview', '/portal/machines', '/portal/model/bs-1', '/portal/machines/new', '/portal/partners', '/dashboard', '/portal/certificates'],
  none: ['/onboarding', '/check/seal-cv-teknik-maju'],
};
const PASSES = quick
  ? [{ width: 390, dark: false, lang: 'de' }]
  : [
      { width: 390, dark: false, lang: 'de' },
      { width: 390, dark: true, lang: 'id' },
      { width: 768, dark: false, lang: 'en' },
      { width: 1280, dark: true, lang: 'de' },
    ];

function audit(lang) {
  const out = [];
  const minH = lang === 'id' ? 56 : 48;
  const doc = document.documentElement;
  if (doc.scrollWidth > doc.clientWidth + 1) out.push(`Überlauf ${doc.scrollWidth - doc.clientWidth} px`);
  if (doc.lang !== lang) out.push(`html lang="${doc.lang}" statt ${lang}`);
  const h1 = document.querySelectorAll('h1').length;
  if (h1 !== 1) out.push(`${h1} h1`);
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && !el.closest('[aria-hidden="true"], [inert]');
  };
  const short = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').filter(Boolean).slice(0, 2).join('.') : ''} „${(el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28)}“`;
  const nameOf = (el) => {
    if (el.getAttribute('aria-label')?.trim()) return true;
    const by = el.getAttribute('aria-labelledby');
    if (by && by.split(' ').some((id) => document.getElementById(id)?.textContent?.trim())) return true;
    if (el.textContent?.trim()) return true;
    if (el.getAttribute('title')?.trim()) return true;
    if ([...el.querySelectorAll('img[alt]')].some((i) => i.alt.trim())) return true;
    if (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent?.trim()) return true;
    if (el.closest('label')?.textContent?.trim()) return true;
    return false;
  };
  for (const el of document.querySelectorAll('button, a[href], [role="button"], [role="radio"], [role="tab"], [role="switch"], summary, input:not([type="hidden"]), select, textarea')) {
    if (!visible(el)) continue;
    if (!nameOf(el) && !(el.tagName === 'INPUT' && el.placeholder)) out.push(`ohne Namen: ${short(el)}`);
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) && !['checkbox', 'radio', 'button', 'submit'].includes(el.type)) {
      const labelled = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.closest('label') || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`));
      if (!labelled) out.push(`Feld ohne Beschriftung: ${short(el)}`);
    }
    const s = getComputedStyle(el);
    if (el.tagName === 'A' && s.display === 'inline') continue;
    const r = el.getBoundingClientRect();
    const label = el.tagName === 'INPUT' ? el.closest('label') : null;
    const box = label ? label.getBoundingClientRect() : r;
    if (box.height < Math.min(minH, 48) || box.width < 44) out.push(`Ziel ${Math.round(box.width)}×${Math.round(box.height)}: ${short(el)}`);
    else if (box.height < minH) out.push(`Ziel unter ${minH} px Höhe (${Math.round(box.height)}): ${short(el)}`);
  }
  for (const img of document.querySelectorAll('img')) if (visible(img) && !img.hasAttribute('alt')) out.push(`Bild ohne alt: ${img.src.split('/').pop()}`);
  const ids = new Map();
  for (const el of document.querySelectorAll('[id]')) ids.set(el.id, (ids.get(el.id) ?? 0) + 1);
  for (const [id, n] of ids) if (n > 1) out.push(`id doppelt: ${id}`);
  const tiny = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const t = walker.currentNode;
    const el = t.parentElement;
    if (!t.textContent.trim() || !el || !visible(el)) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 12) tiny.add(`Schrift ${size} px: ${short(el)}`);
  }
  out.push(...tiny);
  return out;
}

const browser = await chromium.launch({ executablePath: chromiumPath() });
const findings = new Map();
const note = (msg, where) => {
  if (!findings.has(msg)) findings.set(msg, new Set());
  findings.get(msg).add(where);
};
let pages = 0;
for (const pass of PASSES) {
  const tag = `${pass.width}/${pass.dark ? 'dunkel' : 'hell'}/${pass.lang}`;
  for (const [role, routes] of Object.entries(ROUTES)) {
    for (const entry of routes) {
      const follow = entry.endsWith('→');
      const path = entry.replace('→', '');
      const ctx = await browser.newContext({ viewport: { width: pass.width, height: pass.width < 800 ? 844 : 900 }, colorScheme: pass.dark ? 'dark' : 'light', hasTouch: pass.width < 800, serviceWorkers: 'block' });
      await ctx.addInitScript(
        ([lang, role]) => {
          if (sessionStorage.getItem('__sweep')) return;
          sessionStorage.setItem('__sweep', '1');
          localStorage.clear();
          localStorage.setItem('bm.lang', lang);
          if (role !== 'none') localStorage.setItem('bm.profile', JSON.stringify({ level: 2, role }));
        },
        [pass.lang, role],
      );
      const page = await ctx.newPage();
      const errors = [];
      page.on('console', (m) => m.type() === 'error' && !/favicon|WebGL|GPU stall/i.test(m.text()) && errors.push(m.text().slice(0, 140)));
      page.on('pageerror', (e) => errors.push(String(e).slice(0, 140)));
      const sep = path.includes('?') ? '&' : '?';
      await page.goto(`${base}${path}${role === 'none' ? '' : `${sep}role=${role}`}`, { waitUntil: 'networkidle', timeout: 60_000 }).catch((e) => errors.push(`Laden: ${e.message.slice(0, 80)}`));
      await page.waitForTimeout(500);
      const visit = async (label) => {
        pages++;
        for (const f of await page.evaluate(audit, pass.lang)) note(f, `${role} ${label} (${tag})`);
      };
      await visit(path);
      if (follow) {
        const first = page.locator('main .list .row-link').first();
        if (await first.count()) {
          await first.click();
          await page.waitForTimeout(700);
          await visit(`${path} → ${new URL(page.url()).pathname}`);
        } else note('Liste leer, keine Detailseite geprüft', `${role} ${path} (${tag})`);
      }
      for (const e of errors) note(`Konsole: ${e}`, `${role} ${path} (${tag})`);
      await ctx.close();
    }
  }
}
await browser.close();
console.log(`${pages} Seitenaufrufe, ${findings.size} verschiedene Befunde\n`);
for (const [msg, where] of [...findings].sort((a, b) => b[1].size - a[1].size)) {
  const list = [...where];
  console.log(`- ${msg}  [${list.length}×] ${list.slice(0, 4).join('; ')}${list.length > 4 ? ' …' : ''}`);
}
