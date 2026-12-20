// Automatischer Probelauf der Demo-Fälle (docs/demo-cases.md), jeder Fall vom frischen Ausgangsstand, in de, en und id.
//
//   node scripts/probelauf.mjs <basis-url> [ausgabe-ordner] [--lang de] [--case F2]
//
// Prüft je Schritt: erwartete Texte (aus den Sprachdateien, nie fest im Skript), Adresse, Konsolenfehler,
// waagerechten Überlauf und Bedienziele unter 44 px. Speichert ein Bildschirmfoto je Schritt.
// Ein roter Lauf endet mit Exit-Code 1 und blockiert den Pitch-Stand (docs/auftrag-working.md).
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { chromiumPath, inspect } from './shot.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LANGS = ['de', 'en', 'id'];

// sprachdateien direkt laden (node 24 entfernt die typen selbst)
const DICTS = {};
for (const lang of LANGS) {
  const main = Object.values(await import(join(ROOT, 'src', 'i18n', `${lang}.ts`)))[0];
  const demo = Object.values(await import(join(ROOT, 'src', 'i18n', `demo-${lang}.ts`)))[0];
  DICTS[lang] = { ...main, demo };
}
export function t(lang, key, vars = {}) {
  const value = key.split('.').reduce((o, k) => o?.[k], DICTS[lang]);
  if (typeof value !== 'string') throw new Error(`Schlüssel fehlt: ${lang} ${key}`);
  return value.replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? ''));
}
// titel der anleitungen aus den inhalten der maschinen
const CONTENT = Object.fromEntries(
  ['bs-1', 'ra-6', 'sg-4', 'lc-3015'].map((m) => [m, JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'content', `${m}.json`), 'utf8'))]),
);
export const guideTitle = (machine, id, lang) => CONTENT[machine].instructions.find((i) => i.id === id).title[lang];
export const SERIALS = Object.fromEntries(Object.entries(CONTENT).map(([m, c]) => [m, c.serial]));

// kleines testbild für kamera-felder
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

