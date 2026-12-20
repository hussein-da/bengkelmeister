import { BRANDS } from '../data/brands';
import { DEFAULT_SERIAL } from '../data/machines';
import { LANG_NAMES } from '../lib/format';
import { LIVE, ROLE_NAV } from '../lib/nav';
import { ID_ZONES } from '../lib/time';
import { zoneLabel } from '../lib/time';
import { LANGS, LEVELS, ROLES } from '../lib/types';
import type { Lang, Level, Role } from '../lib/types';
import { Link, navigate } from '../router';
import { useMachines } from '../state/machines';
import { activeMachine } from '../state/session';
import { useSettings, useT } from '../state/settings';
import { Credits } from './Credits';
import { DemoReset } from './DemoReset';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { THEMES, useTheme } from '../lib/theme';

// sprache als segmentierte leiste: ein tipp, die oberfläche wechselt sofort
export function LanguageSwitch() {
  const { t } = useT();
  const { lang, setLang } = useSettings();
  return (
    <div role="radiogroup" aria-label={t('common.language')} className="segmented">
      {LANGS.map((l: Lang) => (
        <button key={l} type="button" role="radio" aria-checked={l === lang} lang={l} onClick={() => setLang(l)}>
          {l === 'id' ? 'Bahasa' : LANG_NAMES[l]}
        </button>
      ))}
    </div>
  );
}

// darstellung: system, hell oder dunkel, wirkt sofort und bleibt gespeichert
export function ThemeSwitch() {
  const { t } = useT();
  const [theme, setTheme] = useTheme();
  const label = { system: t('more.themeSystem'), light: t('more.themeLight'), dark: t('more.themeDark') };
  return (
    <div className="space-y-1">
      <div role="radiogroup" aria-label={t('more.theme')} className="segmented">
        {THEMES.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={m === theme} onClick={() => setTheme(m)}>
            {label[m]}
          </button>
        ))}
      </div>
      <p className="text-sm text-ink-soft">{t('more.themeHint')}</p>
    </div>
  );
}

// zeitzone des werks: wib, wita oder wit, wirkt auf die angezeigten termine
export function ZoneSwitch() {
  const { t, lang } = useT();
  const { zone, setZone } = useSettings();
  const now = new Date();
  return (
    <div className="space-y-1">
      <div role="radiogroup" aria-label={t('common.timezone')} className="segmented">
        {ID_ZONES.map((z) => (
          <button key={z} type="button" role="radio" aria-checked={z === zone} onClick={() => setZone(z)}>
            {zoneLabel(z, now, lang)}
          </button>
        ))}
      </div>
      <p className="text-sm text-ink-soft">{t('more.zoneHint')}</p>
    </div>
  );
}

// rollen in der reihenfolge der geschichte: techniker, partner, meister, hersteller
// ohne aktuelle rolle (onboarding) startet ein tipp sofort, dann sind es einfache knöpfe statt einer auswahl
export function RoleList({ current, onPick, label }: { current: Role | null; onPick: (r: Role) => void; label: string }) {
  const { t } = useT();
  const radio = current !== null;
  return (
    <ul className="list" role={radio ? 'radiogroup' : undefined} aria-label={label}>
      {ROLES.map((r) => (
        <li key={r}>
          <button type="button" role={radio ? 'radio' : undefined} aria-checked={radio ? r === current : undefined} className="row-link" onClick={() => onPick(r)}>
            <span className="icon-tile">
              <Icon name={ROLE_NAV[r].icon} size={22} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-semibold leading-tight">{t(`roles.${r}`)}</span>
              <span className="text-sm leading-snug text-ink-soft">{t(`roles.${r}Hint`)}</span>
            </span>
            {r === current ? <Icon name="checkCircle" className="text-brand" /> : <Icon name="forward" size={20} />}
          </button>
        </li>
      ))}
    </ul>
  );
}

