import { useEffect, useState } from 'react';
import { Chip, PageTitle, Section } from '../components/ui';
import { Icon } from '../components/Icon';
import { FieldKnowledge } from '../components/FieldKnowledge';
import { canonicalMachineId } from '../data/machines';
import { DATA_EVENT, listFailedSteps, listFeedback } from '../db/store';
import { CAUSES } from '../db/store';
import type { FailedStepRecord, FeedbackRecord } from '../db/store';
import { useInstructions } from '../data/repo';
import { formatDate, formatNumber, formatPercent } from '../lib/format';
import { useDemo } from '../state/demo';
import { useMachines } from '../state/machines';
import { useFieldKpis } from '../state/kpis';
import { certifiedPeople } from '../state/certificate';
import { useCertifiedLevel } from '../state/learning';
import { useT } from '../state/settings';

// kennzahl-kachel: messwert aus den daten der app (oder „noch keine messung“), darunter das ziel des pilots.
// das ziel ist eine annahme aus der balanced scorecard (case study 4a) und steht neutral, nicht als erfolg
function StatTile({ id, label, value, basis, goal }: { id: string; label: string; value: string | null; basis?: string; goal: string }) {
  const { t } = useT();
  return (
    <section className="card space-y-1" aria-labelledby={id}>
      <h2 id={id} className="text-sm font-semibold text-ink-soft">
        {label}
      </h2>
      <p className={value === null ? 'text-lg font-semibold text-ink-soft' : 'text-4xl leading-tight font-bold'}>{value ?? t('dashboard.noValue')}</p>
      {basis && <p className="text-sm text-ink-soft">{basis}</p>}
      <p className="flex items-center gap-1 text-sm font-semibold">
        <Icon name="flag" size={16} />
        {goal}
      </p>
    </section>
  );
}

