import { Icon } from './Icon';
import { Chip } from './ui';
import type { ThreadSummary } from '../db/store';
import { formatDate, formatTime } from '../lib/format';
import { partnerById } from '../data/partners';
import { navigate } from '../router';
import { useThreadTopic } from '../state/partnerData';
import { useT } from '../state/settings';

const sameDay = (d: Date) => d.toDateString() === new Date().toDateString();

// eine Anfrage als Zeile: ungelesen hervorgehoben, Uhrzeit rechts, ein Tipp öffnet den Chat
export function RequestRow({ thread: x, showWorkshop = false }: { thread: ThreadSummary; showWorkshop?: boolean }) {
  const { t, tl, lang } = useT();
  const topicOf = useThreadTopic();
  const at = new Date(x.last.createdAt);
  const unread = x.last.from === 'user';
  return (
    <li>
      <button type="button" className="row-link" onClick={() => navigate(`/partner/request/${encodeURIComponent(x.threadId)}`)}>
        <span className={`icon-tile ${unread ? '!bg-brand !text-brand-ink' : ''}`}>
          <Icon name="chat" size={22} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          {/* uhrzeit über dem titel, wie bei den Terminen: der titel hat so die volle breite und bricht nicht mitten im wort */}
          <span className="tabular text-sm font-semibold text-ink-soft">{sameDay(at) ? formatTime(at, lang) : formatDate(at, lang)}</span>
          <span className={`leading-snug ${unread ? 'font-bold' : 'font-semibold'}`}>{topicOf(x.threadId)?.label}</span>
          {showWorkshop && <span className="text-sm text-ink-soft">{tl(partnerById(topicOf(x.threadId)?.partnerId)?.name ?? { en: '', id: '', de: '' })}</span>}
          {x.last.key === 'free' && x.last.text && <span className="truncate text-sm text-ink-soft">{x.last.text}</span>}
          {(unread || x.escalated) && (
            <span className="flex flex-wrap gap-1">
              {unread && <Chip kind="free" icon="chat">{t('partner.newMessage')}</Chip>}
              {x.escalated && <Chip icon="video">{t('partner.escalated')}</Chip>}
            </span>
          )}
        </span>
        <Icon name="forward" size={20} />
      </button>
    </li>
  );
}
