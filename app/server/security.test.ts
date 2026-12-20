import { describe, expect, it } from 'vitest';
import { KEY_COOKIE, STUDIE_UNTIL, accessCookie, checkStudieCookie, isLivePath, studieCookie, studieOpen, studieTarget, checkBasicAuth, checkKeyCookie, checkKeyParam, contentSecurityPolicy, cookieValue, isPublicPath, keyToken, safeHost, sameOrigin, securityHeaders, withoutKey } from './security';

const basic = (user: string, pass: string) => `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;

describe('sicherheit des produktionsservers', () => {
  it('prüft basic auth mit benutzer demo', () => {
    expect(checkBasicAuth(basic('demo', 'geheim'), 'geheim')).toBe(true);
    expect(checkBasicAuth(basic('demo', 'falsch'), 'geheim')).toBe(false);
    expect(checkBasicAuth(basic('admin', 'geheim'), 'geheim')).toBe(false);
    expect(checkBasicAuth(basic('demo', 'ge:heim'), 'ge:heim')).toBe(true);
    expect(checkBasicAuth(undefined, 'geheim')).toBe(false);
    expect(checkBasicAuth('Bearer x', 'geheim')).toBe(false);
  });

  it('lässt prüfseite, healthcheck und dateien ohne demo-inhalt offen', () => {
    for (const p of ['/healthz', '/check/BM-1', '/assets/index-abc.js', '/sw.js', '/registerSW.js', '/workbox-9c191d2f.js', '/manifest.webmanifest', '/icon-192.png', '/icon-maskable-512.png', '/apple-touch-icon.png', '/favicon-32.png', '/robots.txt']) expect(isPublicPath(p)).toBe(true);
    for (const p of ['/', '/index.html', '/live/regie', '/portal/machines', '/api/config', '/relay', '/checkout', '/training/vm-200-heating']) expect(isPublicPath(p)).toBe(false);
  });

  it('setzt die geforderten header', () => {
    const h = securityHeaders('demo.up.railway.app', true);
    expect(h['strict-transport-security']).toContain('max-age=');
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['permissions-policy']).toMatch(/camera=\(self\).*microphone=\(self\).*xr-spatial-tracking=\(self\)/);
    expect(securityHeaders(null, false)['strict-transport-security']).toBeUndefined();
  });

  it('erlaubt in der csp nur die eigene adresse für websockets', () => {
    expect(contentSecurityPolicy('demo.up.railway.app', true)).toContain("connect-src 'self' wss://demo.up.railway.app data: blob:");
    expect(contentSecurityPolicy('localhost:3000', false)).toContain('ws://localhost:3000');
    expect(contentSecurityPolicy(null, true)).toContain("script-src 'self';");
    expect(safeHost('evil.com; script-src *')).toBeNull();
    // kartenkacheln von openstreetmap nur als bilder, referrer bleibt erhalten (nutzungsregeln osm)
    expect(contentSecurityPolicy(null, true)).toContain("img-src 'self' data: blob: https://tile.openstreetmap.org;");
    expect(contentSecurityPolicy(null, true)).toMatch(/connect-src 'self' data: blob:;/);
    expect(securityHeaders(null, true)['referrer-policy']).not.toBe('no-referrer');
    expect(safeHost('Demo.up.railway.app')).toBe('demo.up.railway.app');
  });

  it('setzt mit dem zugangsschlüssel ein sicheres cookie ohne den schlüssel selbst', () => {
    const c = accessCookie('geheim-123', true);
    expect(c).toContain(`${KEY_COOKIE}=${keyToken('geheim-123')}`);
    expect(c).not.toContain('geheim-123;');
    for (const part of ['HttpOnly', 'SameSite=Lax', 'Secure', 'Max-Age=2592000', 'Path=/']) expect(c).toContain(part);
    expect(accessCookie('k', false)).not.toContain('Secure');
    expect(checkKeyCookie(`a=1; ${KEY_COOKIE}=${keyToken('geheim-123')}; b=2`, 'geheim-123')).toBe(true);
    expect(checkKeyCookie(`${KEY_COOKIE}=${keyToken('anders')}`, 'geheim-123')).toBe(false);
    expect(checkKeyCookie(undefined, 'geheim-123')).toBe(false);
    expect(checkKeyParam('geheim-123', 'geheim-123')).toBe(true);
    expect(checkKeyParam('falsch', 'geheim-123')).toBe(false);
    expect(cookieValue('x=1; y=2', 'y')).toBe('2');
  });

  it('entfernt den schlüssel aus der adresse und behält alles andere', () => {
    expect(withoutKey('/machine/BS1-0001?lang=id&key=abc&role=technician')).toBe('/machine/BS1-0001?lang=id&role=technician');
    expect(withoutKey('/?key=abc')).toBe('/');
  });

  it('nimmt websockets nur von der eigenen seite an', () => {
    expect(sameOrigin('https://demo.up.railway.app', 'demo.up.railway.app')).toBe(true);
    expect(sameOrigin('https://evil.example', 'demo.up.railway.app')).toBe(false);
    expect(sameOrigin(undefined, 'demo.up.railway.app')).toBe(true);
  });

  it('live-demo ohne passwort: nur /live und /live/…', () => {
    expect(isLivePath('/live')).toBe(true);
    expect(isLivePath('/live/regie')).toBe(true);
    expect(isLivePath('/live/buehne')).toBe(true);
    expect(isLivePath('/lively')).toBe(false);
    expect(isLivePath('/lernen/')).toBe(false);
  });

  it('jury-zugang /studie: cookie ohne passwort, nur bis 18.12., dann wieder zu', () => {
    const today = Date.parse('2026-12-17T10:00:00+01:00');
    const after = STUDIE_UNTIL + 1000;
    expect(studieOpen(today)).toBe(true);
    expect(studieOpen(after)).toBe(false);
    const cookie = studieCookie(true, today);
    expect(cookie).toMatch(/^bm_studie=1; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Lax; Secure$/);
    // das cookie läuft mit dem zugang ab
    expect(Number(/Max-Age=(\d+)/.exec(cookie)![1])).toBeLessThanOrEqual((STUDIE_UNTIL - today) / 1000);
    expect(checkStudieCookie('bm_studie=1', today)).toBe(true);
    expect(checkStudieCookie('bm_studie=1', after)).toBe(false);
    expect(checkStudieCookie('bm_studie=0', today)).toBe(false);
    expect(checkStudieCookie(undefined, today)).toBe(false);
    // weiter auf den vr-test, zusätze wie ?update=1 bleiben
    expect(studieTarget('/studie')).toBe('/uji');
    expect(studieTarget('/studie?update=1')).toBe('/uji?update=1');
  });
});