export function DashboardScreen() {
  const { t, tl, lang } = useT();
  const { items } = useInstructions();
  const live = useDemo().feedback;
  const { label: machineLabel, isOwn } = useMachines();
  const [feedback, setFeedback] = useState<FeedbackRecord[]>([]);
  const [failed, setFailed] = useState<FailedStepRecord[]>([]);

  useEffect(() => {
    let alive = true;
    const load = () => {
      // nur berichte zu maschinen des eigenen herstellers
      void listFeedback().then((f) => alive && setFeedback(f.filter((x) => isOwn(x.machineId))), () => undefined);
      void listFailedSteps().then((f) => alive && setFailed(f.filter((x) => isOwn(x.machineId))), () => undefined);
    };
    load();
    window.addEventListener(DATA_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(DATA_EVENT, load);
    };
  }, [isOwn]);

  // nur gemeldete ursachen aus feldberichten, keine szenariowerte
  const causes = CAUSES.map((c) => ({ cause: c, count: feedback.filter((f) => f.cause === c).length })).filter((c) => c.count > 0);
  const maxCause = Math.max(1, ...causes.map((c) => c.count));

  const guideTitle = (id: string) => {
    const ins = items.find((i) => i.id === id);
    return ins ? tl(ins.title) : id;
  };

  // meldungen je maschine und schritt zusammengefasst, ohne zeit und ohne person
  const reports = new Map<string, { machine: string; guide: string; step: number; count: number }>();
  for (const f of failed) {
    const ins = items.find((i) => i.id === f.instructionId);
    const machineId = canonicalMachineId(f.machineId);
    const key = `${machineId}:${f.instructionId}:${f.stepId}`;
    const row = reports.get(key) ?? {
      machine: machineLabel(machineId),
      guide: guideTitle(f.instructionId),
      step: (ins?.steps.findIndex((s) => s.id === f.stepId) ?? -1) + 1,
      count: 0,
    };
    reports.set(key, { ...row, count: row.count + 1 });
  }
  const kpis = useFieldKpis();
  const { certified: ownLevel } = useCertifiedLevel();
  const certified = certifiedPeople(ownLevel, '').length;
  const basis = kpis && kpis.closed > 0 ? t('dashboard.basis', { count: kpis.closed }) : undefined;
  const sortedCauses = [...causes].sort((a, b) => b.count - a.count);
  const hasDevice = feedback.length > 0 || failed.length > 0;

  return (
    <div className="space-y-6">
      <PageTitle hint={t('dashboard.measuredNote')}>{t('dashboard.title')}</PageTitle>

      {/* drei kennzahlen der balanced scorecard: gemessen auf diesem gerät, daneben das ziel des pilots */}
      <div className="grid gap-3 lg:grid-cols-3">
        <StatTile id="k1" label={t('dashboard.firstFix')} value={kpis?.firstFix != null ? formatPercent(kpis.firstFix, lang) : null} basis={basis} goal={t('dashboard.goalFirstFix')} />
        <StatTile id="k2" label={t('dashboard.downtime')} value={kpis?.mttrHours != null ? t('dashboard.hours', { value: formatNumber(Math.round(kpis.mttrHours * 10) / 10, lang) }) : null} basis={basis} goal={t('dashboard.goalMttr')} />
        <StatTile id="k3" label={t('dashboard.certified')} value={formatNumber(certified, lang)} goal={t('dashboard.goalCertified')} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-3" aria-labelledby="fk">
          <h2 id="fk" className="font-bold">
            {t('dashboard.causes')}
          </h2>
          {sortedCauses.length === 0 && <p className="text-ink-soft">{t('field.none')}</p>}
          <ul className="space-y-2">
            {sortedCauses.map((c) => (
              <li key={c.cause} className="grid grid-cols-[minmax(0,9.5rem)_1fr] items-center gap-3" title={`${t('complete.causes.' + c.cause)}: ${formatNumber(c.count, lang)}`}>
                <span className="text-sm hyphens-auto">{t('complete.causes.' + c.cause)}</span>
                <span className="flex items-center gap-2">
                  <span className="h-3 rounded-r-[4px] bg-brand" style={{ width: `${(c.count / maxCause) * 82}%`, minWidth: '0.5rem' }} />
                  <span className="tabular shrink-0 text-sm font-semibold">{formatNumber(c.count, lang)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card space-y-3" aria-labelledby="live-h">
          <h2 id="live-h" className="flex items-center gap-2 font-bold">
            <span className="rec-dot" aria-hidden="true" />
            {t('demo.dash.live')}
          </h2>
          {live.length === 0 ? (
            <p className="text-ink-soft">{t('demo.dash.empty')}</p>
          ) : (
            <ul className="space-y-2">
              {[...live].reverse().map((f, i) => (
                <li key={f.id} className={`rounded-[var(--radius)] border p-3 ${i === 0 ? 'border-ok bg-ok-soft' : 'border-line'}`}>
                  <p className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
                    {i === 0 && <Chip kind="new">{t('demo.dash.fresh')}</Chip>}
                    {f.errorCode} · {t('complete.causes.' + f.cause)} · {formatDate(new Date(f.at), lang)}
                  </p>
                  {f.solution && <p className="font-semibold">{f.solution}</p>}
                </li>
              ))}
            </ul>
          )}
          <h3 className="pt-1 font-semibold">{t('dashboard.failedSteps', { count: failed.length })}</h3>
          {reports.size > 0 ? (
            <ul className="space-y-1">
              {[...reports].map(([key, r]) => (
                <li key={key} className="text-sm">
                  {t('dashboard.failedRow', { machine: r.machine, guide: r.guide, step: r.step, count: r.count })}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-soft">{t('dashboard.failedNote')}</p>
          )}
        </section>
      </div>

      {/* auswertung dieses geräts nur, wenn es etwas zu zeigen gibt: keine leeren kästen */}
      {hasDevice ? (
        <Section title={`${t('field.title')} · ${t('dashboard.fromDevice')}`}>
          <FieldKnowledge feedback={feedback} failed={failed} />
        </Section>
      ) : (
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <Icon name="info" size={18} />
          {t('dashboard.noLocal')}
        </p>
      )}
    </div>
  );
}
