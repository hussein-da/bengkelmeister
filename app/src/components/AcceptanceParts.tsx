import { useEffect, useState } from 'react';
import { AudioPlayer } from './AudioMessage';
import { Chip, Disclosure, useConditionList } from './ui';
import type { ChipKind } from './ui';
import { partnerById } from '../data/partners';
import { useInstructions } from '../data/repo';
import { DATA_EVENT, listFeedback, listProofs } from '../db/store';
import type { FeedbackRecord, ProofRecord } from '../db/store';
import type { Acceptance, AcceptanceStatus, CorrectionNote, Measurement } from '../lib/acceptance';
import { isOverdue, lastCorrection, minutesSince } from '../lib/acceptance';
import { formatDate, formatTime } from '../lib/format';
import { useMachines } from '../state/machines';
import { useMinuteClock } from '../state/clock';
import { useT } from '../state/settings';
import { BlobImage } from './BlobImage';
import { Icon } from './Icon';
import type { IconName } from './Icon';

// titel der aufgabe, maschine, werk und partner einer abnahme
export function useAcceptanceInfo() {
  const { tl } = useT();
  const { items } = useInstructions();
  const machines = useMachines();
  return (a: Acceptance) => {
    const ins = items.find((i) => i.id === a.instructionId);
    const plant = machines.plantOf(a.machineId);
    const partner = partnerById(a.submission?.partnerId) ?? machines.partnerOf(a.machineId);
    return {
      ins,
      title: ins ? tl(ins.title) : a.instructionId,
      machine: machines.label(a.machineId),
      plant: plant ? `${tl(plant.name)}, ${plant.region}` : '',
      partner,
      partnerName: partner ? tl(partner.name) : '',
      loading: machines.loading,
    };
  };
}

export function useDateTime() {
  const { lang } = useT();
  return (iso: string) => {
    const at = new Date(iso);
    return `${formatDate(at, lang)}, ${formatTime(at, lang)}`;
  };
}

// status als chip: farbe nur, wo sie etwas bedeutet (angenommen grün, wiederholen rot)
const BADGE: Record<AcceptanceStatus, { kind: ChipKind; icon: IconName }> = {
  open: { kind: 'neutral', icon: 'list' },
  submitted: { kind: 'neutral', icon: 'expert' },
  correction: { kind: 'draft', icon: 'history' },
  accepted: { kind: 'valid', icon: 'check' },
  rejected: { kind: 'withdrawn', icon: 'reset' },
};

export function AcceptanceBadge({ acceptance }: { acceptance: Acceptance }) {
  const { t } = useT();
  const b = BADGE[acceptance.status];
  return (
    <Chip kind={b.kind} icon={b.icon}>
      {t(`accept.status.${acceptance.status}`)}
    </Chip>
  );
}

// eine kontrolle als zeile: der ganze eintrag öffnet sie. todo hebt hervor, was diese rolle jetzt tun muss
export function AcceptanceRow({ acceptance: a, todo, onOpen, showWorkshop = false }: { acceptance: Acceptance; todo: boolean; onOpen: () => void; showWorkshop?: boolean }) {
  const { t } = useT();
  const x = useAcceptanceInfo()(a);
  const noteText = useNoteText();
  const { lang } = useT();
  const overdue = isOverdue(a, useMinuteClock());
  // was der Meister angefordert hat, damit sich gleich benannte Kontrollen unterscheiden lassen
  const asked = a.status === 'correction' ? lastCorrection(a)?.notes?.map(noteText).join(' · ') : undefined;
  const icon: IconName = overdue ? 'warn' : a.status === 'accepted' ? 'check' : a.status === 'rejected' ? 'reset' : todo ? 'list' : 'history';
  const tile = overdue ? '!bg-safety !text-safety-ink' : todo ? '!bg-brand !text-brand-ink' : a.status === 'accepted' ? '!bg-ok-soft !text-ok-strong' : '';
  return (
    <li>
      <button type="button" className="row-link" onClick={onOpen}>
        <span className={`icon-tile ${tile}`}>
          <Icon name={icon} size={22} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="row-title font-semibold leading-snug">{x.title}</span>
          {showWorkshop && x.partnerName && <span className="text-sm font-semibold text-ink-soft">{x.partnerName}</span>}
          <span className="text-sm text-ink-soft">{[x.machine, x.plant].filter(Boolean).join(' · ')}</span>
          <span className="text-sm text-ink-soft">{t('accept.repairOn', { date: formatDate(new Date(a.createdAt), lang) })}</span>
          {asked && <span className="text-sm font-semibold">{asked}</span>}
          <span className="flex flex-wrap items-center gap-1">
            <AcceptanceBadge acceptance={a} />
            {overdue && <Chip kind="redLine">{t('accept.overdueShort')}</Chip>}
            {a.status === 'submitted' && a.submittedAt && (
              <span className="text-sm text-ink-soft">
                <Waiting since={a.submittedAt} />
              </span>
            )}
          </span>
        </span>
        <Icon name="forward" size={20} />
      </button>
    </li>
  );
}

// zeit seit eingang beim meister
export function Waiting({ since }: { since: string }) {
  const { t } = useT();
  const minutes = minutesSince(since, useMinuteClock());
  return <>{t('accept.waiting', { hours: Math.floor(minutes / 60), minutes: minutes % 60 })}</>;
}

export function useNoteText() {
  const { t } = useT();
  return (n: CorrectionNote) => (n.key === 'free' ? (n.text ?? '') : t(`accept.notes.${n.key}`, { step: (n.step ?? 0) + 1 }));
}

