import { useEffect, useRef, useState } from 'react';
import { AcceptanceBadge, AcceptanceDetails, AcceptanceRow, Waiting, useAcceptanceInfo, useNoteText } from '../components/AcceptanceParts';
import { Icon } from '../components/Icon';
import { Chip, Disclosure, EmptyState, Notice, PageTitle, Section, Skeleton } from '../components/ui';
import { acceptRepair, rejectRepair, requestCorrection } from '../db/store';
import { isClosed, isOverdue } from '../lib/acceptance';
import type { Acceptance, CorrectionNote } from '../lib/acceptance';
import { showToast } from '../lib/toast';
import { navigate } from '../router';
import { useAcceptances, useEnsurePartnerDemo } from '../state/acceptances';
import { useMinuteClock } from '../state/clock';
import { useT } from '../state/settings';

// warteschlange des meisters, älteste anfrage zuerst. ein tipp auf die zeile öffnet die prüfung
export function MasterAcceptances() {
  const { t } = useT();
  useEnsurePartnerDemo();
  const all = useAcceptances();
  const queue = all?.filter((a) => a.status === 'submitted').sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''));
  const others = all?.filter((a) => a.status === 'correction' || isClosed(a));
  const row = (a: Acceptance) => <AcceptanceRow key={a.id} acceptance={a} todo={a.status === 'submitted'} onOpen={() => navigate(`/master/acceptance/${a.id}`)} />;

  return (
    <div className="space-y-6">
      <PageTitle hint={t('accept.masterIntroShort')}>{t('nav.acceptances')}</PageTitle>
      {all === null && <Skeleton lines={2} />}
      {queue?.length === 0 && <EmptyState icon="check">{t('accept.queueEmpty')}</EmptyState>}
      {queue && queue.length > 0 && (
        <Section title={t('accept.todo')}>
          <ul className="list">{queue.map(row)}</ul>
        </Section>
      )}
      {others && others.length > 0 && (
        // schon beantwortet: zugeklappt, erst ein Tipp zeigt die Liste
        <Disclosure icon="history" summary={`${t('accept.others')} · ${others.length}`}>
          <ul className="list">{others.map(row)}</ul>
        </Disclosure>
      )}
    </div>
  );
}

const sameNote = (a: CorrectionNote, b: CorrectionNote) => a.key === b.key && a.step === b.step;

