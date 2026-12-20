import { createHash, timingSafeEqual } from 'node:crypto';
import { checkBasicAuth, contentSecurityPolicy, cookieValue } from './security.ts';

// lernapp zur prüfungsvorbereitung (docs/bengkel-lernen) unter /lernen. nie öffentlich:
// ohne DEMO_PASSWORD gibt es sie nicht, der zugangsschlüssel aus den qr-codes (DEMO_KEY) öffnet sie nicht.
// nach der anmeldung gilt ein cookie nur für /lernen: safari lädt ton über einen eigenen medienprozess ohne anmeldung

export const LERNEN_COOKIE = 'bm_lernen';
const DAYS = 30;

export const isLernenPath = (path: string): boolean => /^\/lernen(\/|$)/.test(path);
// pfad innerhalb des ordners der lernapp
export const lernenFile = (path: string): string => path.slice('/lernen'.length) || '/';

const token = (password: string): string => createHash('sha256').update(`bm-lernen:${password}`).digest('base64url');
const digest = (s: string) => createHash('sha256').update(s).digest();

export const hasLernenCookie = (cookieHeader: string | undefined, password: string): boolean => {
  const v = cookieValue(cookieHeader, LERNEN_COOKIE);
  return v !== null && timingSafeEqual(digest(v), digest(token(password)));
};

export const lernenAllowed = (authorization: string | undefined, cookieHeader: string | undefined, password: string): boolean =>
  checkBasicAuth(authorization, password) || hasLernenCookie(cookieHeader, password);

export const lernenCookie = (password: string, secure: boolean): string =>
  [`${LERNEN_COOKIE}=${token(password)}`, 'Path=/lernen', `Max-Age=${DAYS * 86400}`, 'HttpOnly', 'SameSite=Lax', ...(secure ? ['Secure'] : [])].join('; ');

// seiten und skripte immer prüfen (etag), ton, schriften und bilder einen tag behalten, nie in geteilten speichern
export const lernenCache = (path: string): string => (/\.(mp3|woff2|png)$/i.test(path) ? 'private, max-age=86400' : 'private, no-cache');

// die lernapp hat kleine skripte direkt in der seite. erlaubt werden genau diese, über ihren fingerabdruck
export function lernenPolicy(html: string, host: string | null, https: boolean): string {
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
  return contentSecurityPolicy(host, https).replace("script-src 'self'", ["script-src 'self'", ...hashes].join(' '));
}
