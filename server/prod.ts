import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { RELAY_PATH, attachRelay, iceConfig, lanAddresses } from './relayServer.ts';
import {
  AUTH_REALM,
  STUDIE_PATH,
  accessCookie,
  checkBasicAuth,
  checkKeyCookie,
  checkKeyParam,
  checkStudieCookie,
  isLivePath,
  isPublicPath,
  safeHost,
  sameOrigin,
  securityHeaders,
  studieCookie,
  studieOpen,
  studieTarget,
  withoutKey,
} from './security.ts';
import { cacheControl, cleanPath, compressible, isAppRoute, typeOf } from './web.ts';
import { MAX_BODY, acceptResults, appendResults, dataDir, resultsCsv } from './results.ts';
import { juryResultsCsv, saveJury } from './jury.ts';
import { readCert, saveCert } from './certs.ts';
import { hasLernenCookie, isLernenPath, lernenAllowed, lernenCache, lernenCookie, lernenFile, lernenPolicy } from './lernen.ts';

// produktionsserver: liefert dist/ aus und trägt den relay der live-demo unter /relay.
// https kommt vom proxy davor (railway), deshalb hier nur http und kein basic-ssl

const ROOT = resolve(process.env.DIST_DIR ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'dist'));
// lernapp zur prüfungsvorbereitung, liegt bewusst außerhalb von dist (scripts/copy-lernen.mjs)
const LERNEN_ROOT = join(dirname(fileURLToPath(import.meta.url)), 'lernen');
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? '0.0.0.0';
// optionaler zugangsschutz, benutzer "demo"
const PASSWORD = process.env.DEMO_PASSWORD?.trim() || null;
// zugangsschlüssel für links und qr-codes, gilt wie das passwort
const KEY = process.env.DEMO_KEY?.trim() || null;
// testergebnisse: ablage (railway-volume) und eigenes passwort für den abruf, benutzer "results"
const DATA_DIR = dataDir();
const RESULTS_PASSWORD = process.env.RESULTS_PASSWORD?.trim() || null;

// hinter dem proxy sagt x-forwarded-proto, ob der besucher https nutzt
const isHttps = (req: IncomingMessage) => String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim() === 'https';
const authorized = (req: IncomingMessage) =>
  // präsentation (entscheidung hussein, 16.12.): bis STUDIE_UNTIL ist die app ganz ohne anmeldung offen,
  // damit kein gerät (auch mit altem service worker) nach dem passwort fragt. /lernen und die csv-tabellen
  // prüfen vorher selbst und bleiben geschützt. danach gilt wieder passwort, schlüssel oder cookie
  studieOpen() ||
  (!PASSWORD && !KEY) ||
  (PASSWORD !== null && checkBasicAuth(req.headers.authorization, PASSWORD)) ||
  (KEY !== null && checkKeyCookie(req.headers.cookie, KEY)) ||
  // jury-zugang über /studie, nur bis zum ablaufdatum
  checkStudieCookie(req.headers.cookie);
// nur mit passwort fragt der browser nach, mit schlüssel allein hilft nur der link
const challenge: Record<string, string> = PASSWORD ? { 'www-authenticate': `Basic realm="${AUTH_REALM}", charset="UTF-8"` } : {};
const isLocal = (req: IncomingMessage) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(String(req.headers.host ?? ''));

interface Entry {
  body: Buffer;
  type: string;
  etag: string;
  br?: Buffer;
  gzip?: Buffer;
}

// dist/ ändert sich im betrieb nicht, gelesene und komprimierte dateien bleiben im speicher
const files = new Map<string, Entry | null>();

function load(path: string, root: string = ROOT): Entry | null {
  const full = join(root, path);
  if (files.has(full)) return files.get(full)!;
  let entry: Entry | null = null;
  // cleanPath verhindert ../, das hier ist die zweite sicherung
  if (full.startsWith(root)) {
    try {
      if (statSync(full).isFile()) {
        const body = readFileSync(full);
        entry = { body, type: typeOf(path), etag: `"${createHash('sha1').update(body).digest('base64url').slice(0, 20)}"` };
      }
    } catch {
      entry = null;
    }
  }
  files.set(full, entry);
  return entry;
}