// entscheidung des meisters: annehmen, um ergänzung bitten oder die arbeit wiederholen lassen
function Decision({ acceptance: a, steps }: { acceptance: Acceptance; steps: number }) {
  const { t } = useT();
  const noteText = useNoteText();
  const [mode, setMode] = useState<'correct' | 'reject' | null>(null);
  const [picked, setPicked] = useState<CorrectionNote[]>([]);
  const [free, setFree] = useState('');
  const [needReason, setNeedReason] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const formRef = useRef<HTMLElement>(null);
  // nach der wahl von rückfrage oder wiederholen steht das formular im bild
  useEffect(() => {
    if (mode) formRef.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [mode]);

  const run = async (action: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await action();
      showToast(t('toast.decided'));
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
    }
  };
  // vorlagen nennen, was fehlt, und sind in jeder sprache lesbar
  const perStep = (key: 'photo' | 'redoStep') => Array.from({ length: steps }, (_, step): CorrectionNote => ({ key, step }));
  const templates: CorrectionNote[] =
    mode === 'reject'
      ? [...perStep('redoStep'), { key: 'redoPart' }, { key: 'redoMeasure' }]
      : [...perStep('photo'), { key: 'measurement' }, { key: 'part' }, { key: 'k3' }];
  const open = (next: 'correct' | 'reject' | null) => {
    setMode(next);
    setPicked([]);
    setFree('');
    setNeedReason(false);
  };
  const toggle = (n: CorrectionNote) => {
    setPicked((list) => (list.some((x) => sameNote(x, n)) ? list.filter((x) => !sameNote(x, n)) : [...list, n]));
    setNeedReason(false);
  };
  const send = () => {
    const notes: CorrectionNote[] = [...picked, ...(free.trim() ? [{ key: 'free' as const, text: free.trim() }] : [])];
    if (notes.length === 0) setNeedReason(true);
    else void run(() => (mode === 'reject' ? rejectRepair(a.id, notes) : requestCorrection(a.id, notes)));
  };

  const bar = 'guide-nav sticky -bottom-6 -mx-4 mt-auto -mb-6 space-y-2 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]';

  // ohne auswahl: annehmen ist die hauptaktion, rückfrage und wiederholen stehen gleichwertig daneben
  if (mode === null)
    return (
      <div className={bar} role="group" aria-label={t('accept.decide')}>
        {failed && <Notice tone="warn">{t('common.error')}</Notice>}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn" onClick={() => open('correct')}>
            <Icon name="plus" />
            {t('accept.correctShort')}
          </button>
          <button type="button" className="btn" onClick={() => open('reject')}>
            <Icon name="reset" />
            {t('accept.rejectShort')}
          </button>
        </div>
        <button type="button" className="btn btn-ok btn-lg w-full" onClick={() => void run(() => acceptRepair(a.id))}>
          <Icon name="check" />
          {t('accept.accept')}
        </button>
      </div>
    );

  return (
    <>
      <section className="card space-y-3" aria-labelledby="decide-h" ref={formRef}>
        <h2 id="decide-h" className="font-bold">
          {t(mode === 'reject' ? 'accept.reject' : 'accept.correct')}
        </h2>
        <p className="text-sm text-ink-soft">{t(mode === 'reject' ? 'accept.rejectHint' : 'accept.correctHint')}</p>
        <div role="group" aria-label={t('accept.reasons')} className="grid gap-2">
          {templates.map((n) => {
            const on = picked.some((x) => sameNote(x, n));
            return (
              <button key={`${n.key}${n.step ?? ''}`} type="button" role="checkbox" aria-checked={on} className="pick !min-h-12 !py-2" onClick={() => toggle(n)}>
                <Icon name={on ? 'checkCircle' : 'plus'} size={20} />
                <span className="flex-1">{noteText(n)}</span>
              </button>
            );
          })}
        </div>
        <div>
          <label htmlFor="a-free" className="mb-1 block text-sm font-semibold">
            {t('accept.freeNote')}
          </label>
          <textarea
            id="a-free"
            className="field min-h-20"
            value={free}
            placeholder={t('accept.freePlaceholder')}
            onChange={(e) => {
              setFree(e.target.value);
              setNeedReason(false);
            }}
          />
        </div>
      </section>
      <div className={bar}>
        {needReason && (
          <p role="alert" className="alert-text">
            {t('accept.reasonRequired')}
          </p>
        )}
        {failed && <Notice tone="warn">{t('common.error')}</Notice>}
        <div className="grid grid-cols-[auto_1fr] gap-2">
          <button type="button" className="btn" onClick={() => open(null)}>
            {t('common.cancel')}
          </button>
          <button type="button" className={`btn ${mode === 'reject' ? 'btn-danger' : 'btn-primary'}`} onClick={send}>
            <Icon name="send" />
            {t(mode === 'reject' ? 'accept.sendReject' : 'accept.sendCorrection')}
          </button>
        </div>
      </div>
    </>
  );
}

export function MasterAcceptance({ id }: { id: string }) {
  const { t } = useT();
  const now = useMinuteClock();
  const all = useAcceptances();
  const info = useAcceptanceInfo();
  const a = all?.find((x) => x.id === id);
  // vor der anfrage des partners gibt es für den meister nichts zu prüfen
  if (!a || a.status === 'open') return all === null ? <Skeleton lines={3} /> : <Notice tone="warn">{t('accept.unknown')}</Notice>;
  const x = info(a);
  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-start gap-1">
        <button type="button" className="icon-btn -ml-3" aria-label={t('common.back')} onClick={() => navigate('/master/acceptances')}>
          <Icon name="back" />
        </button>
        <div className="min-w-0 flex-1 pt-1">
          <PageTitle hint={[x.machine, x.plant].filter(Boolean).join(' · ')}>{x.title}</PageTitle>
        </div>
      </div>
      <p className="flex flex-wrap items-center gap-1">
        <AcceptanceBadge acceptance={a} />
        {x.partnerName && <Chip icon="workshop">{x.partnerName}</Chip>}
        {a.status === 'submitted' && a.submittedAt && (
          <span className="text-sm text-ink-soft">
            <Waiting since={a.submittedAt} />
          </span>
        )}
      </p>
      {isOverdue(a, now) && <Notice tone="warn">{t('accept.overdue')}</Notice>}
      {a.status === 'accepted' && <Notice tone="ok">{t('accept.accepted')}</Notice>}
      {a.status === 'rejected' && <Notice>{t('accept.rejected')}</Notice>}
      {a.status === 'correction' && <Notice>{t('accept.atPartner')}</Notice>}
      <AcceptanceDetails acceptance={a} />
      {a.status === 'submitted' && <Decision acceptance={a} steps={x.ins?.steps.length ?? 0} />}
    </div>
  );
}
