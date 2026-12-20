import { extname } from 'node:path';

// reine regeln des produktionsservers, ohne dateisystem und netz, damit sie testbar sind

export const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.mp4': 'video/mp4',
  // ansagen (public/voice): safari spielt audio nur mit dem richtigen typ ab, sonst fällt die app auf die gerätestimme zurück
  '.mp3': 'audio/mpeg',
  '.jpeg': 'image/jpeg',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

export const typeOf = (path: string): string => TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream';

// textdateien lohnen das komprimieren, bilder und schriften sind es schon
export const compressible = (path: string): boolean => /\.(html|m?js|css|json|webmanifest|svg|txt|map)$/i.test(path);

// vite legt alle dateien mit inhalts-hash unter assets/ ab, workbox hängt einen hash an
const HASHED = [/^\/assets\//, /^\/workbox-[0-9a-f]{8,}\.js$/];
// diese dateien müssen nach jedem deploy sofort neu geladen werden
const NEVER_CACHE = new Set(['/index.html', '/sw.js', '/registerSW.js', '/manifest.webmanifest']);

export function cacheControl(path: string): string {
  if (NEVER_CACHE.has(path)) return 'no-cache';
  if (HASHED.some((re) => re.test(path))) return 'public, max-age=31536000, immutable';
  // icons, robots.txt und ähnliches: kurz, damit änderungen bald ankommen
  return 'public, max-age=3600';
}

// pfad aus der anfrage, ohne query, ohne ../ und ohne steuerzeichen. null heißt ungültig
export function cleanPath(url: string | undefined): string | null {
  let path: string;
  try {
    path = decodeURIComponent(new URL(url ?? '/', 'http://x').pathname);
  } catch {
    return null;
  }
  if (path.includes('\0') || path.includes('\\')) return null;
  const parts: string[] = [];
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') return null;
    parts.push(part);
  }
  return `/${parts.join('/')}`;
}

// adressen ohne dateiendung gehören der app (/live/regie, /check/…, /training/…) und bekommen index.html.
// fehlt eine datei mit endung, bleibt es bei 404, damit kein html als skript ankommt
export const isAppRoute = (path: string): boolean => !/\.[a-z0-9]+$/i.test(path.split('/').pop() ?? '');
