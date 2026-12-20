import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Partner } from '../data/partners';
import { formatDate, formatTime } from '../lib/format';
import { zoneLabel } from '../lib/time';
import type { ChatMessage, HelpTopic } from '../lib/help';
import type { Instruction } from '../lib/instruction';
import { useT } from '../state/settings';
import { BlobImage } from './BlobImage';
import { Icon } from './Icon';

interface BubbleProps {
  partner: Partner;
  message: ChatMessage;
  topic: HelpTopic;
  ins?: Instruction;
  label: string;
  // aus wessen sicht der verlauf gezeigt wird. der meister liest mit, keine seite ist „sie“
  view: 'user' | 'partner' | 'master';
}

export function Bubble({ partner, message, topic, ins, label, view }: BubbleProps) {
  const { t, tl, lang, zone } = useT();
  const step = ins && topic.step !== undefined ? ins.steps[topic.step] : undefined;
  const at = message.at ? new Date(message.at) : null;
  const text =
    message.key === 'free'
      ? (message.text ?? '')
      : t(`chat.messages.${message.key}`, {
          topic: label,
          name: tl(partner.technicians[0].name),
          partner: tl(partner.name),
          step: (topic.step ?? 0) + 1,
          title: step ? tl(step.title) : '',
          text: step ? tl(step.text) : '',
          date: at ? formatDate(at, lang, zone) : '',
          time: at ? formatTime(at, lang, zone) : '',
          zone: at ? zoneLabel(zone, at, lang) : '',
        });
  const own = message.from === view;
  const system = message.from === 'system';
  const sender = own ? t('chat.you') : message.from === 'partner' ? tl(partner.technicians[0].name) : t('roles.technician');
  const time = formatTime(new Date(message.createdAt), lang);
  if (system) {
    return (
      <li className="flex justify-center">
        <p className="rounded-full bg-badge-bg px-3 py-1 text-center text-sm font-semibold text-badge-ink">{text}</p>
      </li>
    );
  }
  return (
    <li className={`flex ${own ? 'justify-end' : 'justify-start'}`}>
      <div className={`bubble ${own ? 'bubble-own' : 'bubble-other'}`}>
        {/* eigener name ist klar, er steht nur für vorleser da */}
        <p className={own ? 'sr-only' : 'text-sm font-semibold text-brand'}>{sender}</p>
        <p className="whitespace-pre-line">{text}</p>
        {message.blob && <BlobImage blob={message.blob} alt={t('chat.photoAlt')} />}
        <p className="bubble-time">{time}</p>
      </div>
    </li>
  );
}

// freie nachricht, für techniker und partner
export function ChatInput({ id, disabled, onSend }: { id: string; disabled: boolean; onSend: (text: string) => void }) {
  const { t } = useT();
  const [text, setText] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSend(text.trim());
    setText('');
  };
  return (
    <form className="flex items-end gap-2" onSubmit={submit}>
      <label htmlFor={id} className="sr-only">
        {t('chat.message')}
      </label>
      <textarea
        id={id}
        rows={1}
        className="field max-h-32 min-h-12 flex-1 resize-none !rounded-[1.5rem] py-3"
        placeholder={t('chat.placeholder')}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // enter sendet, umschalt+enter macht eine neue zeile
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
        }}
      />
      <button type="submit" className="btn btn-primary !size-12 !min-h-12 shrink-0 !rounded-full !p-0" aria-label={t('chat.send')} disabled={disabled || !text.trim()}>
        <Icon name="send" size={20} />
      </button>
    </form>
  );
}
