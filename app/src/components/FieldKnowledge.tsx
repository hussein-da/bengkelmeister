import { setSolutionAdopted } from '../db/store';
import { Chip, useConditionList } from './ui';
import { AudioPlayer } from './AudioMessage';
import type { FailedStepRecord, FeedbackRecord } from '../db/store';
import { useInstructions } from '../data/repo';
import { byCondition, byMachine, byRegion, solutions } from '../lib/fieldknowledge';
import type { FieldCount } from '../lib/fieldknowledge';
import { formatDate, formatNumber } from '../lib/format';
import { useMachines } from '../state/machines';
import { useT } from '../state/settings';
import { Icon } from './Icon';

function Counts({ id, title, rows, name }: { id: string; title: string; rows: FieldCount[]; name: (key: string) => string }) {
  const { t, lang } = useT();
  if (rows.length === 0) return null;
  return (
    <section className="card space-y-2" aria-labelledby={id}>
      <h3 id={id} className="font-bold">
        {title}
      </h3>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.key} className="border-t border-line pt-2">
            <p className="font-semibold">{name(r.key)}</p>
            <p>{t('field.counts', { reports: formatNumber(r.reports, lang), failed: formatNumber(r.failed, lang) })}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

// berichte und meldungen vom gerät nach maschine, region und bedingung, dazu die lokalen lösungen
export function FieldKnowledge({ feedback, failed }: { feedback: FeedbackRecord[]; failed: FailedStepRecord[] }) {
  const { t, tl, lang } = useT();
  const { items } = useInstructions();
  const { label, plantOf } = useMachines();
  // nur bedingungen, die wirklich gemeldet wurden
  const conditions = byCondition(feedback).filter((c) => c.reports > 0);
  const max = Math.max(1, ...conditions.map((c) => c.reports));
  const open = solutions(feedback);
  const conditionList = useConditionList();
  const guideTitle = (id: string) => {
    const ins = items.find((i) => i.id === id);
    return ins ? tl(ins.title) : id;
  };
  return (
    <>
      <p className="text-sm text-ink-soft">{t('field.note')}</p>
      <div className="grid gap-4 lg:grid-cols-3">
        <Counts id="by-machine" title={t('field.byMachine')} rows={byMachine(feedback, failed)} name={label} />
        <Counts
          id="by-region"
          title={t('field.byRegion')}
          rows={byRegion(feedback, failed, (id) => plantOf(id)?.region ?? t('field.unknownRegion'))}
          name={(key) => key}
        />
        {conditions.length > 0 && (
          <section className="card space-y-2" aria-labelledby="by-condition">
            <h3 id="by-condition" className="font-bold">
              {t('field.byCondition')}
            </h3>
            <ul className="space-y-2">
              {conditions.map((c) => (
                <li key={c.key}>
                  <p>{t('complete.conditions.' + c.key)}</p>
                  <p className="flex items-center gap-2">
                    <span className="h-4 rounded bg-brand" style={{ width: `${(c.reports / max) * 85}%`, minWidth: '0.25rem' }} />
                    <span className="shrink-0 font-semibold tabular-nums">{formatNumber(c.reports, lang)}</span>
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {/* lokale lösungen nur, wenn es welche gibt */}
      {open.length > 0 && (
        <section className="card space-y-3" aria-labelledby="check">
          <h2 id="check" className="text-lg font-bold">
            {t('field.checkTitle')}
          </h2>
          <p>{t('field.checkHint')}</p>
          <ul className="space-y-3">
            {open.map((f) => (
              <li key={f.id} className="grid gap-3 border-t border-line pt-3 lg:grid-cols-[1fr_auto] lg:items-center">
                <div className="space-y-1">
                  {f.solution && <p className="text-lg font-semibold">{f.solution}</p>}
                  {f.audio && <AudioPlayer blob={f.audio} label={t('audio.message')} />}
                  <p>
                    {label(f.machineId)} · {guideTitle(f.instructionId)}
                  </p>
                  <p className="text-ink-soft">
                    {/* ursache und bedingung können gleich heißen (spannungsschwankung), dann nur einmal */}
                    {[
                      ...new Set([
                        plantOf(f.machineId)?.region,
                        t('complete.causes.' + f.cause),
                        ...conditionList(f.conditions, f.conditionOther),
                        formatDate(new Date(f.createdAt), lang),
                      ]),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {f.adoptedAt && (
                    <p>
                      <Chip kind="checked" className="!whitespace-normal">{t('field.adopted', { date: formatDate(new Date(f.adoptedAt), lang) })}</Chip>
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  className={`btn ${f.adoptedAt ? '' : 'btn-primary'}`}
                  onClick={() => void setSolutionAdopted(f.id!, !f.adoptedAt).catch(() => undefined)}
                >
                  <Icon name={f.adoptedAt ? 'reset' : 'check'} />
                  {f.adoptedAt ? t('field.undo') : t('field.adopt')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
