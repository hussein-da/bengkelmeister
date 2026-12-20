import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { i18n, initialLang, storedGet, storedSet } from '../i18n';
import { BRAND_TOKENS, brandById } from '../data/brands';
import type { BrandTheme } from '../data/brands';
import { pathForRole } from '../lib/nav';
import { parsePlants, plantRules } from '../lib/plant';
import type { PlantRules } from '../lib/plant';
import { parseProfile } from '../lib/profile';
import { deviceIdZone, isIdZone } from '../lib/time';
import type { IdZone } from '../lib/time';
import { pseudoLocalize } from '../lib/pseudo';
import type { L10n, Lang, Profile, Role } from '../lib/types';
import { navigate } from '../router';

export type Variant = 'rich' | 'compact';

// indonesisch bekommt die kräftige variante, deutsch und englisch die kompakte
export const variantFor = (lang: Lang): Variant => (lang === 'id' ? 'rich' : 'compact');

interface Settings {
  lang: Lang;
  role: Role | null;
  profile: Profile;
  // regeln eines werks, ohne werk gilt die vorgabe
  rulesOf: (plantId: string | undefined) => PlantRules;
  pseudo: boolean;
  devTools: boolean;
  variant: Variant;
  // logo und hauptfarbe des herstellers
  brand: BrandTheme;
  setBrand: (id: string) => void;
  setLang: (l: Lang) => void;
  // zeitzone des werks in indonesien (wib, wita, wit), für die anzeige von terminen
  zone: IdZone;
  setZone: (z: IdZone) => void;
  // wechselt die rolle und öffnet ihre zuletzt offene seite, sonst die startseite
  switchRole: (r: Role) => void;
  // schließt das onboarding ab und öffnet die adresse, mit der die app geöffnet wurde
  finishOnboarding: (r: Role) => void;
  setPseudo: (on: boolean) => void;
  setProfile: (p: Profile) => void;
  setPhoneBan: (plantId: string, on: boolean) => void;
}

const Ctx = createContext<Settings | null>(null);

// die stufe steht im profil und steigt mit dem lernpfad, siehe state/learning.ts
const storedProfile = (): Profile =>
  parseProfile(storedGet('bm.profile'), {
    role: storedGet('bm.role'),
    level: storedGet('bm.level'),
    k3: storedGet('bm.k3'),
  });

// werte dieses fensters: wohin es nach dem onboarding geht und welche seite je rolle zuletzt offen war
function sessionGet(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function sessionSet(key: string, value: string | null): void {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    // speicher gesperrt
  }
}

export const rememberPending = (path: string) => sessionSet('bm.after', path);
export const rememberLastPage = (role: Role, path: string) => sessionSet(`bm.last.${role}`, path);

function devToolsEnabled(): boolean {
  if (import.meta.env.DEV) return true;
  if (new URLSearchParams(location.search).get('dev') === '1') storedSet('bm.dev', '1');
  return storedGet('bm.dev') === '1';
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const [zone, setZoneState] = useState<IdZone>(() => {
    const saved = storedGet('bm.zone');
    return isIdZone(saved) ? saved : deviceIdZone();
  });
  const [pseudo, setPseudoState] = useState(() => storedGet('bm.pseudo') === '1');
  const [profile, setProfileState] = useState(storedProfile);
  const [plants, setPlants] = useState(() => parsePlants(storedGet('bm.plants')));
  const devTools = useMemo(devToolsEnabled, []);
  const variant = variantFor(lang);
  const [brand, setBrandState] = useState(() => brandById(storedGet('bm.brand')));

  // nur diese drei tokens wechseln, sicherheitsfarben und layout sind fest. hell und dunkel getrennt, index.css wählt nach dem system
  useEffect(() => {
    for (const token of BRAND_TOKENS) {
      document.documentElement.style.setProperty(`--${token}`, brand.tokens[token]);
      document.documentElement.style.setProperty(`--${token.replace('brand', 'brand-dark')}`, brand.dark[token]);
    }
  }, [brand]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dataset.variant = variant;
  }, [lang, variant]);

  // befund i3: ein zweiter tab schreibt dieselben schlüssel. stufe, k3 und werksregeln von dort übernehmen,
  // sonst überschreibt dieses fenster sie beim nächsten speichern. rolle und sprache bleiben je fenster (vorführung mit zwei tabs)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'bm.profile') setProfileState((p) => ({ ...storedProfile(), role: p.role }));
      else if (e.key === 'bm.plants') setPlants(parsePlants(storedGet('bm.plants')));
      else if (e.key === 'bm.brand') setBrandState(brandById(storedGet('bm.brand')));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setLang = useCallback((l: Lang) => {
    storedSet('bm.lang', l);
    setLangState(l);
    void i18n.changeLanguage(l);
  }, []);

  const setZone = useCallback((z: IdZone) => {
    storedSet('bm.zone', z);
    setZoneState(z);
  }, []);

  const setProfile = useCallback((p: Profile) => {
    storedSet('bm.profile', JSON.stringify(p));
    setProfileState(p);
  }, []);

  const value = useMemo<Settings>(
    () => ({
      lang,
      zone,
      setZone,
      role: profile.role ?? null,
      profile,
      rulesOf: (plantId) => plantRules(plants, plantId ?? ''),
      pseudo: pseudo && devTools,
      devTools,
      variant,
      brand,
      setBrand: (id) => {
        storedSet('bm.brand', id);
        setBrandState(brandById(id));
      },
      setLang,
      switchRole: (r) => {
        setProfile({ ...profile, role: r });
        navigate(pathForRole(r, sessionGet(`bm.last.${r}`)));
      },
      finishOnboarding: (r) => {
        setProfile({ ...profile, role: r });
        const pending = sessionGet('bm.after');
        sessionSet('bm.after', null);
        navigate(pathForRole(r, pending));
      },
      setPseudo: (on) => {
        storedSet('bm.pseudo', on ? '1' : '0');
        setPseudoState(on);
      },
      setProfile,
      setPhoneBan: (plantId, phoneBan) => {
        const next = { ...plants, [plantId]: { phoneBan } };
        storedSet('bm.plants', JSON.stringify(next));
        setPlants(next);
      },
    }),
    [lang, profile, plants, pseudo, devTools, variant, brand, setLang, setProfile],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSettings(): Settings {
  const v = useContext(Ctx);
  if (!v) throw new Error('SettingsProvider fehlt');
  return v;
}

// übersetzungsfunktion mit optionaler pseudo-lokalisierung
export function useT() {
  const { t } = useTranslation();
  const { pseudo, lang, zone } = useSettings();
  const tr = useCallback(
    (key: string, opts?: Record<string, unknown>): string => {
      const s = String(opts ? t(key, opts as never) : t(key));
      return pseudo ? pseudoLocalize(s) : s;
    },
    [t, pseudo],
  );
  // text aus daten mit allen drei sprachen
  const tl = useCallback((text: L10n): string => (pseudo ? pseudoLocalize(text[lang]) : text[lang]), [pseudo, lang]);
  return { t: tr, tl, lang, zone };
}
