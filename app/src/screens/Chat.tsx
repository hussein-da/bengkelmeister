import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Bubble, ChatInput } from '../components/ChatParts';
import { Icon } from '../components/Icon';
import { Notice, Skeleton } from '../components/ui';
import { DATA_EVENT, addMessage, bookVisit, listMessages, openThread } from '../db/store';
import { openingMessages, partnerThreadId } from '../lib/help';
import type { ChatMessage, NewMessage } from '../lib/help';
import { nextVisit } from '../lib/time';
import { navigate } from '../router';
import { useHelpPartner, useHelpTopic } from '../state/help';
import { useMachines } from '../state/machines';
import { useSettings, useT } from '../state/settings';

const REPLY_MS = 800;

// chat-attrappe mit dem lokalen partner, der verlauf bleibt auf dem gerät
export function ChatScreen() {
  const { t, tl } = useT();
  const { topic, ins, label, loading } = useHelpTopic();
  const machines = useMachines();
  const { partner, unavailable } = useHelpPartner(topic.machineId);
  // regel im werk der maschine
  const { phoneBan } = useSettings().rulesOf(machines.plantOf(topic.machineId)?.id);
  // ein verlauf je partner, nach einem wechsel beginnt ein neuer
  const partnerId = partner?.id;
  const threadId = partnerThreadId(topic, partnerId ?? '-');
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [typing, setTyping] = useState(false);
  const [failed, setFailed] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (loading || machines.loading || !partnerId) return;
    let current = true;
    openThread(threadId, openingMessages(topic)).then(
      (m) => current && setMessages(m),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [threadId, topic, loading, machines.loading, partnerId]);

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [messages, typing]);

  // antworten des partners kommen aus demselben speicher
  useEffect(() => {
    const onData = () => void listMessages(threadId).then((m) => alive.current && setMessages((old) => (old === null ? old : m)), () => undefined);
    window.addEventListener(DATA_EVENT, onData);
    return () => window.removeEventListener(DATA_EVENT, onData);
  }, [threadId]);

  const reload = async () => {
    const m = await listMessages(threadId);
    if (alive.current) setMessages(m);
  };

  // eigene nachricht, danach die vorbereitete antwort. die antwort wird auch gespeichert, wenn der nutzer weitergeht
  const send = async (own: NewMessage, reply: NewMessage) => {
    try {
      await addMessage(threadId, own);
      await reload();
      setTyping(true);
      await new Promise((r) => setTimeout(r, REPLY_MS));
      await addMessage(threadId, reply);
      await reload();
    } catch {
      if (alive.current) setFailed(true);
    } finally {
      if (alive.current) setTyping(false);
    }
  };

  if (machines.loading) return <Skeleton lines={2} />;
  if (!partner)
    return (
      <div className="space-y-3">
        <Notice tone={unavailable ? 'warn' : 'info'}>
          {unavailable ? t('help.sealBlockedLong', { name: tl(unavailable.partner.name), status: t(`seal.status.${unavailable.status}`) }) : t('help.noPartner')}
        </Notice>
        <button type="button" className="btn btn-primary w-full" onClick={() => navigate('/call')}>
          {t('help.master')}
        </button>
      </div>
    );

  const onPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const blob = e.target.files?.[0];
    e.target.value = '';
    if (blob) void send({ from: 'user', key: 'photoSent', blob }, { from: 'partner', key: 'photoReply' });
  };
  const onVisit = async () => {
    try {
      // der besuch steht sofort im servicebuch, ein zweiter klick legt keinen weiteren an
      const visit = await bookVisit({
        threadId,
        machineId: topic.machineId,
        partnerId: partner.id,
        instructionId: topic.instructionId,
        step: topic.step,
        at: nextVisit(new Date()).toISOString(),
      });
      await send({ from: 'user', key: 'visitAsk' }, { from: 'partner', key: 'visitReply', at: visit.at });
    } catch {
      setFailed(true);
    }
  };
  const onEscalate = async () => {
    try {
      if (!escalated) await addMessage(threadId, { from: 'system', key: 'escalated' });
    } catch {
      // der weg zum meister bleibt offen
    }
    navigate('/call');
  };

  const visited = messages?.some((m) => m.key === 'visitAsk') ?? false;
  const escalated = messages?.some((m) => m.key === 'escalated') ?? false;
  const busy = typing || messages === null;

  return (
    <div className="flex flex-1 flex-col gap-4">
      {/* kopf wie im messenger: zurück, wer schreibt, wie schnell */}
      <div className="chat-head -mx-4 -mt-4 flex items-center gap-3 px-4 py-2">
        <button type="button" className="icon-btn -ml-3" aria-label={t('common.back')} onClick={() => navigate('/help')}>
          <Icon name="back" />
        </button>
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
          <Icon name="workshop" size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg leading-tight font-bold">{tl(partner.name)}</h1>
          <p className="truncate text-sm text-ink-soft">{t('help.tier2Hint')}</p>
        </div>
      </div>
      {failed && <Notice tone="warn">{t('common.error')}</Notice>}
      {messages === null && !failed && <Skeleton lines={2} />}
      <ol className="space-y-2" aria-live="polite" aria-label={t('chat.history')}>
        {messages?.map((m) => (
          <Bubble key={m.id} partner={partner} message={m} topic={topic} ins={ins} label={label} view="user" />
        ))}
        {typing && (
          <li className="flex items-center gap-2 text-sm text-ink-soft">
            <span className="typing-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            {t('chat.typing')}
          </li>
        )}
      </ol>
      <div ref={end} />

      {/* unten im daumenbereich: schnellaktionen und eingabe */}
      <div className="guide-nav sticky -bottom-6 -mx-4 mt-auto -mb-6 px-4 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="quick-row" role="group" aria-label={t('chat.quick')}>
          <label className={`btn ${busy ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'}`}>
            <Icon name="camera" size={18} />
            <span>{phoneBan ? t('chat.sendPhotoPlant') : t('chat.sendPhoto')}</span>
            <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={busy} onChange={onPhoto} />
          </label>
          <button type="button" className="btn" disabled={busy} onClick={() => void send({ from: 'user', key: 'explained' }, { from: 'partner', key: 'explainedReply' })}>
            <Icon name="check" size={18} />
            {t('chat.explained')}
          </button>
          <button type="button" className="btn" disabled={busy || visited} onClick={() => void onVisit()}>
            <Icon name="calendar" size={18} />
            {t('chat.visit')}
          </button>
          {/* stufe 3: der weg zum meister bleibt immer offen */}
          <button type="button" className="btn" onClick={() => void onEscalate()}>
            <Icon name="video" size={18} />
            {t('chat.escalate')}
          </button>
        </div>
        <ChatInput
          id="chat-text"
          disabled={busy}
          onSend={(text) => void addMessage(threadId, { from: 'user', key: 'free', text }).catch(() => setFailed(true))}
        />
      </div>
    </div>
  );
}
