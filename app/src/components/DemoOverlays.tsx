import { ASSUMED_COST_PER_HOUR_EUR, ASSUMED_WAIT_WITHOUT_REMOTE_HOURS, EXAMPLE_EUR_TO_IDR, costEur, downtimeMs, isFaulted, savings } from '../lib/demo';
import type { DemoState } from '../lib/demo';
import { LOCALE } from '../lib/format';
import type { Lang } from '../lib/types';
import { useT } from '../state/settings';

export function formatClock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// beträge der demo: auf indonesisch in rupiah (beispielkurs), sonst in euro
export const formatEur = (eur: number, lang: Lang): string =>
  lang === 'id'
    ? new Intl.NumberFormat(LOCALE.id, { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(eur * EXAMPLE_EUR_TO_IDR)
    : new Intl.NumberFormat(LOCALE[lang], { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(eur);

// zähler für stillstand und kosten, werte sind beispielwerte und im zeitraffer
export function Counter({ state, now, size = 'normal' }: { state: DemoState; now: number; size?: 'small' | 'normal' | 'big' }) {
  const { t, lang } = useT();
  const ms = downtimeMs(state, now);
  const faulted = isFaulted(state);
  const digits = size === 'big' ? 'text-6xl' : size === 'small' ? 'text-2xl' : 'text-4xl';
  const tone = state.phase === 'resolved' ? 'bg-ok text-ok-ink' : faulted ? 'bg-danger text-danger-ink' : 'bg-black/70 text-white';
  return (
    <div className={`rounded-2xl px-5 py-3 ${tone}`} role="status" aria-live="off">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide">{t('demo.counter.downtime')}</p>
          <p className={`whitespace-nowrap font-mono font-bold tabular-nums ${digits}`}>{formatClock(ms)}</p>
        </div>
        <div>
          <p className="whitespace-nowrap text-sm font-semibold uppercase tracking-wide">{t('demo.counter.cost')}</p>
          <p className={`whitespace-nowrap font-bold tabular-nums ${digits}`}>{formatEur(costEur(ms), lang)}</p>
        </div>
      </div>
      <p className={`mt-1 ${size === 'small' ? 'text-[0.65rem] leading-tight' : 'text-xs'}`}>
        {t('demo.counter.timelapse', { seconds: 1, minutes: Math.round(state.speed / 60) })} ·{' '}
        {t('demo.counter.assumption', { cost: formatEur(ASSUMED_COST_PER_HOUR_EUR, lang) })}
      </p>
    </div>
  );
}

// hinweis auf die beispielwerte, mit zahlen
export function useSimCost(): string {
  const { t, lang } = useT();
  return t('demo.sim.cost', { cost: formatEur(ASSUMED_COST_PER_HOUR_EUR, lang), hours: ASSUMED_WAIT_WITHOUT_REMOTE_HOURS });
}

// einblendung der eingesparten zeit und kosten gegenüber der angenommenen wartezeit
export function SavingsBox({ state, now }: { state: DemoState; now: number }) {
  const { t, lang } = useT();
  const sv = savings(state, now);
  return (
    <div className="rounded-2xl bg-ok px-5 py-3 text-ok-ink" role="status">
      <p className="text-sm font-semibold uppercase tracking-wide">{t('demo.counter.saved')}</p>
      <p className="text-4xl font-bold tabular-nums">
        {t('demo.counter.hours', { value: new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 0 }).format(sv.hours) })} ·{' '}
        {formatEur(sv.eur, lang)}
      </p>
      <p className="mt-1 text-xs">{t('demo.counter.baseline', { hours: ASSUMED_WAIT_WITHOUT_REMOTE_HOURS })}</p>
    </div>
  );
}

// rotes pulsieren am bildrand bei alarm
export function AlarmVignette({ active }: { active: boolean }) {
  if (!active) return null;
  return <div className="alarm-vignette pointer-events-none fixed inset-0 z-10" aria-hidden="true" />;
}