function encode(entry: Entry, path: string, accept: string): { body: Buffer; encoding?: string } {
  if (!compressible(path) || entry.body.length < 1024) return { body: entry.body };
  if (/\bbr\b/.test(accept)) {
    entry.br ??= brotliCompressSync(entry.body, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } });
    return { body: entry.br, encoding: 'br' };
  }
  if (/\bgzip\b/.test(accept)) {
    entry.gzip ??= gzipSync(entry.body, { level: 9 });
    return { body: entry.gzip, encoding: 'gzip' };
  }
  return { body: entry.body };
}

function sendFile(req: IncomingMessage, res: ServerResponse, path: string, entry: Entry, cache: string = cacheControl(path)): void {
  res.setHeader('content-type', entry.type);
  res.setHeader('cache-control', cache);
  res.setHeader('etag', entry.etag);
  if (compressible(path)) res.setHeader('vary', 'accept-encoding');
  if (req.headers['if-none-match'] === entry.etag) {
    res.writeHead(304).end();
    return;
  }
  // teilbereiche für videos (safari verlangt sie), nur ohne kompression
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
  res.setHeader('accept-ranges', 'bytes');
  if (range && !compressible(path)) {
    const size = entry.body.length;
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) {
      res.setHeader('content-range', `bytes */${size}`);
      return void res.writeHead(416).end();
    }
    const part = entry.body.subarray(start, end + 1);
    res.setHeader('content-range', `bytes ${start}-${end}/${size}`);
    res.setHeader('content-length', part.length);
    res.writeHead(206);
    return void res.end(req.method === 'HEAD' ? undefined : part);
  }
  const { body, encoding } = encode(entry, path, String(req.headers['accept-encoding'] ?? ''));
  if (encoding) res.setHeader('content-encoding', encoding);
  res.setHeader('content-length', body.length);
  res.writeHead(200);
  res.end(req.method === 'HEAD' ? undefined : body);
}

const text = (res: ServerResponse, status: number, body: string) => {
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.writeHead(status).end(body);
};

const json = (res: ServerResponse, body: unknown) => {
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.writeHead(200).end(JSON.stringify(body));
};

// liest den json-körper einer anfrage, höchstens MAX_BODY bytes
function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((ok, fail) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        fail(new Error('zu groß'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        ok(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (e) {
        fail(e);
      }
    });
    req.on('error', fail);
  });
}

async function postResults(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!sameOrigin(req.headers.origin, req.headers.host)) return text(res, 403, 'Forbidden');
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return text(res, 415, 'Unsupported Media Type');
  let body: unknown;
  try {
    body = await readJson(req);
  } catch {
    return text(res, 400, 'Bad Request');
  }
  const rows = acceptResults(body);
  try {
    await appendResults(DATA_DIR, rows);
  } catch {
    return text(res, 500, 'Speichern fehlgeschlagen');
  }
  json(res, { accepted: rows.length });
}

// lauf des vr-testmodus der jury (/uji), die kennung J01, J02 … vergibt der server
async function postJury(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!sameOrigin(req.headers.origin, req.headers.host)) return text(res, 403, 'Forbidden');
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return text(res, 415, 'Unsupported Media Type');
  let body: unknown;
  try {
    body = await readJson(req);
  } catch {
    return text(res, 400, 'Bad Request');
  }
  try {
    const code = await saveJury(DATA_DIR, body);
    if (!code) return text(res, 400, 'Bad Request');
    json(res, { code });
  } catch {
    text(res, 500, 'Speichern fehlgeschlagen');
  }
}

// zertifikat für die prüfseite anlegen oder ersetzen (aus der app, gleiche herkunft)
async function postCert(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!sameOrigin(req.headers.origin, req.headers.host)) return text(res, 403, 'Forbidden');
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return text(res, 415, 'Unsupported Media Type');
  let body: unknown;
  try {
    body = await readJson(req);
  } catch {
    return text(res, 400, 'Bad Request');
  }
  try {
    const saved = await saveCert(DATA_DIR, body);
    if (!saved) return text(res, 400, 'Bad Request');
    json(res, { saved: saved.checkId });
  } catch {
    text(res, 500, 'Speichern fehlgeschlagen');
  }
}

