import { matchPath } from '../router';
import type { Role } from './types';

// ein bereich ist ein tab oder ein eintrag der seitenleiste
export interface Area {
  to: string;
  icon: string;
  // schlüssel der beschriftung
  label: string;
  // weitere bildschirme, die zu diesem bereich gehören
  also?: string[];
}

export interface RoleNav {
  icon: string;
  home: string;
  // tabs unten (handy), seitenleiste (portal am desktop) oder adaptiv: am handy tabs, ab 1024 px die breite ansicht mit seitenleiste
  layout: 'tabs' | 'sidebar' | 'adaptive';
  areas: Area[];
}

export const ROLE_NAV: Record<Role, RoleNav> = {
  technician: {
    icon: 'wrench',
    home: '/',
    layout: 'adaptive',
    areas: [
      { to: '/', icon: 'wrench', label: 'nav.repair', also: ['/machine', '/machine/:id', '/guides', '/guide/:id', '/complete/:id', '/repairs', '/settings'] },
      { to: '/learn', icon: 'learn', label: 'nav.learn', also: ['/learn/:id', '/learn/:id/practice', '/learn/:id/quiz', '/training', '/training/:id', '/training/:machine/:task'] },
      { to: '/help', icon: 'help', label: 'nav.help', also: ['/help/chat', '/call'] },
      { to: '/passport', icon: 'badge', label: 'nav.passport', also: ['/passport/certificate'] },
    ],
  },
  partner: {
    icon: 'workshop',
    home: '/overview',
    layout: 'tabs',
    areas: [
      { to: '/overview', icon: 'home', label: 'nav.overview' },
      { to: '/partner/requests', icon: 'inbox', label: 'nav.requests', also: ['/partner/request/:id'] },
      { to: '/partner/acceptances', icon: 'check', label: 'nav.acceptances', also: ['/partner/acceptance/:id'] },
      { to: '/partner/seal', icon: 'badge', label: 'nav.seal' },
      { to: '/learn', icon: 'learn', label: 'nav.learn', also: ['/learn/:id', '/learn/:id/practice', '/learn/:id/quiz'] },
    ],
  },
  master: {
    icon: 'expert',
    home: '/overview',
    layout: 'adaptive',
    areas: [
      { to: '/overview', icon: 'home', label: 'nav.overview' },
      { to: '/recorder', icon: 'record', label: 'nav.recorder', also: ['/guides', '/guide/:id'] },
      { to: '/master/slots', icon: 'calendar', label: 'nav.slots', also: ['/master/call/:id'] },
      { to: '/master/acceptances', icon: 'check', label: 'nav.acceptances', also: ['/master/acceptance/:id'] },
    ],
  },
  manufacturer: {
    icon: 'factory',
    home: '/overview',
    layout: 'sidebar',
    areas: [
      { to: '/overview', icon: 'home', label: 'nav.overview' },
      { to: '/portal/machines', icon: 'cube', label: 'nav.machines', also: ['/portal/model/:id', '/portal/log/:id', '/portal/qr/:id', '/guides', '/guide/:id'] },
      { to: '/portal/machines/new', icon: 'plus', label: 'nav.addMachine' },
      { to: '/portal/partners', icon: 'users', label: 'nav.partners' },
      { to: '/dashboard', icon: 'chart', label: 'nav.fieldKnowledge' },
      { to: '/portal/certificates', icon: 'badge', label: 'nav.certificates' },
    ],
  },
};

export const ONBOARDING = '/onboarding';

// öffentlich, ohne rolle und ohne navigation
export const CHECK = '/check/:id';
export const isPublic = (path: string): boolean => matchPath(CHECK, path) !== null;

// ansichten der live-demo: vollbild, ohne rolle und ohne navigation
export const LIVE = { regie: '/live/regie', stage: '/live/buehne', technician: '/live/techniker', master: '/live/meister' } as const;
const LIVE_ROUTES: string[] = Object.values(LIVE);
export const isLive = (path: string): boolean => LIVE_ROUTES.includes(path);

// vr-testmodus der jury: versteckt (nicht im menü), vollbild, ohne rolle und ohne onboarding (screens/Uji.tsx)
export const UJI = '/uji';
// jury-zugang ohne passwort: der server setzt ein cookie und leitet auf /uji (server/security.ts, bis 18.12.)
export const STUDIE = '/studie';

// adressen aus der ersten fassung der live-demo
export const OLD_LIVE: Record<string, string> = { '/regie': LIVE.regie, '/publikum': LIVE.stage, '/techniker': LIVE.technician, '/meister': LIVE.master };

const patternsOf = (area: Area): string[] => [area.to, ...(area.also ?? [])];

// alle bekannten routen, damit tests keine vergessen
export const ALL_ROUTES: string[] = [
  ...new Set(Object.values(ROLE_NAV).flatMap((nav) => nav.areas.flatMap(patternsOf))),
];

export const areaFor = (role: Role, path: string): Area | undefined =>
  ROLE_NAV[role].areas.find((area) => patternsOf(area).some((pattern) => matchPath(pattern, path) !== null));

// adresse für eine rolle nach dem onboarding oder einem rollenwechsel: die gewünschte, wenn sie zur rolle passt, sonst die startseite
export function pathForRole(role: Role, wanted: string | null | undefined): string {
  if (wanted && wanted !== ONBOARDING && (isPublic(wanted) || areaFor(role, wanted.split('?')[0]))) return wanted;
  return ROLE_NAV[role].home;
}

// zielroute für eine rolle: fremde und unbekannte adressen führen zur startseite der rolle
export function resolveRoute(role: Role | null, path: string): string {
  if (isPublic(path) || isLive(path) || path === UJI) return path;
  if (OLD_LIVE[path]) return OLD_LIVE[path];
  if (path === ONBOARDING || !role) return ONBOARDING;
  return areaFor(role, path) ? path : ROLE_NAV[role].home;
}
