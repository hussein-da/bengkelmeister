import { useEffect, useRef, useState } from 'react';
import { RequestRow } from '../../components/RequestRow';
import { Icon } from '../../components/Icon';
import { Bubble, ChatInput } from '../../components/ChatParts';
import { PartnerPicker } from '../../components/PartnerPicker';
import { Disclosure, EmptyState, Notice, PageTitle, Section, Skeleton } from '../../components/ui';
import { partnerById } from '../../data/partners';
import { useInstructions } from '../../data/repo';
import { DATA_EVENT, addMessage, listMessages } from '../../db/store';
import type { ChatMessage } from '../../lib/help';
import { showToast } from '../../lib/toast';
import { navigate } from '../../router';
import { ALL_PARTNERS, useEnsurePartnerDemo, usePartnerFilter } from '../../state/acceptances';
import { usePartnerWork, useThreadTopic } from '../../state/partnerData';
import { useT } from '../../state/settings';

// anfragen der techniker an die werkstätten: der ganze eintrag öffnet den chat. „alle“ teilt nach werkstatt in abschnitte
export function PartnerRequests() {
  const { t } = useT();
  const [filter, setFilter] = usePartnerFilter();
  useEnsurePartnerDemo();
  // dieselbe rechnung wie die kachel „neue anfragen“: zuerst unbeantwortete (älteste zuerst), beantwortete zugeklappt
  const { ready, threads, work } = usePartnerWork(filter);
  const open = new Set(work.unread.map((x) => x.threadId));
  const answered = threads.filter((x) => !open.has(x.threadId)).sort((a, b) => b.last.createdAt.localeCompare(a.last.createdAt));
  const all = filter === ALL_PARTNERS;

  return (
    <div className="space-y-6">
      <PageTitle hint={t('partner.requestsIntro')}>{t('nav.requests')}</PageTitle>
      <PartnerPicker allowAll value={filter} onChange={setFilter} />
      {!ready && <Skeleton lines={2} />}
      {ready && threads.length === 0 && <EmptyState icon="inbox">{t('partner.noRequests')}</EmptyState>}
      {ready && threads.length > 0 && (
        <Section title={`${t('overview.newRequests')} · ${work.unread.length}`}>
          {work.unread.length > 0 ? (
            <ul className="list">{work.unread.map((x) => <RequestRow key={x.threadId} thread={x} showWorkshop={all} />)}</ul>
          ) : (
            <p className="text-ink-soft">{t('overview.nothing')}</p>
          )}
        </Section>
      )}
      {ready && answered.length > 0 && (
        <Disclosure plain icon="chat" summary={`${t('partner.answered')} · ${answered.length}`}>
          <ul className="list">{answered.map((x) => <RequestRow key={x.threadId} thread={x} showWorkshop={all} />)}</ul>
        </Disclosure>
      )}
    </div>
  );
}

// chat aus sicht des partners, die antwort erscheint beim techniker
export function PartnerChat({ threadId }: { threadId: string }) {
  const { t } = useT();
  const { items } = useInstructions();
  const info = useThreadTopic()(threadId);
  const partner = partnerById(info?.partnerId);
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [failed, setFailed] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      void listMessages(threadId).then(
        (m) => alive && setMessages(m),
        () => alive && setFailed(true),
      );
    load();
    window.addEventListener(DATA_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(DATA_EVENT, load);
    };
  }, [threadId]);

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [messages]);

  if (!info || !partner) return <Notice tone="warn">{t('common.error')}</Notice>;
  const ins = items.find((i) => i.id === info.topic.instructionId);
  return (
    <div className="flex flex-1 flex-col gap-4">
      {/* kopf wie im messenger: zurück, mit wem, worum es geht */}
      <div className="chat-head -mx-4 -mt-4 flex items-center gap-3 px-4 py-2">
        <button type="button" className="icon-btn -ml-3" aria-label={t('common.back')} onClick={() => navigate('/partner/requests')}>
          <Icon name="back" />
        </button>
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft text-brand" aria-hidden="true">
          <Icon name="user" size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg leading-tight font-bold">{t('partner.chatTitle')}</h1>
          <p className="truncate text-sm text-ink-soft">{info.label}</p>
        </div>
      </div>
      {failed && <Notice tone="warn">{t('common.error')}</Notice>}
      {messages === null && !failed && <Skeleton lines={2} />}
      <ol className="space-y-2" aria-live="polite" aria-label={t('chat.history')}>
        {messages?.map((m) => (
          <Bubble key={m.id} partner={partner} message={m} topic={info.topic} ins={ins} label={info.label} view="partner" />
        ))}
      </ol>
      <div ref={end} />
      <div className="guide-nav sticky -bottom-6 -mx-4 mt-auto -mb-6 px-4 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <ChatInput
          id="partner-reply"
          disabled={messages === null}
          onSend={(text) => void addMessage(threadId, { from: 'partner', key: 'free', text }).then(() => showToast(t('toast.replySent')), () => setFailed(true))}
        />
      </div>
    </div>
  );
}