export function useMeasureName() {
  const { t } = useT();
  return (m: Measurement) => (m.key === 'custom' ? (m.label ?? '') : t(`accept.measures.${m.key}`));
}

// nachweise und feldbericht der reparatursitzung, angaben des partners und verlauf
export function AcceptanceDetails({ acceptance: a }: { acceptance: Acceptance }) {
  const { t, tl } = useT();
  const dateTime = useDateTime();
  const noteText = useNoteText();
  const measureName = useMeasureName();
  const { ins } = useAcceptanceInfo()(a);
  const [proofs, setProofs] = useState<ProofRecord[] | null>(null);
  const [report, setReport] = useState<FeedbackRecord | undefined>();
  const conditionList = useConditionList();

  useEffect(() => {
    let alive = true;
    const load = () =>
      void Promise.all([listProofs(a.id), listFeedback()]).then(
        ([p, f]) => {
          if (!alive) return;
          setProofs(p.sort((x, y) => x.createdAt.localeCompare(y.createdAt)));
          setReport(f.find((x) => x.sessionId === a.id));
        },
        () => alive && setProofs([]),
      );
    load();
    window.addEventListener(DATA_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(DATA_EVENT, load);
    };
  }, [a.id]);

  const stepName = (stepId: string) => {
    const i = ins?.steps.findIndex((s) => s.id === stepId) ?? -1;
    return i >= 0 && ins ? t('accept.step', { n: i + 1, title: tl(ins.steps[i].title) }) : stepId;
  };

  return (
    <div className="space-y-5">
      {/* zuerst die angaben des partners: das prüft der meister als erstes */}
      {a.submission && (
        <section className="card space-y-2" aria-labelledby="sub-h">
          <h2 id="sub-h" className="font-bold">
            {t('accept.submission')}
          </h2>
          <dl className="divide-y divide-line">
            {a.submission.measurements.map((m, i) => (
              <div key={i} className="flex items-baseline justify-between gap-3 py-2">
                <dt className="text-ink-soft">{measureName(m)}</dt>
                <dd className="tabular font-semibold">
                  {m.value} {m.unit}
                </dd>
              </div>
            ))}
            <div className="flex items-baseline justify-between gap-3 py-2">
              <dt className="text-ink-soft">{t('accept.partsShort')}</dt>
              <dd className="text-end font-semibold">{a.submission.parts.join(', ')}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 py-2">
              <dt className="text-ink-soft">{t('accept.k3')}</dt>
              <dd className="font-semibold">{a.submission.k3LicenceNumber}</dd>
            </div>
          </dl>
        </section>
      )}

      <section className="space-y-2" aria-labelledby="proofs-h">
        <h2 id="proofs-h" className="eyebrow">
          {t('accept.proofs', { count: proofs?.length ?? 0 })}
        </h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {proofs?.map((p) => (
            <li key={p.key} className="overflow-hidden rounded-[var(--radius)] border border-line bg-surface shadow-[var(--shadow-xs)]">
              {p.blob ? (
                <BlobImage blob={p.blob} alt={stepName(p.stepId)} className="aspect-[4/3] w-full bg-canvas object-cover" />
              ) : (
                <div className="grid aspect-[4/3] place-items-center bg-ok-soft text-ok-strong" aria-hidden="true">
                  <Icon name={p.kind === 'signoff' ? 'sign' : 'camera'} size={32} />
                </div>
              )}
              <div className="space-y-0.5 p-2 text-sm">
                <p className="font-semibold leading-snug">{stepName(p.stepId)}</p>
                <p className="text-ink-soft">
                  {p.kind === 'signoff' ? t('accept.signoff', { name: p.signedBy }) : p.deviceNumber ? t('accept.devicePhoto', { device: p.deviceNumber }) : t('accept.photo')}
                </p>
                <p className="tabular text-ink-soft">
                  {dateTime(p.createdAt)}
                  {p.addedLater ? ` · ${t('accept.added')}` : ''}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {report && (
        <section className="card space-y-1" aria-labelledby="report-h">
          <h2 id="report-h" className="font-bold">
            {t('complete.title')}
          </h2>
          <p>{t('log.cause', { cause: t('complete.causes.' + report.cause) })}</p>
          {report.conditions && report.conditions.length > 0 && (
            <p>{t('log.conditions', { list: conditionList(report.conditions, report.conditionOther).join(', ') })}</p>
          )}
          {report.solution && <p>{t('log.solution', { text: report.solution })}</p>}
          {report.audio && (
            <div className="space-y-1 pt-1">
              <p className="flex items-center gap-2 font-semibold">
                <Icon name="mic" size={20} />
                {t('audio.message')}
              </p>
              <AudioPlayer blob={report.audio} label={t('audio.message')} />
            </div>
          )}
        </section>
      )}

      {a.history.length > 0 && (
        <Disclosure plain icon="history" summary={`${t('accept.history')} (${a.history.length})`}>
          <ol className="space-y-2">
            {a.history.map((h, i) => (
              <li key={i}>
                <p className="font-semibold">
                  {t(`accept.actions.${h.action}`)} · <span className="tabular font-normal text-ink-soft">{dateTime(h.at)}</span>
                </p>
                {h.notes && (
                  <ul className="list-disc pl-6">
                    {h.notes.map((n, k) => (
                      <li key={k}>{noteText(n)}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </Disclosure>
      )}
    </div>
  );
}
