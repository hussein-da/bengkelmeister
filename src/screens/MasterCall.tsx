import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { SlotTime } from '../components/SlotTime';
import { Bubble } from '../components/ChatParts';
import { BackButton, Disclosure, Notice, PageTitle } from '../components/ui';
import { EXPERTS } from '../data/mock';
import { partnerById } from '../data/partners';
import { plantById } from '../data/plants';
import { useInstructions } from '../data/repo';
import { DATA_EVENT, getCall, listMessages, updateCall } from '../db/store';
import { formatWeekdayDate } from '../lib/format';
import { parseThreadId } from '../lib/help';
import type { ChatMessage, MasterCall } from '../lib/help';
import { ZONE_DE } from '../lib/time';
import { navigate } from '../router';
import { useTopicLabel } from '../state/help';
import { useT } from '../state/settings';
import { FakeCall } from './Call';

type Phase = 'ready' | 'connecting' | 'call';

// derselbe simulierte call aus der sicht des meisters. die zusammenfassung landet im servicebuch der maschine
export function MasterCallScreen({ id }: { id: number }) {
  const { t, tl, lang } = useT();
  const describe = useTopicLabel();
  const [call, setCall] = useState<MasterCall | null | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>('ready');
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = () => void getCall(id).then((c) => alive && setCall(c ?? null), () => alive && setCall(null));
    load();
    window.addEventListener(DATA_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(DATA_EVENT, load);
    };
  }, [id]);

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

  if (call === undefined) return <p>{t('common.loading')}</p>;
  if (call === null) return <Notice tone="warn">{t('slots.callMissing')}</Notice>;

  const about = describe(call.topic);
  const plant = plantById(call.plantId);
  const expert = EXPERTS.find((e) => e.id === call.masterId);
  const name = expert ? expert.name : call.masterId;

  const end = async () => {
    await updateCall(call.id!, { status: 'done', endedAt: new Date().toISOString(), endedBy: 'master' }).catch(() => undefined);
    setPhase('ready');
  };

  if (phase !== 'ready') {
    return (
      <FakeCall
        title={phase === 'connecting' ? t('call.connecting') : t('slots.inCallWith', { plant: plant ? tl(plant.name) : call.plantId })}
        topic={about.label}
        seconds={phase === 'call' ? seconds : null}
        subtitle={t('slots.subtitleSample')}
        onEnd={() => void end()}
      />
    );
  }

  const at = new Date(call.start);
  return (
    <div className="space-y-4">
      <BackButton onClick={() => navigate('/master/slots')} />
      <PageTitle hint={t('slots.callHint')}>{t('slots.callTitle')}</PageTitle>
      <div className="card space-y-1">
        <p className="font-bold">{name}</p>
        <p>{about.label}</p>
        <p>{t('slots.plant', { name: plant ? `${tl(plant.name)}, ${plant.region}` : call.plantId })}</p>
        <p>{formatWeekdayDate(at, lang, ZONE_DE)}</p>
        <SlotTime start={at} first="de" />
      </div>
      {call.threadId && <PartnerChatLog threadId={call.threadId} label={about.label} />}
      {call.status === 'done' ? (
        <>
          <section className="card space-y-2" aria-labelledby="sum-h">
            <h2 id="sum-h" className="font-bold">
              {t('call.summaryTitle')}
            </h2>
            <p>{t('call.summaryText', { name })}</p>
          </section>
          <Notice tone="ok">{t('slots.inServiceLog')}</Notice>
          {/* vorschlag des technikers: von hier direkt in die aufnahme, auch beim zweiten meister */}
          {call.proposed && !call.recordedAt && (
            <button type="button" className="btn btn-primary w-full" onClick={() => navigate(`/recorder?call=${call.id}`)}>
              <Icon name="record" />
              {t('overview.nextRecording')}
            </button>
          )}
        </>
      ) : (
        <button type="button" className="btn btn-primary w-full text-lg" onClick={() => setPhase('connecting')}>
          <Icon name="video" />
          {t('slots.startCall')}
        </button>
      )}
    </div>
  );
}

// befund g2: was techniker und werkstatt schon geklärt haben, liest der meister vor dem call mit (nur lesen)
function PartnerChatLog({ threadId, label }: { threadId: string; label: string }) {
  const { t, tl } = useT();
  const { items } = useInstructions();
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  useEffect(() => {
    let alive = true;
    void listMessages(threadId).then(
      (m) => alive && setMessages(m),
      () => alive && setMessages([]),
    );
    return () => {
      alive = false;
    };
  }, [threadId]);
  const parsed = parseThreadId(threadId);
  const partner = partnerById(parsed?.partnerId);
  if (!parsed || !partner || !messages || messages.length === 0) return null;
  const ins = items.find((i) => i.id === parsed.topic.instructionId);
  return (
    <Disclosure icon="chat" summary={t('slots.partnerChat', { partner: tl(partner.name), count: messages.length })}>
      <ol className="space-y-2" aria-label={t('chat.history')}>
        {messages.map((m) => (
          <Bubble key={m.id} partner={partner} message={m} topic={parsed.topic} ins={ins} label={label} view="master" />
        ))}
      </ol>
    </Disclosure>
  );
}