class Run {
  constructor(browser, base, lang, out, caseId) {
    Object.assign(this, { browser, base, lang, out, caseId, n: 0, failures: [], notes: [] });
  }
  t(key, vars) {
    return t(this.lang, key, vars);
  }
  // frisches gerät in einer rolle: leerer speicher, sprache gesetzt, handy 390 px
  async fresh(role, { level = 2, k3, width = 390, height = 844, storage = {} } = {}) {
    if (this.ctx) await this.ctx.close();
    this.ctx = await this.browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width < 800, colorScheme: 'light' });
    this.page = await this.ctx.newPage();
    this.errors = [];
    this.page.on('console', (m) => m.type() === 'error' && !/favicon|ERR_INTERNET_DISCONNECTED/.test(m.text()) && this.errors.push(m.text()));
    this.page.on('pageerror', (e) => this.errors.push(String(e)));
    const profile = { level, role, ...(k3 ? { k3LicenceNumber: k3 } : {}) };
    await this.page.addInitScript(
      ([lang, prof, extra]) => {
        if (sessionStorage.getItem('__probe')) return;
        sessionStorage.setItem('__probe', '1');
        localStorage.clear();
        localStorage.setItem('bm.lang', lang);
        localStorage.setItem('bm.profile', prof);
        for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v);
      },
      [this.lang, JSON.stringify(profile), storage],
    );
  }
  async go(path) {
    await this.page.goto(this.base + path, { waitUntil: 'networkidle' });
    await this.page.waitForTimeout(400);
  }
  fail(msg) {
    this.failures.push(msg);
  }
  // fall lässt sich in dieser umgebung nicht prüfen: zählt nicht als rot, steht aber im bericht
  skip(why) {
    this.skipped = why;
  }
  // knopf oder zeile mit genau diesem text (aus der sprachdatei)
  async tap(text, { exact = false } = {}) {
    const loc = this.page.getByRole('button', { name: text, exact }).or(this.page.getByRole('link', { name: text, exact })).first();
    try {
      await loc.click({ timeout: 4000 });
      await this.page.waitForTimeout(400);
    } catch {
      // aufklappbare bereiche (summary) haben keine knopf-rolle
      try {
        await this.page.locator('summary', { hasText: text }).first().click({ timeout: 2000 });
        await this.page.waitForTimeout(400);
      } catch {
        this.fail(`Knopf „${text}“ nicht gefunden auf ${this.path()}`);
      }
    }
  }
  async see(text, what = text) {
    try {
      await this.page.getByText(text, { exact: false }).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 10000 });
    } catch {
      this.fail(`Text „${what}“ fehlt auf ${this.path()}`);
    }
  }
  async notSee(text) {
    if (await this.page.getByText(text, { exact: false }).first().isVisible().catch(() => false)) this.fail(`Text „${text}“ sollte nicht sichtbar sein auf ${this.path()}`);
  }
  async photo(selector = 'input[type=file]') {
    try {
      await this.page.locator(selector).first().setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: PNG });
      await this.page.waitForTimeout(600);
    } catch {
      this.fail(`Kein Kamerafeld auf ${this.path()}`);
    }
  }
  path() {
    return this.page.url().replace(this.base, '');
  }
  async expectPath(re) {
    if (!re.test(this.path())) this.fail(`Adresse ${this.path()} passt nicht zu ${re}`);
  }
  // bildschirmfoto mit prüfung auf überlauf, kleine ziele und konsolenfehler
  async check(name) {
    this.n++;
    const { overflow, small } = await inspect(this.page);
    if (overflow > 0) this.fail(`Überlauf ${overflow}px auf ${this.path()} (${name})`);
    for (const s of small) this.notes.push(`klein (${name}): ${s}`);
    for (const e of this.errors.splice(0)) this.fail(`Konsole (${name}): ${e.slice(0, 160)}`);
    await this.page.screenshot({ path: join(this.out, `${this.caseId}-${this.lang}-${String(this.n).padStart(2, '0')}-${name}.png`) });
  }
  async close() {
    if (this.ctx) await this.ctx.close();
  }
}

// ---- die fälle ----

