import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { en } from './i18n/en';
import { ALL_ROUTES, LIVE, OLD_LIVE, ONBOARDING, ROLE_NAV, areaFor, resolveRoute } from './lib/nav';
import { ROLES } from './lib/types';
import type { Role } from './lib/types';

const concrete = (route: string) => route.replace(':id', 'vm-200-e204');

const EXPECTED: Record<Role, { home: string; tabs: string[] }> = {
  technician: { home: '/', tabs: ['/', '/learn', '/help', '/passport'] },
  partner: { home: '/overview', tabs: ['/overview', '/partner/requests', '/partner/acceptances', '/partner/seal', '/learn'] },
  master: { home: '/overview', tabs: ['/overview', '/recorder', '/master/slots', '/master/acceptances'] },
  manufacturer: {
    home: '/overview',
    tabs: ['/overview', '/portal/machines', '/portal/machines/new', '/portal/partners', '/dashboard', '/portal/certificates'],
  },
};

// rendert die ganze app für eine rolle an einer adresse
function render(role: Role | null, path: string): string {
  const data: Record<string, string> = { 'bm.lang': 'en' };
  if (role) data['bm.profile'] = JSON.stringify({ role, level: 2 });
  vi.stubGlobal('localStorage', { getItem: (k: string) => data[k] ?? null, setItem: () => undefined, removeItem: () => undefined });
  vi.stubGlobal('location', { pathname: path, search: '' });
  return renderToString(createElement(App));
}

// ziele der hauptnavigation in der gerenderten seite
function navLinks(html: string): string[] {
  const navs = [...html.matchAll(/<nav[^>]*data-main-nav[^>]*>(.*?)<\/nav>/gs)].map((m) => m[1]);
  return navs.flatMap((n) => [...n.matchAll(/href="([^"]+)"/g)].map((m) => m[1]));
}

afterEach(() => vi.unstubAllGlobals());

describe('navigation je rolle', () => {
  for (const role of ROLES) {
    const { home, tabs } = EXPECTED[role];

    it(`${role}: erreicht die startseite`, () => {
      expect(ROLE_NAV[role].home).toBe(home);
      expect(resolveRoute(role, home)).toBe(home);
      expect(areaFor(role, home)?.to).toBe(tabs[0]);
      // die startseite rendert, ohne weiterzuleiten
      expect(render(role, home)).not.toContain('data-redirect');
    });

    it(`${role}: sieht nur die eigenen tabs`, () => {
      expect(navLinks(render(role, home))).toEqual(tabs);
    });

    it(`${role}: markiert auf jeder eigenen seite genau einen tab`, () => {
      for (const path of tabs) {
        expect(render(role, path).match(/aria-current="page"/g), path).toHaveLength(1);
      }
    });

    it(`${role}: fremde und unbekannte adressen führen zur startseite`, () => {
      for (const path of [...ALL_ROUTES.map(concrete), '/gibt-es-nicht', '/portal', '/guide']) {
        const own = areaFor(role, path) !== undefined;
        expect(resolveRoute(role, path), path).toBe(own ? path : home);
        const html = render(role, path);
        expect(html.includes('data-redirect'), path).toBe(!own);
      }
    });
  }

  it('ohne rolle führt jede adresse zum onboarding und zeigt keine tabs', () => {
    for (const path of [...ALL_ROUTES.map(concrete), '/gibt-es-nicht']) {
      expect(resolveRoute(null, path)).toBe(ONBOARDING);
      expect(navLinks(render(null, path))).toEqual([]);
    }
  });

  it('die prüfseite ist öffentlich, mit und ohne rolle, und zeigt keine tabs', () => {
    for (const role of [null, ...ROLES]) {
      expect(resolveRoute(role, '/check/seal-cv-teknik-maju')).toBe('/check/seal-cv-teknik-maju');
      const html = render(role, '/check/seal-cv-teknik-maju');
      expect(html).not.toContain('data-redirect');
      expect(navLinks(html)).toEqual([]);
    }
    // nur die seite selbst, kein freier bereich darunter
    expect(resolveRoute(null, '/check')).toBe(ONBOARDING);
    expect(resolveRoute(null, '/check/a/b')).toBe(ONBOARDING);
    // ein abgeschnittener link bringt die app nicht zum absturz
    expect(resolveRoute(null, '/check/%E0%A4%A')).toBe(ONBOARDING);
  });

  it('die live-demo ist mit und ohne rolle erreichbar, ohne navigation', () => {
    for (const role of [null, ...ROLES]) {
      for (const path of Object.values(LIVE)) {
        expect(resolveRoute(role, path)).toBe(path);
        expect(navLinks(render(role, path)), path).toEqual([]);
      }
      // alte adressen leiten weiter
      expect(Object.keys(OLD_LIVE).map((x) => resolveRoute(role, x))).toEqual([LIVE.regie, LIVE.stage, LIVE.technician, LIVE.master]);
      expect(render(role, '/publikum')).toContain(`data-redirect="${LIVE.stage}"`);
    }
    expect(resolveRoute(null, '/live/unbekannt')).toBe(ONBOARDING);
  });

  it('das onboarding bleibt für jede rolle erreichbar', () => {
    for (const role of ROLES) expect(resolveRoute(role, ONBOARDING)).toBe(ONBOARDING);
  });

  it('arbeitsbildschirme gehören zu den richtigen rollen', () => {
    const rolesFor = (path: string) => ROLES.filter((r) => areaFor(r, path));
    expect(rolesFor('/complete/x')).toEqual(['technician']);
    expect(rolesFor('/machine')).toEqual(['technician']);
    expect(rolesFor('/call')).toEqual(['technician']);
    expect(rolesFor('/training/x')).toEqual(['technician']);
    expect(rolesFor('/learn/x/quiz')).toEqual(['technician', 'partner']);
    expect(rolesFor('/recorder')).toEqual(['master']);
    expect(rolesFor('/dashboard')).toEqual(['manufacturer']);
    expect(rolesFor('/guide/x')).toEqual(['technician', 'master', 'manufacturer']);
  });

  it('jeder tab hat eine beschriftung', () => {
    for (const role of ROLES) {
      for (const area of ROLE_NAV[role].areas) {
        expect(en.nav[area.label.replace('nav.', '') as keyof typeof en.nav], area.label).toBeTruthy();
      }
    }
  });
});

describe('sprache beim ersten start', () => {
  it('ist bahasa indonesia', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    const { initialLang } = await import('./i18n');
    expect(initialLang()).toBe('id');
  });
});
