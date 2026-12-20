import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { SlotTime } from '../components/SlotTime';
import { Disclosure, Notice, PageTitle, Section, Skeleton } from '../components/ui';
import { EXPERTS } from '../data/mock';
import type { Expert } from '../data/mock';
import { bookCall, listMessages, updateCall } from '../db/store';
import { LANG_NAMES, LOCALE, formatTime, formatWeekdayDate } from '../lib/format';
import { partnerThreadId } from '../lib/help';
import type { MasterCall } from '../lib/help';
import type { Lang } from '../lib/types';
import { DEMO_PLANT_ID } from '../lib/plant';
import { groupByDay, isRamadanLikely, slotKey, suggestSlots, zoneLabel } from '../lib/time';
import type { Interval } from '../lib/time';
import { navigate } from '../router';
import { useMasterCalendar } from '../state/calls';
import { useHelpPartner, useHelpTopic, useTopicLabel } from '../state/help';
import { useMachines } from '../state/machines';
import { useT } from '../state/settings';

type Phase = 'pick' | 'booked' | 'connecting' | 'call' | 'summary';

// platzhalterbild eines calls, gleich für techniker und meister
export function FakeCall({ title, topic, seconds, subtitle, onEnd }: { title: string; topic?: string; seconds: number | null; subtitle: string; onEnd: () => void }) {
  const { t } = useT();
  const mm = String(Math.floor((seconds ?? 0) / 60)).padStart(2, '0');
  const ss = String((seconds ?? 0) % 60).padStart(2, '0');
  return (
    <div className="space-y-3">
      <PageTitle>{title}</PageTitle>
      {topic && <p className="font-semibold">{topic}</p>}
      <div className="fake-video" role="img" aria-label={t('call.placeholderVideo')}>
        <Icon name="user" size={72} />
        <p className="font-semibold">{t('call.placeholderVideo')}</p>
        <span className="fake-self" aria-hidden="true" />
      </div>
      {seconds !== null && (
        <>
          <p className="text-center text-2xl font-bold tabular-nums" aria-live="off">
            {mm}:{ss}
          </p>
          <div className="card">
            <p className="text-sm font-semibold text-ink-soft">{t('call.subtitles')}</p>
            <p className="text-lg">{subtitle}</p>
          </div>
        </>
      )}
      <button type="button" className="btn btn-dark w-full text-lg" onClick={onEnd}>
        <Icon name="x" />
        {t('call.end')}
      </button>
    </div>
  );
}