export const CASES = [
  {
    id: 'F1',
    title: 'Stillstand (Live-Demo)',
    async run(r) {
      // regie am laptop und bühne am beamer laufen ohne fehler
      await r.fresh('technician', { width: 1280, height: 800 });
      await r.go('/live/regie');
      await r.see(r.t('demo.regie.fault'));
      await r.check('regie');
      await r.go('/live/buehne');
      await r.page.waitForTimeout(1500);
      await r.check('buehne');
      // handy im ausprobier-modus: störung, partner, meister, anleitung mit lockout-foto, maschine läuft
      await r.fresh('technician');
      await r.go('/live/techniker?audience=1');
      await r.tap(r.t('demo.phone.start.plain'));
      await r.tap(r.t('demo.phone.audienceStart'));
      await r.see('E-204');
      await r.check('stoerung');
      await r.tap(r.t('demo.phone.askPartner'));
      await r.page.waitForTimeout(10500);
      await r.tap(r.t('demo.phone.toMaster'));
      await r.tap(r.t('demo.phone.audienceContinue'));
      await r.see(r.t('proof.takeLockoutPhoto'));
      await r.check('lockout');
      await r.photo();
      for (let i = 0; i < 8; i++) {
        const runs = r.page.getByRole('button', { name: r.t('demo.phone.machineRuns') });
        if (await runs.isVisible().catch(() => false)) {
          await runs.click();
          break;
        }
        await r.page.getByRole('button', { name: r.t('guide.next') }).first().click({ timeout: 3000 }).catch(() => undefined);
        await r.page.waitForTimeout(250);
      }
      await r.see(r.t('demo.phone.resolvedTitle'));
      await r.check('laeuft-wieder');
    },
  },
  {
    id: 'F2',
    title: 'Vier Maschinen, eine Methode',
    async run(r) {
      await r.fresh('technician');
      await r.go(`/machine/${SERIALS['bs-1']}`);
      await r.tap(guideTitle('bs-1', 'bs-1-belt', r.lang));
      await r.expectPath(/^\/guide\/bs-1-belt/);
      await r.see(r.t('common.stepOf', { current: 1, total: 9 }));
      await r.see(r.t('proof.takeLockoutPhoto'));
      await r.check('bs1-lockout');
      await r.photo();
      // mit nachweis: „weiter“ ist frei
      await r.tap(r.t('guide.next'), { exact: true });
      await r.see(r.t('common.stepOf', { current: 2, total: 9 }));
      await r.check('bs1-schritt2');
      // dieselbe methode an den drei anderen maschinen: schritt 1 ist immer das lockout-foto
      for (const [m, id] of [['ra-6', 'ra-6-gripper'], ['sg-4', 'sg-4-battery'], ['lc-3015', 'lc-3015-slat']]) {
        await r.go(`/machine/${SERIALS[m]}`);
        await r.tap(guideTitle(m, id, r.lang));
        await r.see(r.t('proof.takeLockoutPhoto'));
        await r.check(`${m}-lockout`);
      }
    },
  },
  {
    id: 'F3',
    title: 'Der Partner um die Ecke',
    async run(r) {
      await r.fresh('technician');
      await r.go(`/machine/${SERIALS['bs-1']}`);
      await r.tap(guideTitle('bs-1', 'bs-1-belt', r.lang));
      await r.photo();
      await r.tap(r.t('guide.next'), { exact: true });
      // hilfe in drei stufen, stufe 2 ist die werkstatt, die der hersteller für die bs-1 vorsieht
      await r.tap(r.t('guide.getHelp'));
      await r.check('hilfe-stufen');
      await r.tap('CV Teknik Maju');
      await r.expectPath(/^\/help\/chat/);
      await r.see(guideTitle('bs-1', 'bs-1-belt', r.lang));
      await r.check('chat-mit-kontext');
      // dieselbe anfrage kommt bei der werkstatt an (alle rollen im selben browser)
      await r.go('/overview?role=partner');
      await r.see(r.t('overview.newRequests'));
      await r.check('partner-uebersicht');
      await r.tap(r.t('overview.newRequests'));
      await r.expectPath(/^\/partner\/requests/);
      await r.see(`${r.t('overview.newRequests')} · `);
      await r.tap(guideTitle('bs-1', 'bs-1-belt', r.lang));
      await r.expectPath(/^\/partner\/request\//);
      await r.page.getByPlaceholder(r.t('chat.placeholder')).fill('OK');
      await r.tap(r.t('chat.send'), { exact: true });
      await r.see('OK');
      await r.check('partner-antwort');
    },
  },
  {
    id: 'F4',
    title: 'Der Meister in Deutschland',
    async run(r) {
      await r.fresh('technician');
      await r.go(`/machine/${SERIALS['bs-1']}`);
      await r.go('/call');
      // der früheste freie slot ist vorausgewählt, der knopf nennt tag und uhrzeit in wib
      const book = r.page.getByRole('button', { name: /WIB/ }).last();
      if (!(await book.isEnabled().catch(() => false))) r.fail('Kein Slot vorausgewählt');
      await r.see('WIB');
      await r.check('slot-wahl');
      await book.click();
      await r.page.waitForTimeout(500);
      await r.see(r.t('call.booked'));
      await r.check('gebucht');
      // aufzeichnung nur mit einwilligung: erst zustimmen, dann starten
      await r.page.getByRole('checkbox').first().check();
      await r.tap(r.t('call.start'), { exact: true });
      await r.page.waitForTimeout(3500);
      await r.tap(r.t('call.end'));
      await r.tap(r.t('call.propose'));
      await r.see(r.t('call.proposed'));
      await r.check('vorschlag');
      // der meister sieht den vorschlag und nimmt ihn auf
      await r.go('/overview?role=master');
      await r.see(r.t('overview.nextRecording'));
      await r.check('meister-uebersicht');
      await r.tap(r.t('overview.nextRecording'));
      await r.expectPath(/^\/recorder\?call=/);
      await r.check('rekorder');
    },
  },
  {
    id: 'F5',
    title: 'Vier Augen bei heiklen Arbeiten',
    async run(r) {
      // werkstatt ergänzt, was der meister angefordert hat, und sendet
      await r.fresh('partner');
      await r.go('/partner/acceptances');
      await r.go('/partner/acceptance/demo-tm-1');
      await r.check('korrektur-angefordert');
      await r.tap(r.t('accept.submit'));
      await r.see(r.t('accept.submitted'));
      await r.check('gesendet');
      // meister: zeile in „als nächstes“, annehmen
      await r.go('/overview?role=master');
      await r.see(r.t('overview.toCheck'));
      await r.check('meister-uebersicht');
      await r.go('/master/acceptance/demo-tm-2');
      await r.tap(r.t('accept.accept'), { exact: true });
      await r.see(r.t('accept.status.accepted'));
      await r.check('angenommen');
      // im servicebuch der maschine steht die autorisierte wartung
      // die angenommene kontrolle ist das motorschütz der bs-1
      await r.go(`/machine/${SERIALS['bs-1']}?role=technician`);
      await r.tap(r.t('log.title'));
      await r.see(r.t('log.authorised'));
      await r.check('servicebuch');
    },
  },
  {
    id: 'F6',
    title: 'Vertrauen, das man prüfen kann',
    async run(r) {
      await r.fresh('technician');
      await r.go('/passport');
      await r.tap(r.t('cert.showDocument'));
      await r.expectPath(/^\/passport\/certificate/);
      await r.check('zertifikat');
      // das zertifikat nennt die adresse der prüfseite als text unter dem qr-code
      const check = await r.page.getByText('/check/').first().textContent().catch(() => null);
      if (!check) r.fail('Zertifikat ohne Link zur Prüfseite');
      else {
        await r.go(check.replace(/^https?:\/\/[^/]+/, ''));
        await r.see(r.t('seal.status.valid'));
        await r.check('pruefseite');
      }
      // werkstatt mit abgelaufenem siegel: kontrolle gesperrt, auffrischung erneuert das siegel
      await r.go('/partner/acceptances?role=partner');
      await r.go('/partner/acceptance/demo-mm-1');
      await r.see(r.t('seal.status.expired'));
      await r.notSee(r.t('accept.submit'));
      await r.check('gesperrt');
      await r.tap(r.t('seal.renewTitle'));
      await r.expectPath(/^\/learn/);
      await r.go('/learn/refresher/practice');
      for (let i = 0; i < 15; i++) {
        const done = r.page.getByRole('button', { name: r.t('learn.practiceDone') });
        if (await done.isVisible().catch(() => false)) {
          await done.click();
          break;
        }
        await r.page.getByRole('button', { name: r.t('guide.next'), exact: true }).click({ timeout: 3000 }).catch(() => undefined);
        await r.page.waitForTimeout(250);
      }
      await r.go('/learn/refresher/quiz');
      // richtige antworten der auffrischung (data/modules.ts): 1, 0, 2
      const groups = r.page.locator('fieldset');
      for (const [i, pick] of [1, 0, 2].entries()) await groups.nth(i).getByRole('radio').nth(pick).check().catch(() => r.fail(`Quiz: Frage ${i + 1} nicht beantwortbar`));
      await r.tap(r.t('learn.submit'));
      await r.check('quiz-bestanden');
      await r.go('/partner/acceptance/demo-mm-1');
      await r.see(r.t('accept.submit'));
      await r.check('wieder-frei');
    },
  },
  {
    id: 'F7',
    title: 'Der Hersteller lernt',
    async run(r) {
      // portal am laptop
      await r.fresh('manufacturer', { width: 1280, height: 860 });
      await r.go('/overview');
      await r.see(r.t('overview.machinesField'));
      await r.check('uebersicht');
      await r.tap(r.t('nav.fieldKnowledge'));
      await r.expectPath(/^\/dashboard/);
      await r.see(r.t('field.checkTitle'));
      await r.check('feldwissen');
      await r.tap(r.t('field.adopt'));
      await r.see(r.t('field.undo'));
      await r.check('vorgemerkt');
      // maschine anlegen: drei seiten, die erste ist das modell
      await r.tap(r.t('nav.addMachine'));
      await r.expectPath(/^\/portal\/machines\/new/);
      await r.see(r.t('wizard.pages.1'));
      await r.see(r.t('wizard.pages.3'));
      await r.check('assistent');
      await r.go("/portal/qr/bs-1");
      await r.see(SERIALS['bs-1']);
      await r.check('qr-etikett');
    },
  },
  {
    id: 'F8',
    title: 'Ohne Netz',
    async run(r) {
      await r.fresh('technician');
      await r.go(`/machine/${SERIALS['bs-1']}`);
      await r.page.reload({ waitUntil: 'networkidle' });
      const sw = await r.page.evaluate(() => Boolean(navigator.serviceWorker?.controller));
      if (!sw) {
        r.skip('kein Service Worker (nur gegen den Produktions-Build: npm run preview:prod)');
        return;
      }
      // im wlan lädt die maschine ihre offline-dateien von selbst, dann ohne netz weiter
      await r.page.waitForTimeout(4000);
      await r.ctx.setOffline(true);
      await r.go(`/machine/${SERIALS['bs-1']}`);
      await r.tap(guideTitle('bs-1', 'bs-1-belt', r.lang));
      await r.see(r.t('proof.takeLockoutPhoto'));
      await r.photo();
      await r.check('offline-lockout');
      await r.ctx.setOffline(false);
    },
  },
  {
    id: 'F9',
    title: 'Training (VR, am Laptop mit der Maus)',
    async run(r) {
      await r.fresh('technician', { width: 1280, height: 800 });
      await r.go('/training');
      await r.see(r.t('training.examAny'));
      await r.check('trainingswahl');
      await r.go('/training/bs-1/bs-1-belt');
      await r.see(r.t('training.examNote'));
      await r.page.waitForTimeout(2500);
      await r.check('training-bs1');
    },
  },
];

async function main() {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args.splice(i, 2)[1] : undefined;
  };
  const onlyLang = opt('--lang');
  const onlyCase = opt('--case');
  const [base, outArg] = args;
  if (!base) throw new Error('Aufruf: node scripts/probelauf.mjs <basis-url> [ausgabe-ordner] [--lang de] [--case F2]');
  const out = resolve(outArg ?? join(ROOT, '.probelauf'));
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: chromiumPath() });
  const rows = [];
  for (const c of CASES.filter((x) => !onlyCase || x.id === onlyCase)) {
    for (const lang of LANGS.filter((l) => !onlyLang || l === onlyLang)) {
      const r = new Run(browser, base.replace(/\/$/, ''), lang, out, c.id);
      const started = Date.now();
      try {
        await c.run(r);
      } catch (e) {
        r.fail(`Abbruch: ${e.message.split('\n')[0]}`);
      }
      await r.close();
      rows.push({ id: c.id, title: c.title, lang, ok: r.failures.length === 0, skipped: r.skipped, failures: r.failures, notes: r.notes, seconds: Math.round((Date.now() - started) / 1000) });
    }
  }
  await browser.close();
  for (const x of rows) {
    console.log(`${x.skipped ? '○' : x.ok ? '✓' : '✗'} ${x.id} ${x.lang}  ${x.title}  (${x.seconds} s)${x.skipped ? `  übersprungen: ${x.skipped}` : ''}`);
    for (const f of x.failures) console.log(`    ✗ ${f}`);
    for (const n of [...new Set(x.notes)].slice(0, 5)) console.log(`    · ${n}`);
  }
  const red = rows.filter((x) => !x.ok).length;
  console.log(`\n${rows.length - red} von ${rows.length} grün. Bildschirmfotos: ${out}`);
  process.exitCode = red > 0 ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
