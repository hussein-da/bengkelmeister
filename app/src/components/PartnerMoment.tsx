import { PARTNERS } from '../data/partners';
import { partnerMessages } from '../lib/demo';
import type { DemoState } from '../lib/demo';
import { useT } from '../state/settings';
import { Icon } from './Icon';

// kurzer chat der technikerin mit dem lokalen partner, stufe 2 der hilfe. vorbereitet, kein echtes gespräch
export function PartnerMoment({ state, now, big = false }: { state: DemoState; now: number; big?: boolean }) {
  const { t, tl } = useT();
  const partner = PARTNERS[0];
  const shown = partnerMessages(state, now);
  const name = tl(partner.name);
  return (
    <section className="space-y-2 rounded-2xl bg-surface px-4 py-3 text-ink" aria-label={t('demo.partner.title', { partner: name })}>
      <p className={`flex items-center gap-2 font-bold ${big ? 'text-xl' : 'text-lg'}`}>
        <Icon name="chat" />
        {t('demo.partner.title', { partner: name })}
      </p>
      <ol className="space-y-2" aria-live="polite">
        {(['m1', 'm2', 'm3'] as const).slice(0, shown).map((key) => (
          <li key={key} className={`flex ${key === 'm1' ? 'justify-end' : 'justify-start'}`}>
            <p className={`max-w-[85%] rounded-xl px-3 py-2 ${key === 'm1' ? 'bg-brand text-brand-ink' : 'border border-line'}`}>
              <span className="block text-sm font-semibold">{key === 'm1' ? 'Rina' : tl(partner.technicians[0].name)}</span>
              {t(`demo.partner.${key}`)}
            </p>
          </li>
        ))}
      </ol>
      {shown >= 4 && <p className="rounded-xl bg-brand-soft px-3 py-2 font-semibold">{t('demo.partner.handedOver')}</p>}
    </section>
  );
}