export function CallScreen() {
  const { t, lang, zone } = useT();
  const { topic, ins, label, loading } = useHelpTopic();
  const describe = useTopicLabel();
  const [now, setNow] = useState(() => new Date());
  const machines = useMachines();
  // derselbe verlauf wie im chat: gab es dort schon nachrichten, sieht der meister sie im termin
  const helpPartner = useHelpPartner(topic.machineId).partner;
  const [picked, setExpert] = useState<Expert | null>(null);
  // vorausgewählt ist der meister, den der hersteller dem modell zugeordnet hat
  const assigned = EXPERTS.find((e) => e.id === machines.modelOf(topic.machineId)?.masterId);
  const expert = picked ?? assigned ?? EXPERTS[0];
  const calendar = useMasterCalendar(expert.id);
  const [slot, setSlot] = useState<Interval | null>(null);
  const [callId, setCallId] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>('pick');
  const [consent, setConsent] = useState(false);
  const [consentError, setConsentError] = useState(false);
  const [bookError, setBookError] = useState(false);
  const [seconds, setSeconds] = useState(0);

  const call = calendar?.calls.find((c) => c.id === callId);
  const expertName = expert.name;

  // gesperrte und gebuchte slots werden nicht angeboten
  const days = useMemo(() => {
    if (!calendar) return [];
    const unavailable = new Set([...calendar.blocked, ...calendar.calls.map((c) => c.start)]);
    return groupByDay(suggestSlots(now, { unavailable }));
  }, [calendar, now]);
  const offered = days.flatMap((d) => d.slots);
  // gute vorgabe: der früheste freie slot ist schon gewählt, buchen ist dann ein tipp
  const selected = slot && offered.some((s) => slotKey(s) === slotKey(slot)) ? slot : (offered[0] ?? null);
  const [dayKey, setDayKey] = useState<string | null>(null);
  const day = days.find((d) => d.key === dayKey) ?? days.find((d) => selected && d.slots.some((s) => slotKey(s) === slotKey(selected))) ?? days[0];

  useEffect(() => {
    if (phase !== 'connecting') return;
    const timer = setTimeout(() => {
      setSeconds(0);
      setPhase('call');
    }, 1800);
    return () => clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'call') return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  const openCall = (c: MasterCall) => {
    setCallId(c.id!);
    setConsent(false);
    setConsentError(false);
    setPhase(c.status === 'done' ? 'summary' : 'booked');
  };
  const book = async () => {
    if (!selected) return;
    // befund e5: war die seite lange offen, kann der gewählte termin schon vorbei sein
    if (new Date(slotKey(selected)).getTime() <= Date.now()) {
      setBookError(true);
      setSlot(null);
      // vorschläge ab jetzt neu berechnen
      setNow(new Date());
      return;
    }
    try {
      const thread = helpPartner ? partnerThreadId(topic, helpPartner.id) : undefined;
      const hasChat = thread ? (await listMessages(thread).catch(() => [])).length > 0 : false;
      openCall(await bookCall({ masterId: expert.id, plantId: machines.machine(topic.machineId)?.plantId ?? DEMO_PLANT_ID, start: slotKey(selected), topic, threadId: hasChat ? thread : undefined }));
      setBookError(false);
    } catch {
      // der slot wurde inzwischen gesperrt oder gebucht
      setBookError(true);
    }
    setSlot(null);
  };
  const start = () => {
    if (!consent) {
      setConsentError(true);
      return;
    }
    setPhase('connecting');
  };
  const endCall = async () => {
    if (callId !== null) await updateCall(callId, { status: 'done', endedAt: new Date().toISOString(), endedBy: 'technician' }).catch(() => undefined);
    setPhase('summary');
  };
  const backToPick = () => {
    setPhase('pick');
    setCallId(null);
  };

  if (!calendar || loading || machines.loading) return <Skeleton lines={3} />;

  if (phase === 'connecting' || phase === 'call') {
    return (
      <FakeCall
        title={phase === 'connecting' ? t('call.connecting') : t('call.inCall', { name: expertName })}
        topic={call ? describe(call.topic).label : undefined}
        seconds={phase === 'call' ? seconds : null}
        subtitle={t('call.subtitleSample')}
        onEnd={() => void endCall()}
      />
    );
  }

  if (phase === 'summary' && call) {
    const about = describe(call.topic);
    return (
      <div className="space-y-4">
        <PageTitle>{t('call.summaryTitle')}</PageTitle>
        <div className="card space-y-2">
          <p className="font-bold">{about.label}</p>
          <p>{t('call.summaryText', { name: expertName })}</p>
        </div>
        {about.ins && (
          <button type="button" className="btn btn-primary w-full" onClick={() => navigate(`/guide/${about.ins!.id}`)}>
            <Icon name="book" />
            {t('call.toGuide')}
          </button>
        )}
        <div>
          <p className="mb-2 font-bold" id="rate-h">
            {t('call.rate')}
          </p>
          <div role="radiogroup" aria-labelledby="rate-h" className="flex gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={call.rating === n}
                className={`btn min-w-0 flex-1 !px-2 ${call.rating === n ? 'btn-primary' : ''}`}
                onClick={() => void updateCall(call.id!, { rating: n }).catch(() => undefined)}
              >
                {n}
              </button>
            ))}
          </div>
          {call.rating && <p className="mt-2 font-semibold">{t('call.rated')}</p>}
        </div>
        <button
          type="button"
          className="btn w-full"
          onClick={() => void updateCall(call.id!, { proposed: true }).catch(() => undefined)}
          disabled={call.proposed}
        >
          <Icon name="plus" />
          {t('call.propose')}
        </button>
        {/* befund g3: der techniker sieht, wann aus seinem vorschlag eine anleitung wurde */}
        {call.proposed && <Notice tone="ok">{call.recordedAt ? t('call.recorded', { date: formatWeekdayDate(new Date(call.recordedAt), lang, zone) }) : t('call.proposed')}</Notice>}
        <button type="button" className="btn w-full" onClick={backToPick}>
          {t('call.again')}
        </button>
      </div>
    );
  }

  if (phase === 'booked' && call) {
    const at = new Date(call.start);
    return (
      <div className="flex flex-1 flex-col gap-4">
        <div className="flex flex-col items-center gap-2 pt-4 text-center">
          <span className="success-mark">
            <Icon name="check" size={32} />
          </span>
          <h1 className="text-2xl font-bold">{t('call.booked')}</h1>
          <p className="text-ink-soft">{t('call.bookedHint')}</p>
        </div>
        <div className="card space-y-1">
          <p className="eyebrow">{formatWeekdayDate(at, lang, zone)}</p>
          <p className="text-lg">
            <SlotTime start={at} first="wib" />
          </p>
          <p className="font-semibold">{expertName}</p>
          <p className="text-sm text-ink-soft">{describe(call.topic).label}</p>
        </div>
        <label className="flex min-h-12 items-start gap-3">
          <input
            type="checkbox"
            className="mt-1 size-6 shrink-0"
            checked={consent}
            onChange={(e) => {
              setConsent(e.target.checked);
              setConsentError(false);
            }}
          />
          <span>{t('call.consent')}</span>
        </label>
        {consentError && (
          <p role="alert" className="alert-text">
            {t('call.consentRequired')}
          </p>
        )}
        <div className="guide-nav sticky -bottom-6 -mx-4 mt-auto -mb-6 flex gap-2 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button type="button" className="btn btn-lg !px-4" aria-label={t('call.again')} onClick={backToPick}>
            <Icon name="back" />
          </button>
          <button type="button" className="btn btn-primary btn-lg flex-1" onClick={start}>
            <Icon name="video" />
            {t('call.start')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-6">
      <PageTitle hint={t('help.tier3Hint')}>{t('call.title')}</PageTitle>
      {ins && (
        <div className="card flex items-center gap-3 !py-3">
          <span className="icon-tile">
            <Icon name="wrench" size={22} />
          </span>
          <span className="min-w-0">
            <span className="eyebrow block">{t('call.about')}</span>
            <span className="block font-semibold leading-snug">{label}</span>
          </span>
        </div>
      )}

      <Section id="exp-h" title={t('call.pickExpert')}>
        <div role="radiogroup" aria-labelledby="exp-h" className="grid grid-cols-2 gap-2">
          {EXPERTS.map((e) => {
            const on = expert.id === e.id;
            return (
              <button
                key={e.id}
                type="button"
                role="radio"
                aria-checked={on}
                className="pick flex-col !items-start !gap-1 !text-left"
                onClick={() => {
                  setExpert(e);
                  setSlot(null);
                  setDayKey(null);
                  setBookError(false);
                }}
              >
                <span className="flex w-full items-center gap-2">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand">
                    {e.name
                      .split(' ')
                      .map((w) => w[0])
                      .join('')}
                  </span>
                  {on && <Icon name="checkCircle" size={20} className="ml-auto text-brand" />}
                </span>
                <span className="font-semibold leading-tight">{e.name}</span>
                <span className="text-sm font-normal text-ink-soft">{e.langs.map((l) => LANG_NAMES[l]).join(', ')}</span>
              </button>
            );
          })}
        </div>
      </Section>

      {calendar.calls.length > 0 && (
        <Section id="own-h" title={t('call.yours')}>
          <ul className="list">
            {calendar.calls.map((c) => (
              <li key={c.id}>
                <button type="button" className="row-link" onClick={() => openCall(c)}>
                  <span className="icon-tile">
                    <Icon name={c.status === 'done' ? 'check' : 'calendar'} size={22} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold leading-snug">{describe(c.topic).label}</span>
                    <span className="text-sm text-ink-soft">
                      {formatWeekdayDate(new Date(c.start), lang, zone)} · {t(`call.status.${c.status}`)}
                      {c.proposed && ` · ${t(c.recordedAt ? 'call.proposalRecorded' : 'call.proposalOpen')}`}
                    </span>
                  </span>
                  <Icon name="forward" size={20} />
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section id="slot-h" title={t('call.times')}>
        {bookError && <Notice tone="warn">{t('call.taken')}</Notice>}
        {days.length === 0 && <Notice>{t('call.noSlots')}</Notice>}
        {days.some((d) => isRamadanLikely(d.slots[0].start)) && <Notice>{t('call.ramadanHint')}</Notice>}
        {day && (
          <>
            {/* tage als wischbare zeile, darunter die zeiten des tages */}
            <div className="quick-row" role="tablist" aria-label={t('call.times')}>
              {days.map((d) => (
                <button
                  key={d.key}
                  type="button"
                  role="tab"
                  aria-selected={d.key === day.key}
                  className={`btn flex-col !gap-0 !py-1 ${d.key === day.key ? '!border-brand !bg-brand-soft' : ''}`}
                  onClick={() => setDayKey(d.key)}
                >
                  <span className="text-xs font-semibold text-ink-soft">{formatDay(d.slots[0].start, lang, zone, 'weekday')}</span>
                  <span className="tabular">{formatDay(d.slots[0].start, lang, zone, 'day')}</span>
                </button>
              ))}
            </div>
            <div role="radiogroup" aria-label={formatWeekdayDate(day.slots[0].start, lang, zone)} className="grid grid-cols-2 gap-2">
              {day.slots.map((s) => {
                const on = selected !== null && slotKey(selected) === slotKey(s);
                return (
                  <button key={slotKey(s)} type="button" role="radio" aria-checked={on} className="pick flex-col !items-start !gap-1 !text-left" onClick={() => setSlot(s)}>
                    <SlotTime start={s.start} first="wib" stacked />
                  </button>
                );
              })}
            </div>
          </>
        )}
        <Disclosure plain icon="clock" summary={t('call.windowTitle')}>
          <p className="text-sm text-ink-soft">{t('call.windowHint')}</p>
          <p className="text-sm text-ink-soft">{t('call.zoneNote')}</p>
        </Disclosure>
      </Section>

      <div className="guide-nav sticky -bottom-6 -mx-4 mt-auto -mb-6 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <button type="button" className="btn btn-primary btn-lg w-full" disabled={!selected} onClick={() => void book()}>
          <Icon name="calendar" />
          {selected ? t('call.bookAt', { time: `${formatDay(selected.start, lang, zone, 'weekday')} ${formatTime(selected.start, lang, zone)}`, zone: zoneLabel(zone, selected.start, lang) }) : t('call.book')}
        </button>
      </div>
    </div>
  );
}

// tag im kalender des werks (wib, wita oder wit): „Mo“ und „7.“
function formatDay(d: Date, lang: Lang, zone: string, part: 'weekday' | 'day'): string {
  return new Intl.DateTimeFormat(LOCALE[lang], part === 'weekday' ? { weekday: 'short', timeZone: zone } : { day: 'numeric', month: 'numeric', timeZone: zone }).format(d);
}