function DevTools() {
  const { t, tl } = useT();
  const { devTools, pseudo, setPseudo, variant, profile, setProfile, brand, setBrand } = useSettings();
  if (!devTools) return null;
  return (
    <details className="disclosure text-sm">
      <summary>
        <Icon name="settings" size={20} />
        {t('dev.title')}
        <Icon name="down" size={18} className="chev" />
      </summary>
      <div className="disclosure-body space-y-1">
        <label className="flex min-h-12 items-center gap-2">
          <input type="checkbox" className="size-5" checked={pseudo} onChange={(e) => setPseudo(e.target.checked)} />
          {t('dev.pseudo')}
        </label>
        <label className="flex min-h-12 items-center gap-2">
          {t('dev.level')}
          <select className="field !w-auto" value={profile.level} onChange={(e) => setProfile({ ...profile, level: Number(e.target.value) as Level })}>
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {t('passport.level', { level: l })}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-h-12 flex-wrap items-center gap-2">
          {t('dev.brand')}
          <select className="field !w-auto max-w-full" value={brand.id} onChange={(e) => setBrand(e.target.value)}>
            {BRANDS.map((b) => (
              <option key={b.id} value={b.id}>
                {tl(b.name)}
              </option>
            ))}
          </select>
        </label>
        <p>{t('dev.variant', { variant })}</p>
        <p className="font-semibold">{t('demo.live.title')}</p>
        <ul>
          {Object.entries(LIVE).map(([key, to]) => (
            <li key={to}>
              <Link to={to} className="inline-flex min-h-12 items-center font-semibold text-brand underline">
                {t(`demo.live.${key}`)}
              </Link>
            </li>
          ))}
        </ul>
        <DemoReset />
      </div>
    </details>
  );
}

// werksregel des werks der zuletzt gescannten maschine, nur für techniker
function PlantRule({ onClose }: { onClose: () => void }) {
  const { t, tl } = useT();
  const { rulesOf } = useSettings();
  const { plantOf, machine } = useMachines();
  const serial = machine(activeMachine() ?? DEFAULT_SERIAL)?.serial ?? DEFAULT_SERIAL;
  const plant = plantOf(serial);
  const { phoneBan } = rulesOf(plant?.id);
  return (
    <ul className="list">
      <li>
        <button
          type="button"
          className="row-link"
          onClick={() => {
            onClose();
            navigate('/settings');
          }}
        >
          <span className="icon-tile">
            <Icon name={phoneBan ? 'phoneOff' : 'phoneDevice'} size={22} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold leading-tight">{t('settings.phoneBan')}</span>
            <span className="text-sm text-ink-soft">
              {plant ? `${tl(plant.name)} · ` : ''}
              {phoneBan ? t('settings.on') : t('settings.off')}
            </span>
          </span>
          <Icon name="forward" size={20} />
        </button>
      </li>
    </ul>
  );
}

// „mehr“: alles, was selten gebraucht wird, an einem ort. sprache und rolle sind zwei tipps entfernt
export function MoreSheet({ open, onClose, role }: { open: boolean; onClose: () => void; role: Role | null }) {
  const { t } = useT();
  const { switchRole } = useSettings();
  return (
    <Sheet open={open} onClose={onClose} title={role ? t('nav.more') : t('common.language')}>
      <section className="space-y-2" aria-label={t('common.language')}>
        {role && <h3 className="eyebrow">{t('common.language')}</h3>}
        <LanguageSwitch />
      </section>
      <section className="space-y-2">
        <h3 className="eyebrow">{t('more.theme')}</h3>
        <ThemeSwitch />
      </section>
      {(role === 'technician' || role === 'partner') && (
        <section className="space-y-2">
          <h3 className="eyebrow">{t('common.timezone')}</h3>
          <ZoneSwitch />
        </section>
      )}
      {role && (
        <section className="space-y-2">
          <h3 className="eyebrow">{t('common.switchRole')}</h3>
          <RoleList
            current={role}
            label={t('common.switchRole')}
            onPick={(r) => {
              onClose();
              if (r !== role) switchRole(r);
            }}
          />
        </section>
      )}
      {role === 'technician' && (
        <section className="space-y-2">
          <h3 className="eyebrow">{t('settings.title')}</h3>
          <PlantRule onClose={onClose} />
        </section>
      )}
      <DevTools />
      <Credits />
      <p className="text-center text-xs text-ink-soft">
        {t('app.name')} · {t('more.version', { version: __APP_VERSION__ })}
      </p>
    </Sheet>
  );
}
