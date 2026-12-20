import type { Acceptance } from '../lib/acceptance';
import { useAcceptances } from '../state/acceptances';
import { navigate } from '../router';
import { useSettings, useT } from '../state/settings';
import { useAcceptanceInfo, useDateTime } from './AcceptanceParts';
import { Icon } from './Icon';

const MAX_SHOWN = 3;

// meldung über abgenommene reparaturen für werk, distributor und hersteller (uc7 schritt 5)
// only: nur abgelehnte (oben auf der startseite, arbeit wartet) oder nur angenommene (unten, zur information)
export function AcceptanceNotices({ filter, only }: { filter?: (a: Acceptance) => boolean; only?: 'accepted' | 'rejected' }) {
  const { t } = useT();
  const info = useAcceptanceInfo();
  const dateTime = useDateTime();
  const all = useAcceptances();
  const { role } = useSettings();
  const accepted = (all ?? [])
    .filter((a) => a.status === 'accepted' && (filter?.(a) ?? true))
    .sort((a, b) => (b.acceptedAt ?? '').localeCompare(a.acceptedAt ?? ''))
    .slice(0, MAX_SHOWN);
  // abgelehnte arbeit sieht der techniker mit dem weg zur wiederholung
  const rejected = (all ?? [])
    .filter((a) => a.status === 'rejected' && (filter?.(a) ?? true))
    .sort((a, b) => (b.history.at(-1)?.at ?? '').localeCompare(a.history.at(-1)?.at ?? ''))
    .slice(0, MAX_SHOWN);
  const redo = only !== 'accepted' && role === 'technician' && rejected.length > 0 && (
    <section className="card space-y-2 !border-2 !border-safety" aria-label={t('accept.rejectedNoticesTitle')}>
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <Icon name="reset" />
        {t('accept.rejectedNoticesTitle')}
      </h2>
      <ul className="list">
        {rejected.map((a) => (
          <li key={a.id}>
            <button type="button" className="row-link" onClick={() => navigate(`/guide/${a.instructionId}`)}>
              <span className="min-w-0 flex-1 font-semibold leading-snug">{t('accept.rejectedNotice', { title: info(a).title, machine: info(a).machine })}</span>
              <Icon name="forward" size={20} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
  if (accepted.length === 0 || only === 'rejected') return redo || null;
  return (
    <>
      {redo}
    <section className="card space-y-2 !border-2 !border-ok" aria-label={t('accept.noticesTitle')}>
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <Icon name="check" />
        {t('accept.noticesTitle')}
      </h2>
      <ul className="space-y-2">
        {accepted.map((a) => {
          const x = info(a);
          return (
            <li key={a.id}>
              <p className="font-semibold">{t('accept.notice', { title: x.title, machine: x.machine })}</p>
              <p className="text-ink-soft">
                {[x.plant, x.partnerName, dateTime(a.acceptedAt!)].filter(Boolean).join(' · ')}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
    </>
  );
}
