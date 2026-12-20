import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { EmptyArt, hasArt } from './icons/EmptyArt';
import type { IconName } from './Icon';
import type { ReviewStatus } from '../lib/instruction';
import type { CompletionStatus } from '../lib/proof';
import { useT } from '../state/settings';

// seitentitel: kurz (höchstens sechs wörter), darunter höchstens ein satz. eyebrow sagt, wo man ist
// compact: ohne eigenen Abstand nach unten, für Seiten, deren Inhalt schon mit gap-6 folgt (Übersichten)
export function PageTitle({ children, hint, eyebrow, action, compact = false }: { children: ReactNode; hint?: ReactNode; eyebrow?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={`${compact ? '' : 'mb-4 '}flex items-start gap-3`}>
      <div className="min-w-0 flex-1">
        {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
        <h1 className="text-2xl leading-tight font-bold">{children}</h1>
        {hint && <p className="mt-1 text-ink-soft">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

export function BackButton({ onClick, label }: { onClick: () => void; label?: string }) {
  const { t } = useT();
  return (
    <button type="button" className="btn" onClick={onClick}>
      <Icon name="back" />
      {label ?? t('common.back')}
    </button>
  );
}

// kleiner zurück-link über dem titel: zeigt, wohin es zurückgeht
export function BackLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="btn btn-ghost -ml-3 mb-1 !px-3" onClick={onClick}>
      <Icon name="back" size={20} />
      <span className="truncate">{children}</span>
    </button>
  );
}

export function IconLabel({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <>
      <Icon name={icon} />
      <span>{children}</span>
    </>
  );
}

const NOTICE: Record<'info' | 'ok' | 'warn' | 'danger', { cls: string; icon: IconName }> = {
  info: { cls: '', icon: 'info' },
  ok: { cls: 'banner-ok', icon: 'checkCircle' },
  warn: { cls: 'banner-warn', icon: 'warn' },
  danger: { cls: 'banner-danger', icon: 'danger' },
};

// rückmeldung als banner: symbol und farbe nach bedeutung, nie farbe allein
export function Notice({ children, tone = 'info', icon }: { children: ReactNode; tone?: 'info' | 'ok' | 'warn' | 'danger'; icon?: IconName }) {
  const n = NOTICE[tone];
  return (
    <div role="status" className={`banner ${n.cls}`}>
      <Icon name={icon ?? n.icon} size={22} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

// ausklappbereich für erklärungen und seltene details, mit tastatur und screenreader bedienbar
export function Disclosure({ summary, icon, children, plain = false, open, className = '' }: { summary: ReactNode; icon?: IconName; children: ReactNode; plain?: boolean; open?: boolean; className?: string }) {
  return (
    <details className={`disclosure ${plain ? 'disclosure-plain' : ''} ${className}`} open={open}>
      <summary>
        {icon &&
          (plain ? (
            <Icon name={icon} size={20} />
          ) : (
            <span className="icon-tile">
              <Icon name={icon} size={22} />
            </span>
          ))}
        <span className="min-w-0">{summary}</span>
        <Icon name="down" size={18} className="chev" />
      </summary>
      <div className="disclosure-body">{children}</div>
    </details>
  );
}

// leerzustand: symbol, ein satz, höchstens eine aktion
export function EmptyState({ icon = 'inbox', children, action }: { icon?: IconName; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {hasArt(icon) ? <EmptyArt name={icon} /> : <Icon name={icon} size={32} />}
      <p>{children}</p>
      {action}
    </div>
  );
}

// platzhalter beim laden statt drehendem kreis
export function Skeleton({ lines = 3 }: { lines?: number }) {
  const { t } = useT();
  return (
    <div className="space-y-3" role="status" aria-label={t('common.loading')}>
      <div className="skeleton h-8 w-2/3" />
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton h-16 w-full" />
      ))}
    </div>
  );
}

// abschnitt mit kleiner überschrift
export function Section({ title, children, action, id }: { title: ReactNode; children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <section className="space-y-2" aria-labelledby={id}>
      {/* der chip rechts rutscht bei schmalen bildschirmen unter die überschrift, statt sie zu zerreißen */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h2 id={id} className="eyebrow min-w-0 flex-[1_1_12rem]">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

// jede badge-art hat einen festen stil und ein festes icon (index.css, .chip-*). farbe nur bei kategorien und status mit bedeutung
export type ChipKind =
  | 'catA'
  | 'catB'
  | 'catC'
  | 'level'
  | 'remote'
  | 'redLine'
  | 'new'
  | 'checked'
  | 'offline'
  | 'draft'
  | 'translation'
  | 'valid'
  | 'expired'
  | 'withdrawn'
  | 'progress'
  | 'free'
  | 'blocked'
  | 'neutral';

const CHIP: Record<ChipKind, { cls: string; icon?: IconName }> = {
  catA: { cls: 'chip-cat-a' },
  catB: { cls: 'chip-cat-b' },
  catC: { cls: 'chip-cat-c' },
  level: { cls: 'chip-level' },
  remote: { cls: 'chip-remote', icon: 'video' },
  redLine: { cls: 'chip-danger', icon: 'warn' },
  new: { cls: 'chip-brand', icon: 'record' },
  checked: { cls: 'chip-ok', icon: 'check' },
  offline: { cls: '', icon: 'cloud' },
  draft: { cls: 'chip-draft' },
  translation: { cls: '', icon: 'translate' },
  valid: { cls: 'chip-ok', icon: 'check' },
  expired: { cls: 'chip-bad', icon: 'x' },
  withdrawn: { cls: 'chip-bad', icon: 'ban' },
  progress: { cls: 'chip-learn' },
  free: { cls: 'chip-brand-soft', icon: 'calendar' },
  blocked: { cls: '', icon: 'lock' },
  neutral: { cls: '' },
};

export function Chip({ kind = 'neutral', icon, children, className = '' }: { kind?: ChipKind; icon?: IconName; children: ReactNode; className?: string }) {
  const style = CHIP[kind];
  const name = icon ?? style.icon;
  return (
    <span className={`chip ${style.cls} ${className}`}>
      {name && <Icon name={name} size={16} />}
      <span>{children}</span>
    </span>
  );
}

// kleines abzeichen in der stufenfarbe, zum beispiel vor der überschrift einer lernstufe
export function LevelMark({ level }: { level: number }) {
  return (
    <span className={`level-mark ${levelClass(level)}`} aria-hidden="true">
      <Icon name="level" size={14} />
    </span>
  );
}

// erledigt oder offen: grüner gefüllter kreis mit häkchen oder leerer grauer kreis, dazu immer das wort
export function TaskState({ done, children }: { done: boolean; children: ReactNode }) {
  return (
    <span className="task-state" data-done={done}>
      <span className="task-mark" data-done={done} aria-hidden="true">
        {done && <Icon name="check" size={12} strokeWidth={3.5} />}
      </span>
      <span>{children}</span>
    </span>
  );
}

// stufe als chip: eigene farbe je stufe (bronze, silber, gold), abzeichen mit band, die zahl steht immer dabei
export const levelClass = (level: number): string => `level-${Math.min(3, Math.max(1, Math.round(level)))}`;

export function LevelChip({ level, children }: { level: number; children: ReactNode }) {
  return (
    <span className={`chip chip-level ${levelClass(level)}`}>
      <Icon name="level" size={16} />
      <span>{children}</span>
    </span>
  );
}

// prüfstatus einer anleitung: geprüft grün mit häkchen, entwurf gestrichelt, community neutral
export function ReviewChip({ review }: { review: ReviewStatus }) {
  const { t } = useT();
  const label = t(`guide.review.${review}`);
  if (review === 'manufacturer_checked') return <Chip kind="checked">{label}</Chip>;
  if (review === 'draft') return <Chip kind="draft">{label}</Chip>;
  return <Chip icon="users">{label}</Chip>;
}

// stand einer reparatur: erledigt grün, alles andere neutral mit icon
export function StatusChip({ status }: { status: CompletionStatus }) {
  const { t } = useT();
  const label = t(`status.${status}`);
  if (status === 'done' || status === 'accepted') return <Chip kind="checked">{label}</Chip>;
  return <Chip icon={status === 'rejected' ? 'reset' : 'history'}>{label}</Chip>;
}

// bedingungen aus dem feldbericht als text, „sonstiges“ mit dem freitext des technikers
export function useConditionList() {
  const { t } = useT();
  return (conditions: readonly string[] | undefined, other?: string): string[] =>
    (conditions ?? []).map((c) => (c === 'other' && other ? `${t('complete.conditions.other')}: ${other}` : t('complete.conditions.' + c)));
}
