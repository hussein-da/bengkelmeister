import { describe, expect, it } from 'vitest';
import { iceConfig } from './relayServer';
import { cacheControl, cleanPath, isAppRoute, typeOf } from './web';

describe('produktionsserver', () => {
  it('cacht nur dateien mit hash lange', () => {
    expect(cacheControl('/assets/index-Bx12abcd.js')).toContain('immutable');
    expect(cacheControl('/workbox-9c191d2f.js')).toContain('immutable');
    for (const p of ['/index.html', '/sw.js', '/registerSW.js', '/manifest.webmanifest']) expect(cacheControl(p)).toBe('no-cache');
    expect(cacheControl('/icon-192.png')).toBe('public, max-age=3600');
  });

  it('lässt keine pfade aus dist heraus', () => {
    // der url-parser löst .. schon auf, das ergebnis bleibt innerhalb von dist
    expect(cleanPath('/../../etc/passwd')).toBe('/etc/passwd');
    expect(cleanPath('/%2e%2e/secret')).toBe('/secret');
    expect(cleanPath('/x/%2e%2e%2f%2e%2e%2fsecret')).toBeNull();
    expect(cleanPath('/a/..%5c..%5cwin.ini')).toBeNull();
    expect(cleanPath('/a%00b')).toBeNull();
    expect(cleanPath('/live//regie/?x=1')).toBe('/live/regie');
    expect(cleanPath('/')).toBe('/');
  });

  it('gibt app-routen index.html, fehlenden dateien nicht', () => {
    for (const p of ['/live/regie', '/live/buehne', '/check/BM-2026-0001', '/training/vm-200-heating', '/portal/machines']) expect(isAppRoute(p)).toBe(true);
    expect(isAppRoute('/assets/fehlt-1234.js')).toBe(false);
    expect(isAppRoute('/favicon.ico')).toBe(false);
    expect(typeOf('/x.webmanifest')).toContain('manifest+json');
    expect(typeOf('/voice/de/abc.mp3')).toBe('audio/mpeg');
  });

  it('liest stun-server aus der umgebung', () => {
    expect(iceConfig(undefined)).toEqual({ iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }] });
    expect(iceConfig(' stun:a.example:3478, stuns:b.example ,turn:nein ')).toEqual({ iceServers: [{ urls: ['stun:a.example:3478', 'stuns:b.example'] }] });
    expect(iceConfig('')).toEqual({ iceServers: [] });
  });
});
