import { CREDITS, MODEL_CREDITS, MODEL_LICENCE } from '../data/credits';
import { useT } from '../state/settings';
import { Disclosure } from './ui';

const LINK = 'inline-flex min-h-12 min-w-12 items-center font-semibold text-brand underline';

// quellen und lizenzen, zugeklappt am ende der einstellungen
export function Credits() {
  const { t } = useT();
  return (
    <Disclosure plain icon="info" summary={t('credits.title')}>
      <ul className="space-y-1 text-sm">
        {MODEL_CREDITS.map((m) => (
          <li key={m.machine} className="pt-1">
            <p>
              <span className="font-semibold">{t('credits.model', { machine: m.machine })}</span>
              <span className="text-ink-soft"> · {t('credits.modified')}</span>
            </p>
            <p className="flex flex-wrap items-center gap-x-1.5 text-ink-soft">
              <a href={m.url} target="_blank" rel="noopener" className={LINK}>
                {m.by}
              </a>
              <span>· Sketchfab ·</span>
              <a href={MODEL_LICENCE.url} target="_blank" rel="noopener license" className={LINK}>
                {MODEL_LICENCE.name}
              </a>
            </p>
          </li>
        ))}
        {CREDITS.map((c) => (
          <li key={c.id}>
            <a href={c.url} target="_blank" rel="noopener" className="flex min-h-12 flex-col justify-center py-1">
              <span className="font-semibold text-brand underline">{c.title}</span>
              <span className="text-ink-soft">{c.licence ? `${c.by} · ${c.licence}` : c.by}</span>
              <span className="text-ink-soft">{t(`credits.${c.id}`)}</span>
            </a>
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}
