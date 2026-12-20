import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { AppMark } from './AppLogo';
import { BrandLogo } from './BrandLogo';
import { ToastHost } from './ToastHost';
import { Icon } from './Icon';
import { MoreSheet } from './MoreSheet';
import { TestBar } from './TestBar';
import { Link, usePath } from '../router';
import { ROLE_NAV, areaFor } from '../lib/nav';
import type { RoleNav } from '../lib/nav';
import type { Role } from '../lib/types';
import { useEnsurePartnerDemo } from '../state/acceptances';
import { useSettings, useT } from '../state/settings';
import { useSync } from '../state/sync';

function SyncBar() {
  const { t } = useT();
  const { online, pending, syncing, syncNow } = useSync();
  if (online && pending === 0 && !syncing) return null;
  // eine schmale zeile: offline oder wie viele einträge noch warten
  return (
    <div className="no-print flex min-h-12 items-center gap-2 border-b border-line bg-safety-soft px-4 text-sm font-semibold" role="status">
      <Icon name={online ? (syncing ? 'reset' : 'cloud') : 'wifiOff'} size={16} className={syncing ? 'animate-spin [animation-duration:2s]' : ''} />
      <span className="min-w-0 flex-1 truncate">
        {!online ? t('sync.offlineShort') : syncing ? t('sync.syncing') : t('sync.pendingShort', { count: pending })}
      </span>
      {online && pending > 0 && !syncing && (
        <button type="button" className="-mr-3 min-h-12 shrink-0 px-3 font-bold text-brand underline-offset-2 hover:underline" onClick={() => void syncNow()}>
          {t('sync.nowShort')}
        </button>
      )}
    </div>
  );
}

// jeder bereich hat eine eigene farbe: lernen und training petrol, hilfe, chat und anfragen violett, zertifikate und siegel gold,
// alles andere blau (die farbe des herstellers). die zuordnung folgt der funktion, nicht dem namen des reiters
const areaOf = (path: string) =>
  /^\/(learn|training)(\/|$)/.test(path)
    ? 'learn'
    : /^\/(help|call|partner\/requests?)(\/|$)/.test(path)
      ? 'help'
      : /^\/(passport|partner\/seal|portal\/certificates)(\/|$)/.test(path)
        ? 'cert'
        : undefined;

// tab-leiste unten: symbol in einer pille, text immer dabei
function TabBar({ nav, current }: { nav: RoleNav; current?: string }) {
  const { t } = useT();
  return (
    <nav data-main-nav aria-label={t('nav.main')} className="no-print flex border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      {nav.areas.map((area) => (
        <Link key={area.to} to={area.to} className="tab" data-area={areaOf(area.to)} aria-current={area.to === current ? 'page' : undefined}>
          <span className="tab-pill">
            <Icon name={area.icon} size={22} />
          </span>
          <span>{t(area.label)}</span>
        </Link>
      ))}
    </nav>
  );
}

// portal: seitenleiste ab 1024 px, darunter ein menü zum aufklappen. oben steht der hersteller, für den das portal läuft
// breiter bildschirm (laptop, tablet quer): gleiche grenze wie lg in tailwind
const WIDE = '(min-width: 64rem)';
const subscribeWide = (cb: () => void) => {
  const m = window.matchMedia(WIDE);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};
const useWide = (): boolean => useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => false);

function SideNav({ nav, current, open, close }: { nav: RoleNav; current?: string; open: boolean; close: () => void }) {
  const { t, tl } = useT();
  const { brand } = useSettings();
  return (
    <nav
      id="side-nav"
      data-main-nav
      aria-label={t('nav.main')}
      className={`no-print ${open ? 'block' : 'hidden'} max-h-[60dvh] shrink-0 space-y-1 overflow-y-auto border-b border-line bg-surface p-3 lg:block lg:max-h-none lg:w-64 lg:border-b-0 lg:border-r`}
    >
      {/* name des herstellers nur im portal des herstellers */}
      {nav.layout === 'sidebar' && (
        <div className="mb-3 hidden items-center gap-3 rounded-[var(--radius)] px-3 py-2 lg:flex">
          <BrandLogo size={28} />
          <span className="min-w-0 text-sm leading-tight font-semibold">{tl(brand.name)}</span>
        </div>
      )}
      {nav.areas.map((area) => (
        <Link key={area.to} to={area.to} className="side-link" data-area={areaOf(area.to)} aria-current={area.to === current ? 'page' : undefined} onClick={close}>
          <Icon name={area.icon} size={20} />
          <span>{t(area.label)}</span>
        </Link>
      ))}
    </nav>
  );
}

