import { createHash, timingSafeEqual } from 'node:crypto';
import { tileOrigin } from '../src/lib/mapTiles.ts';

// sicherheitsregeln des produktionsservers, rein und testbar

export const AUTH_USER = 'demo';
export const AUTH_REALM = 'BengkelMeister Demo';

// nur zeichen, die in einem hostnamen mit port vorkommen. alles andere landet nicht in der csp
export const safeHost = (host: string | undefined): string | null => (host && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(host) ? host.toLowerCase() : null);

// die app braucht: eigene skripte und worker (service worker, three.js), websocket zur eigenen adresse,
// blob- und daten-urls für fotos, qr-codes und 3d-modelle, kartenkacheln (src/lib/mapTiles.ts). react setzt styles als attribute, das ist erlaubt
export function contentSecurityPolicy(host: string | null, https: boolean): string {
  const ws = host ? ` ${https ? 'wss' : 'ws'}://${host}` : '';
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${tileOrigin()}`,
    "media-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${ws} data: blob:`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(https ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

// kamera, mikrofon, xr und lagesensoren nur für die eigene seite, alles andere aus
export const PERMISSIONS_POLICY = [
  'camera=(self)',
  'microphone=(self)',
  'xr-spatial-tracking=(self)',
  'accelerometer=(self)',
  'gyroscope=(self)',
  'magnetometer=(self)',
  'fullscreen=(self)',
  'geolocation=()',
  'payment=()',
  'usb=()',
  'serial=()',
  'bluetooth=()',
].join(', ');

export function securityHeaders(host: string | null, https: boolean): Record<string, string> {
  return {
    ...(https ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' } : {}),
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'DENY',
    'permissions-policy': PERMISSIONS_POLICY,
    'content-security-policy': contentSecurityPolicy(host, https),
    'cross-origin-opener-policy': 'same-origin',
    'x-robots-tag': 'noindex, nofollow',
  };
}

// ohne passwort bleibt alles offen. mit passwort gilt: die prüfseite und der healthcheck bleiben öffentlich,
// ebenso dateien ohne inhalt der demo (skripte mit hash, icons, manifest, service worker), damit die prüfseite lädt
// und das manifest auch ohne anmeldedaten geholt werden kann. gesperrt sind die seiten der app, /api und der relay
const PUBLIC = [
  /^\/healthz$/,
  /^\/check(\/|$)/,
  // die prüfseite fragt zertifikate anderer geräte beim server ab (nur lesen, POST braucht den zugang zur app)
  /^\/api\/certs\/cert-[a-z0-9]{4,32}-L[1-3]$/,
  /^\/assets\//,
  /^\/workbox-[0-9a-f]+\.js$/,
  /^\/(sw|registerSW)\.js$/,
  /^\/manifest\.webmanifest$/,
  /^\/(icon-(maskable-)?\d+\.png|apple-touch-icon\.png|favicon-\d+\.png|icon\.svg|favicon\.ico|robots\.txt)$/,
];

export const isPublicPath = (path: string): boolean => PUBLIC.some((re) => re.test(path));

const digest = (s: string) => createHash('sha256').update(s).digest();

// basic auth mit benutzer "demo", vergleich in konstanter zeit
export function checkBasicAuth(header: string | undefined, password: string, user: string = AUTH_USER): boolean {
  const m = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(header ?? '');
  if (!m) return false;
  const decoded = Buffer.from(m[1], 'base64').toString('utf8');
  const i = decoded.indexOf(':');
  if (i < 0) return false;
  const userOk = timingSafeEqual(digest(decoded.slice(0, i)), digest(user));
  const passOk = timingSafeEqual(digest(decoded.slice(i + 1)), digest(password));
  return userOk && passOk;
}

// ---- zugangsschlüssel (DEMO_KEY) ----
// ein link mit ?key=<schlüssel> setzt einmal ein cookie, danach gilt das gerät als angemeldet.
// im cookie steht nur ein hash des schlüssels, nie der schlüssel selbst

export const KEY_COOKIE = 'bm_access';
const KEY_DAYS = 30;

export const keyToken = (key: string): string => createHash('sha256').update(`bm-access:${key}`).digest('base64url');

export function cookieValue(header: string | undefined, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

const sameText = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

export const checkKeyCookie = (cookieHeader: string | undefined, key: string): boolean => {
  const v = cookieValue(cookieHeader, KEY_COOKIE);
  return v !== null && sameText(v, keyToken(key));
};

export const checkKeyParam = (value: string | null, key: string): boolean => value !== null && sameText(value, key);

// ---- jury-zugang /studie (entscheidung hussein, 16.12.): für die präsentation ohne passwort und schlüssel.
// /studie setzt ein cookie und leitet auf /uji. gilt nur bis STUDIE_UNTIL, danach ist alles wieder wie vorher.
// /lernen und die csv-tabellen bleiben geschützt (eigene prüfung vor dieser) ----

export const STUDIE_PATH = '/studie';
export const STUDIE_COOKIE = 'bm_studie';
export const STUDIE_UNTIL = Date.parse('2026-12-18T23:59:59+01:00');

export const studieOpen = (now: number = Date.now()): boolean => now <= STUDIE_UNTIL;

export function studieCookie(secure: boolean, now: number = Date.now()): string {
  const maxAge = Math.max(0, Math.floor((STUDIE_UNTIL - now) / 1000));
  return [`${STUDIE_COOKIE}=1`, 'Path=/', `Max-Age=${maxAge}`, 'HttpOnly', 'SameSite=Lax', ...(secure ? ['Secure'] : [])].join('; ');
}

export const checkStudieCookie = (cookieHeader: string | undefined, now: number = Date.now()): boolean =>
  studieOpen(now) && cookieValue(cookieHeader, STUDIE_COOKIE) === '1';

// live-demo (/live/regie, /live/buehne, …) für die präsentation ohne passwort (entscheidung bako, 16.12.):
// der aufruf setzt dasselbe cookie wie /studie, damit auch relay und modelle laden. gilt nur bis STUDIE_UNTIL.
export const isLivePath = (path: string): boolean => /^\/live(\/|$)/.test(path);

// weiterleitung von /studie auf /uji, zusätze wie ?update=1 bleiben
export function studieTarget(url: string): string {
  const u = new URL(url, 'http://x');
  return `/uji${u.search}`;
}

// secure nur über https und auf localhost, sonst würde der browser das cookie im lokalen netz (http) verwerfen
export function accessCookie(key: string, secure: boolean): string {
  return [`${KEY_COOKIE}=${keyToken(key)}`, 'Path=/', `Max-Age=${KEY_DAYS * 86400}`, 'HttpOnly', 'SameSite=Lax', ...(secure ? ['Secure'] : [])].join('; ');
}

// adresse ohne den schlüssel, für die weiterleitung danach
export function withoutKey(url: string): string {
  const u = new URL(url, 'http://x');
  u.searchParams.delete('key');
  return `${u.pathname}${u.search}${u.hash}`;
}

// websocket nur von der eigenen seite, damit fremde seiten den relay nicht im namen eines besuchers öffnen
export function sameOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true;
  try {
    return new URL(origin).host.toLowerCase() === (host ?? '').toLowerCase();
  } catch {
    return false;
  }
}
