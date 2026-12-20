import { PARTNERS } from '../data/partners';
import { ALL_PARTNERS } from '../state/acceptances';
import { Icon } from './Icon';
import { useT } from '../state/settings';

// ohne anmeldung lässt sich die werkstatt der partner-rolle hier wechseln. eine zeile, damit der inhalt oben bleibt
export function PartnerPicker({ value, onChange, allowAll = false }: { value: string; onChange: (id: string) => void; allowAll?: boolean }) {
  const { t, tl } = useT();
  return (
    <div className="flex items-center gap-2">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand" aria-hidden="true">
        <Icon name="workshop" size={20} />
      </span>
      <label htmlFor="partner-pick" className="sr-only">
        {t('partner.workshop')}
      </label>
      <select id="partner-pick" className="field !min-h-12 min-w-0 flex-1 font-semibold" value={value} onChange={(e) => onChange(e.target.value)}>
        {allowAll && <option value={ALL_PARTNERS}>{t('partner.allWorkshops')}</option>}
        {PARTNERS.map((p) => (
          <option key={p.id} value={p.id}>
            {tl(p.name)}
          </option>
        ))}
      </select>
    </div>
  );
}