async function getResultsCsv(req: IncomingMessage, res: ServerResponse, name = 'test-results', csv: (dir: string) => Promise<string> = resultsCsv): Promise<void> {
  if (!RESULTS_PASSWORD) return text(res, 404, 'RESULTS_PASSWORD ist nicht gesetzt.');
  if (!checkBasicAuth(req.headers.authorization, RESULTS_PASSWORD, 'results')) {
    res.setHeader('www-authenticate', 'Basic realm="BengkelMeister Testergebnisse", charset="UTF-8"');
    return text(res, 401, 'Anmeldung nötig (Benutzer: results)');
  }
  res.setHeader('content-type', 'text/csv; charset=utf-8');
  res.setHeader('content-disposition', `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.setHeader('cache-control', 'no-store');
  res.writeHead(200).end(await csv(DATA_DIR));
}

// /lernen: nur mit DEMO_PASSWORD, siehe server/lernen.ts
function handleLernen(req: IncomingMessage, res: ServerResponse, path: string): void {
  if (!PASSWORD || !load('/index.html', LERNEN_ROOT)) return text(res, 404, 'Not Found');
  if (!lernenAllowed(req.headers.authorization, req.headers.cookie, PASSWORD)) {
    for (const [k, v] of Object.entries(challenge)) res.setHeader(k, v);
    return text(res, 401, 'Anmeldung nötig (Benutzer: demo)');
  }
  if (!hasLernenCookie(req.headers.cookie, PASSWORD)) res.setHeader('set-cookie', lernenCookie(PASSWORD, isHttps(req)));
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('allow', 'GET, HEAD');
    return text(res, 405, 'Method Not Allowed');
  }
  const inside = lernenFile(path);
  const slash = new URL(req.url ?? '/', 'http://x').pathname.endsWith('/');
  // ordner brauchen den schrägstrich am ende, sonst zeigen die relativen adressen ins leere
  if (!slash && (inside === '/' || (!load(inside, LERNEN_ROOT) && load(join(inside, 'index.html'), LERNEN_ROOT)))) {
    res.setHeader('location', `${encodeURI(path)}/`);
    res.setHeader('cache-control', 'no-store');
    return void res.writeHead(302).end();
  }
  const file = slash ? join(inside, 'index.html') : inside;
  const entry = load(file, LERNEN_ROOT);
  if (!entry) return text(res, 404, 'Not Found');
  if (file.endsWith('.html')) res.setHeader('content-security-policy', lernenPolicy(entry.body.toString('utf8'), safeHost(req.headers.host), isHttps(req)));
  sendFile(req, res, file, entry, lernenCache(file));
}

function handle(req: IncomingMessage, res: ServerResponse): void {
  for (const [k, v] of Object.entries(securityHeaders(safeHost(req.headers.host), isHttps(req)))) res.setHeader(k, v);
  const path = cleanPath(req.url);
  if (path === '/healthz') return text(res, 200, 'ok');
  if (path && isLernenPath(path)) return handleLernen(req, res, path);
  // jury: /studie öffnet den vr-test ohne passwort (bis 18.12.), cookie setzen und auf /uji
  if (path === STUDIE_PATH && req.method === 'GET' && studieOpen() && req.url) {
    res.setHeader('set-cookie', studieCookie(isHttps(req) || isLocal(req)));
    res.setHeader('location', studieTarget(req.url));
    res.setHeader('cache-control', 'no-store');
    return void res.writeHead(302).end();
  }
  // ?key=… setzt das cookie und leitet auf dieselbe adresse ohne schlüssel weiter
  if (KEY && req.method === 'GET' && req.url) {
    const given = new URL(req.url, 'http://x').searchParams.get('key');
    if (given !== null) {
      if (checkKeyParam(given, KEY)) {
        res.setHeader('set-cookie', accessCookie(KEY, isHttps(req) || isLocal(req)));
        res.setHeader('location', withoutKey(req.url));
        res.setHeader('cache-control', 'no-store');
        return void res.writeHead(302).end();
      }
    }
  }
  // eigener schutz mit RESULTS_PASSWORD, unabhängig vom zugang zur app
  if (path === '/api/test-results.csv' && req.method === 'GET') return void getResultsCsv(req, res);
  if (path === '/api/jury-results.csv' && req.method === 'GET') return void getResultsCsv(req, res, 'jury-results', juryResultsCsv);
  // live-demo ohne passwort (bis 18.12.): cookie setzen und die seite direkt ausliefern
  const liveOpen = !!path && isLivePath(path) && req.method === 'GET' && studieOpen();
  if (liveOpen && !authorized(req)) res.setHeader('set-cookie', studieCookie(isHttps(req) || isLocal(req)));
  if (path && !liveOpen && !isPublicPath(path) && !authorized(req)) {
    for (const [k, v] of Object.entries(challenge)) res.setHeader(k, v);
    return text(res, 401, PASSWORD ? 'Anmeldung nötig (Benutzer: demo)' : 'Zugang nur über den Link mit Schlüssel.');
  }
  if (path === '/api/test-results' && req.method === 'POST') return void postResults(req, res);
  if (path === '/api/jury-results' && req.method === 'POST') return void postJury(req, res);
  if (path === '/api/certs' && req.method === 'POST') return void postCert(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('allow', 'GET, HEAD');
    return text(res, 405, 'Method Not Allowed');
  }
  if (!path) return text(res, 400, 'Bad Request');

  if (path === '/api/config') return json(res, iceConfig());
  if (path.startsWith('/api/certs/')) {
    res.setHeader('cache-control', 'no-store');
    return void readCert(DATA_DIR, path.slice('/api/certs/'.length)).then(
      (c) => (c ? json(res, c) : text(res, 404, 'Not Found')),
      () => text(res, 500, 'Fehler'),
    );
  }
  // die adressen im lokalen netz nur für direkte aufrufe, hinter dem proxy wären es die des containers
  if (path === '/api/network') {
    const direct = !req.headers['x-forwarded-for'];
    return json(res, { addresses: direct ? lanAddresses() : [], port: direct ? PORT : null });
  }
  if (path === RELAY_PATH) return text(res, 426, 'Upgrade Required');

  const entry = path === '/' ? null : load(path);
  if (entry) return sendFile(req, res, path, entry);
  if (path === '/' || isAppRoute(path)) {
    const index = load('/index.html');
    if (index) return sendFile(req, res, '/index.html', index);
    return text(res, 503, 'dist/index.html fehlt. Zuerst "npm run build" ausführen.');
  }
  text(res, 404, 'Not Found');
}

const server = createServer(handle);
const relay = attachRelay(server, {
  maxClients: 100,
  pingMs: 25_000,
  // browser schicken die gespeicherten anmeldedaten auch beim websocket-handshake mit
  verify: (req) => {
    if (!sameOrigin(req.headers.origin, req.headers.host)) return { ok: false, status: 403 };
    if (!authorized(req)) return { ok: false, status: 401, headers: challenge };
    return { ok: true };
  },
});

server.listen(PORT, HOST, () => {
  console.log(`BengkelMeister läuft auf http://localhost:${PORT} (dist: ${ROOT})`);
  console.log(PASSWORD ? 'Zugangsschutz an: Benutzer "demo", Passwort aus DEMO_PASSWORD.' : 'Kein Passwort (DEMO_PASSWORD nicht gesetzt).');
  console.log(KEY ? 'Zugangsschlüssel an: Links mit ?key=… setzen ein Cookie für 30 Tage.' : 'Kein Zugangsschlüssel (DEMO_KEY nicht gesetzt).');
  if (!PASSWORD && !KEY) console.log('Achtung: Die Seite ist ohne Zugangsschutz erreichbar.');
  console.log(`Testergebnisse: ${DATA_DIR}. Abruf als CSV ${RESULTS_PASSWORD ? 'mit RESULTS_PASSWORD (Benutzer "results")' : 'aus (RESULTS_PASSWORD nicht gesetzt)'}.`);
});

// railway beendet mit SIGTERM, offene verbindungen sauber schließen
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    relay.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
