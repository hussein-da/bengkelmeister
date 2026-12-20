import { useState } from 'react';
import { navigate } from '../router';
import { Icon } from '../components/Icon';
import { Chip, Disclosure, PageTitle, Section, Skeleton } from '../components/ui';
import { EXPERTS } from '../data/mock';
import { plantById } from '../data/plants';
import { setSlotBlocked } from '../db/store';
import { LOCALE, formatTime, formatWeekdayDate } from '../lib/format';
import type { MasterCall } from '../lib/help';
import { upcomingCalls } from '../lib/overview';
import { ZONE_DE, groupByDay, slotKey, suggestSlots, zoneLabel } from '../lib/time';
import { useMasterCalendar } from '../state/calls';
import { useTopicLabel } from '../state/help';
import { useT } from '../state/settings';

// call-slots des meisters als wochenraster in deutscher zeit: tage als zeilen, zeiten als spalten.
// ein tipp sperrt oder gibt frei, ein gebuchter slot öffnet den call
export function MasterSlots() {
  const { t, tl, lang } = useT();
  const describe = useTopicLabel();
  const [now] = useState(() => new Date());
  const [masterId, setMasterId] = useState(EXPERTS[0].id);
  const calendar = useMasterCalendar(masterId);

  const calls = new Map(calendar?.calls.map((c) => [c.start, c]));
  const blocked = new Set(calendar?.blocked);
  const days = groupByDay(suggestSlots(now));
  // spalten: alle uhrzeiten (deutsche zeit), die in der woche vorkommen
  const timeOf = (d: Date) => formatTime(d, lang, ZONE_DE);
  const columns = [...new Set(days.flatMap((d) => d.slots.map((s) => timeOf(s.start))))].sort();
  // dieselbe rechnung wie die kachel „gebuchte calls“ der übersicht
  const upcoming = upcomingCalls(calendar?.calls ?? []);
  const done = (calendar?.calls ?? []).filter((c) => c.status === 'done').sort((a, b) => b.start.localeCompare(a.start));

  const callRow = (c: MasterCall) => {
              const at = new Date(c.start);
              const plant = plantById(c.plantId);
              const finished = c.status === 'done';
              return (
                <li key={c.id}>
                  <button type="button" className="row-link" onClick={() => navigate(`/master/call/${c.id}`)}>
                    <span className={`icon-tile ${finished ? '' : '!bg-brand !text-brand-ink'}`}>
                      <Icon name={finished ? 'check' : 'video'} size={22} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-sm font-semibold text-ink-soft">
                        {formatWeekdayDate(at, lang, ZONE_DE)} · {timeOf(at)} {zoneLabel(ZONE_DE, at, lang)}
                      </span>
                      <span className="font-semibold leading-snug">{describe(c.topic).label}</span>
                      <span className="truncate text-sm text-ink-soft">{plant ? `${tl(plant.name)}, ${plant.region}` : c.plantId}</span>
                      {c.proposed && (
                        <span>
                          <Chip icon="plus">{t('slots.proposed')}</Chip>
                        </span>
                      )}
                    </span>
                    <Icon name="forward" size={20} />
                  </button>
                </li>
              );
            };

  return (
    <div className="space-y-6">
      <PageTitle hint={t('slots.introShort')}>{t('nav.slots')}</PageTitle>

      <div role="radiogroup" aria-label={t('slots.master')} className="segmented w-full">
        {EXPERTS.map((e) => (
          <button key={e.id} type="button" role="radio" aria-checked={e.id === masterId} className="flex-1" onClick={() => setMasterId(e.id)}>
            {e.name}
          </button>
        ))}
      </div>

      <Section id="booked-h" title={`${t('slots.booked')} · ${upcoming.length}`}>
        {!calendar && <Skeleton lines={1} />}
        {calendar && upcoming.length === 0 && <p className="text-ink-soft">{t('slots.noCalls')}</p>}
        {calendar && upcoming.length > 0 && <ul className="list">{upcoming.map(callRow)}</ul>}
      </Section>
      {calendar && done.length > 0 && (
        <Disclosure plain icon="check" summary={`${t('slots.ended')} · ${done.length}`}>
          <ul className="list">{done.map(callRow)}</ul>
        </Disclosure>
      )}

      <Section id="slots-h" title={t('slots.week')}>
        <div className="card !p-2 overflow-x-auto">
          <table className="slot-grid w-full">
            <thead>
              <tr>
                <th scope="col" className="sr-only">
                  {t('slots.day')}
                </th>
                {columns.map((c) => (
                  <th key={c} scope="col" className="tabular">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((d) => {
                const first = d.slots[0].start;
                return (
                  <tr key={d.key}>
                    <th scope="row" className="text-left">
                      <span className="block text-xs font-semibold text-ink-soft">{new Intl.DateTimeFormat(LOCALE[lang], { weekday: 'short', timeZone: ZONE_DE }).format(first)}</span>
                      <span className="tabular">{new Intl.DateTimeFormat(LOCALE[lang], { day: 'numeric', month: 'numeric', timeZone: ZONE_DE }).format(first)}</span>
                    </th>
                    {columns.map((col) => {
                      const slot = d.slots.find((s) => timeOf(s.start) === col);
                      if (!slot) return <td key={col} aria-hidden="true" />;
                      const key = slotKey(slot);
                      const call = calls.get(key);
                      const isBlocked = blocked.has(key);
                      const state = call ? 'booked' : isBlocked ? 'blocked' : 'free';
                      const label = `${formatWeekdayDate(slot.start, lang, ZONE_DE)}, ${col} ${zoneLabel(ZONE_DE, slot.start, lang)}: ${t(`slots.is${state === 'booked' ? 'Booked' : state === 'blocked' ? 'Blocked' : 'Free'}`)}`;
                      return (
                        <td key={col}>
                          <button
                            type="button"
                            className="slot-cell"
                            data-state={state}
                            aria-label={label}
                            aria-pressed={call ? undefined : isBlocked}
                            disabled={!calendar}
                            onClick={() => (call ? navigate(`/master/call/${call.id}`) : void setSlotBlocked(masterId, key, !isBlocked).catch(() => undefined))}
                          >
                            <Icon name={state === 'booked' ? 'video' : state === 'blocked' ? 'lock' : 'check'} size={18} />
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft" aria-label={t('slots.legend')}>
          <li className="flex items-center gap-1.5">
            <span className="slot-dot" data-state="free" /> {t('slots.isFree')}
          </li>
          <li className="flex items-center gap-1.5">
            <span className="slot-dot" data-state="blocked" /> {t('slots.isBlocked')}
          </li>
          <li className="flex items-center gap-1.5">
            <span className="slot-dot" data-state="booked" /> {t('slots.isBooked')}
          </li>
        </ul>
        <p className="text-sm text-ink-soft">{t('slots.gridHint')}</p>
      </Section>
    </div>
  );
}