export function Shell({ children, role }: { children: ReactNode; role: Role | null }) {
  const { t, lang } = useT();
  const path = usePath();
  const { online } = useSync();
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const main = useRef<HTMLElement>(null);
  // ausgangsstand für alle rollen, auch bei einem direktlink auf eine detailseite (einmal je tag, siehe db/store.ts)
  useEnsurePartnerDemo();

  const nav = role ? ROLE_NAV[role] : null;
  const current = role ? areaFor(role, path)?.to : undefined;
  const wide = useWide();
  const sidebar = nav?.layout === 'sidebar' || (nav?.layout === 'adaptive' && wide);
  // fokusmodus: in anleitung und feldbericht zählt nur der nächste schritt, die tab-leiste macht platz
  const focus = /^\/(guide|complete)\//.test(path);

  // gescrollt wird der inhalt, nicht das fenster: jede seite beginnt oben
  useEffect(() => {
    if (main.current) main.current.scrollTop = 0;
  }, [path]);

  // menüs schließen beim seitenwechsel und mit escape
  useEffect(() => {
    setMenuOpen(false);
    setMoreOpen(false);
  }, [path, role]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    // die rollen-app ist für das handy gebaut. das portal nutzt die volle breite, techniker und meister ab 1024 px ebenfalls (adaptiv)
    <div className={`shell mx-auto flex h-dvh flex-col bg-canvas ${sidebar ? '' : 'shell-phone max-w-[480px]'}`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:p-2">
        {t('app.skip')}
      </a>
      <header className="app-header no-print flex min-h-14 items-center gap-2 px-3 py-1">
        {sidebar && (
          <button type="button" className="icon-btn lg:!hidden" aria-expanded={menuOpen} aria-controls="side-nav" aria-label={t('nav.menu')} onClick={() => setMenuOpen((v) => !v)}>
            <Icon name={menuOpen ? 'x' : 'menu'} />
          </button>
        )}
        {/* zeichen und name führen zur startseite der rolle, eine laufende reparatur bleibt gespeichert */}
        {nav ? (
          <Link to={nav.home} className="home-link" data-menu={sidebar ? 'true' : undefined} aria-label={`${t('app.name')}, ${t('nav.home')}`} title={t('nav.home')}>
            <AppMark size={30} />
            <span className="text-[1.0625rem]">{t('app.name')}</span>
          </Link>
        ) : (
          <span className="home-link !ml-0">
            <AppMark size={30} />
            {t('app.name')}
          </span>
        )}
        <span className="ml-auto" />
        {!online && (
          <span className="chip" role="status">
            <Icon name="wifiOff" size={16} />
            <span>{t('common.offline')}</span>
          </span>
        )}
        {/* ein knopf statt zwei auswahllisten: zeigt die rolle (wo bin ich?) und öffnet sprache, rolle, werksregel */}
        <button type="button" className="head-select" aria-haspopup="dialog" aria-expanded={moreOpen} onClick={() => setMoreOpen(true)}>
          {role ? (
            <>
              <span className="grid size-8 place-items-center rounded-full bg-brand-soft text-brand">
                <Icon name={ROLE_NAV[role].icon} size={18} />
              </span>
              <span className="min-w-0 truncate">{t(`nav.roleShort.${role}`)}</span>
            </>
          ) : (
            <>
              <span className="grid size-8 place-items-center rounded-full bg-brand-soft text-brand">
                <Icon name="globe" size={18} />
              </span>
              <span>{lang.toUpperCase()}</span>
            </>
          )}
          <Icon name="down" size={16} />
          <span className="sr-only">{t('nav.more')}</span>
        </button>
        {/* zahnrad: derselbe weg zu den einstellungen, aber als symbol, das man sucht */}
        <button type="button" className="icon-btn" aria-haspopup="dialog" aria-label={t('nav.more')} title={t('nav.more')} onClick={() => setMoreOpen(true)}>
          <Icon name="settings" />
        </button>
      </header>
      <TestBar />
      <SyncBar />
      <div className={`flex min-h-0 flex-1 flex-col ${sidebar ? 'lg:flex-row' : ''}`}>
        {nav && sidebar && <SideNav nav={nav} current={current} open={menuOpen} close={() => setMenuOpen(false)} />}
        {/* relative: versteckte datei-felder bleiben im inhalt, sonst ließe sich die ganze seite verschieben */}
        <main id="main" ref={main} data-area={areaOf(path)} className="relative min-h-0 min-w-0 flex-1 overflow-y-auto px-4 pt-4 pb-6">
          <div key={path} className={`page-enter flex min-h-full flex-col ${sidebar ? 'mx-auto max-w-6xl' : ''}`}>
            {children}
          </div>
        </main>
      </div>
      {nav && !sidebar && !focus && <TabBar nav={nav} current={current} />}
      <ToastHost />
      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} role={role} />
    </div>
  );
}
