import { useEffect, useState } from 'react';
import { AcceptanceRow } from '../components/AcceptanceParts';
import { useCertificate } from '../components/Certificate';
import { Icon } from '../components/Icon';
import type { IconName } from '../components/Icon';
import { KpiGrid, KpiTile } from '../components/Kpi';
import { MachineThumb } from '../components/MachineThumb';
import { PartnerPicker } from '../components/PartnerPicker';
import { RequestRow } from '../components/RequestRow';
import { StatusBadge, useDay } from '../components/Seal';
import { Chip, EmptyState, PageTitle, Section, Skeleton } from '../components/ui';
import { useInstructions } from '../data/repo';
import { EXPERTS } from '../data/mock';
import { MODULES } from '../data/modules';
import { PARTNERS } from '../data/partners';
import { plantById } from '../data/plants';
import { listCompletions } from '../db/store';
import { formatDate, formatNumber, formatPercent, formatTime, formatWeekdayDate } from '../lib/format';
import { isOverdue } from '../lib/acceptance';
import { masterQueue, ownRepairs, sealCount, toRecord, upcomingCalls, warrantyDue } from '../lib/overview';
import type { SealStatus } from '../lib/seal';
import { ZONE_DE, zoneLabel } from '../lib/time';
import { navigate } from '../router';
import { ALL_PARTNERS, sealOf, sealPartnerId, setSealPartner, useAcceptances, useEnsurePartnerDemo, usePartnerFilter } from '../state/acceptances';
import { useMasterCalendar } from '../state/calls';
import { useTopicLabel } from '../state/help';
import { certifiedPeople } from '../state/certificate';
import { stageStatus } from '../lib/learning';
import type { Level } from '../lib/types';
import { useCertifiedLevel, useLearning } from '../state/learning';
import { useFieldKpis } from '../state/kpis';
import { useMachines } from '../state/machines';
import { usePartnerWork } from '../state/partnerData';
import { useMinuteClock } from '../state/clock';
import { useSettings, useT } from '../state/settings';

// die eine Hauptaktion im Daumenbereich, wie in jeder Anleitung
const MAIN = 'guide-nav sticky -bottom-6 -mx-4 mt-auto -mb-6 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]';

// die wichtigste Aufgabe als große Karte, wie „Maschine scannen“ beim Techniker
function HeroCard({ icon, title, hint, onOpen }: { icon: IconName; title: string; hint?: string; onOpen: () => void }) {
  return (
    <button type="button" className="hero hero-compact" onClick={onOpen}>
      <span className="hero-icon">
        <Icon name={icon} size={36} />
      </span>
      <span className="mt-auto flex flex-col gap-1 pr-10">
        <span className="text-2xl leading-tight font-bold">{title}</span>
        {hint && <span className="text-[0.9375rem] opacity-90">{hint}</span>}
      </span>
      <Icon name="arrow" size={28} className="hero-arrow" />
    </button>
  );
}

// ---- Techniker: vier Kacheln unter „Maschine scannen“ ----

export function TechnicianTiles() {
  const { t, lang } = useT();
  const day = useDay();
  const { items } = useInstructions();
  const { learning } = useLearning();
  const { certified } = useCertifiedLevel();
  const cert = useCertificate(certified, '');
  const [repairs, setRepairs] = useState<{ count: number; last?: string } | null>(null);
  useEffect(() => {
    void listCompletions().then(
      (c) => {
        const own = ownRepairs(c);
        setRepairs({ count: own.length, last: own[0]?.createdAt });
      },
      () => setRepairs({ count: 0 }),
    );
  }, []);
  const passed = MODULES.filter((m) => learning.modules[m.id]?.passedAt).length;
  const bad = cert.status !== 'valid';
  // wie im lernpfad: zählt, was für die nächste stufe fehlt. ab stufe 3 alle module
  const nextLevel = certified < 3 ? ((certified + 1) as Level) : null;
  const stage = nextLevel ? stageStatus(learning, MODULES, nextLevel) : null;
  return (
    <Section title={t('overview.title')}>
      <KpiGrid label={t('overview.group')}>
        <KpiTile icon="book" label={t('home.guides')} value={formatNumber(items.length, lang)} hint={t('overview.guidesHint')} onOpen={() => navigate('/guides')} />
        <KpiTile
          icon="history"
          label={t('home.repairs')}
          value={repairs ? formatNumber(repairs.count, lang) : '–'}
          hint={repairs ? (repairs.last ? t('overview.repairsLast', { date: formatDate(new Date(repairs.last), lang) }) : t('overview.repairsNone')) : undefined}
          onOpen={() => navigate('/repairs')}
        />
        <KpiTile
          icon="learn"
          area="learn"
          label={t('overview.learning')}
          value={t('overview.learningValue', stage ? { done: stage.done, total: stage.total } : { done: passed, total: MODULES.length })}
          hint={nextLevel ? t('overview.stageHint', { level: nextLevel }) : t('overview.learningHint')}
          onOpen={() => navigate('/learn')}
        />
        <KpiTile
          icon="badge"
          area="cert"
          label={t('overview.certificate')}
          value={t('overview.tech_stage', { level: certified })}
          hint={cert.status === 'valid' ? t('passport.validUntil', { date: day(cert.validUntil) }) : t(`seal.status.${cert.status}`)}
          tone={bad ? 'attention' : 'ok'}
          onOpen={() => navigate('/passport')}
        />
      </KpiGrid>
    </Section>
  );
}

// ---- Partner ----

function PartnerOverview() {
  const { t, tl } = useT();
  const [filter, setFilter] = usePartnerFilter();
  useEnsurePartnerDemo();
  const all = useAcceptances();
  const scope = PARTNERS.filter((p) => filter === ALL_PARTNERS || p.id === filter);
  // dieselbe Rechnung wie in den Listen der Anfragen und Kontrollen
  const { ready, work } = usePartnerWork(filter);
  const seals = scope.map((p) => ({ partner: p, state: sealOf(p, all ?? []) }));
  const count = sealCount(seals.map((s) => s.state.status));
  const sealIssues = seals.filter((s) => s.state.status !== 'valid');
  const next = [
    ...work.unread.slice(0, 2).map((x) => ({ key: x.threadId, to: `/partner/request/${encodeURIComponent(x.threadId)}`, row: <RequestRow key={x.threadId} thread={x} /> })),
    ...work.todo.slice(0, 2).map((a) => ({ key: a.id, to: `/partner/acceptance/${a.id}`, row: <AcceptanceRow key={a.id} acceptance={a} todo onOpen={() => navigate(`/partner/acceptance/${a.id}`)} /> })),
  ];
  const nothing = t('overview.nothing');
  // das Siegel dieser Werkstatt öffnen (nicht das der zuerst gewählten)
  const openSeal = (partnerId: string) => {
    setSealPartner(partnerId);
    navigate('/partner/seal');
  };

  return (
    <div className="flex flex-1 flex-col gap-6">
      <PageTitle compact>{t('overview.title')}</PageTitle>
      <PartnerPicker allowAll value={filter} onChange={setFilter} />
      {!ready ? (
        <Skeleton lines={3} />
      ) : (
        <>
          {work.unread.length > 0 && <HeroCard icon="inbox" title={`${work.unread.length} · ${t('overview.newRequests')}`} hint={t('overview.newRequestsHint')} onOpen={() => navigate(next[0].to)} />}
          {work.unread.length === 0 && work.todo.length > 0 && <HeroCard icon="check" title={`${work.todo.length} · ${t('overview.todoChecks')}`} hint={t('overview.todoChecksHint')} onOpen={() => navigate(next[0].to)} />}
          <KpiGrid label={t('overview.group')}>
            <KpiTile
              icon="inbox"
              area="help"
              label={t('overview.newRequests')}
              value={work.unread.length}
              hint={work.unread.length > 0 ? t('overview.newRequestsHint') : nothing}
              tone={work.unread.length > 0 ? 'open' : 'ok'}
              onOpen={() => navigate('/partner/requests')}
            />
            <KpiTile
              icon="check"
              label={t('overview.todoChecks')}
              value={work.todo.length}
              hint={work.todo.length > 0 ? t('overview.todoChecksHint') : nothing}
              tone={work.todo.length > 0 ? 'open' : 'ok'}
              onOpen={() => navigate('/partner/acceptances')}
            />
            <KpiTile
              icon="expert"
              label={t('overview.atMaster')}
              value={work.waiting.length}
              hint={work.waiting.length > 0 ? t('overview.atMasterHint') : nothing}
              onOpen={() => navigate('/partner/acceptances')}
            />
            <KpiTile
              icon="badge"
              area="cert"
              label={t('overview.seals')}
              value={`${count.valid}/${count.total}`}
              hint={sealIssues.length > 0 ? t('overview.sealsProblem', { count: sealIssues.length }) : t('overview.sealsHint', { valid: count.valid, total: count.total })}
              tone={sealIssues.length > 0 ? 'attention' : 'ok'}
              onOpen={() => openSeal(sealIssues[0]?.partner.id ?? (filter === ALL_PARTNERS ? sealPartnerId() : filter))}
            />
          </KpiGrid>

          <Section title={t('overview.next')}>
            {next.length === 0 && sealIssues.length === 0 && <EmptyState icon="check">{t('overview.allDone')}</EmptyState>}
            {(next.length > 0 || sealIssues.length > 0) && (
              <ul className="list">
                {next.map((n) => n.row)}
                {sealIssues.map(({ partner, state }) => (
                  <li key={partner.id}>
                    <button type="button" className="row-link" onClick={() => openSeal(partner.id)}>
                      <span className="icon-tile !bg-safety !text-safety-ink">
                        <Icon name="warn" size={22} />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="font-semibold leading-snug">{t('overview.sealRow', { name: tl(partner.name) })}</span>
                        <span>
                          <StatusBadge status={state.status} withdrawnAt={state.withdrawnAt} compact />
                        </span>
                      </span>
                      <Icon name="forward" size={20} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Section>

        </>
      )}
    </div>
  );
}

// ---- Meister ----

function MasterOverview() {
  const { t, tl, lang } = useT();
  const describe = useTopicLabel();
  const machines = useMachines();
  const topicLines = (topic: Parameters<typeof describe>[0]) => {
    const { ins, label } = describe(topic);
    if (!ins) return { title: label, detail: '' };
    const step = topic.step === undefined ? undefined : t('overview.topicStep', { n: topic.step + 1 });
    return { title: tl(ins.title), detail: [machines.label(topic.machineId), step].filter(Boolean).join(' · ') };
  };
  const now = useMinuteClock();
  const all = useAcceptances();
  const calendar = useMasterCalendar(EXPERTS[0].id);
  useEnsurePartnerDemo();
  const { queue, overdue } = masterQueue(all ?? [], now);
  const upcoming = upcomingCalls(calendar?.calls ?? []);
  const nextCall = upcoming[0];
  const record = toRecord(calendar?.calls ?? []);
  const startRecording = (c?: (typeof record)[number]) => navigate(c ? `/recorder?call=${c.id}` : '/recorder');
  const timeOf = (iso: string) => `${formatWeekdayDate(new Date(iso), lang, ZONE_DE)} · ${formatTime(new Date(iso), lang, ZONE_DE)} ${zoneLabel(ZONE_DE, new Date(iso), lang)}`;
  const ready = all !== null && calendar !== null;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <PageTitle compact>{t('overview.title')}</PageTitle>
      {!ready ? (
        <Skeleton lines={3} />
      ) : (
        <>
          {queue.length > 0 && (
            <HeroCard icon="check" title={`${queue.length} · ${t('overview.toCheck')}`} hint={overdue > 0 ? t('overview.overdue', { count: overdue }) : t('overview.toCheckHint')} onOpen={() => navigate(`/master/acceptance/${queue[0].id}`)} />
          )}
          {queue.length === 0 && nextCall && (
            <HeroCard
              icon="video"
              title={`${formatTime(new Date(nextCall.start), lang, ZONE_DE)} · ${t('overview.nextCall')}`}
              hint={topicLines(nextCall.topic).title}
              onOpen={() => navigate(`/master/call/${nextCall.id}`)}
            />
          )}
          <KpiGrid label={t('overview.group')}>
            <KpiTile
              icon="check"
              label={t('overview.toCheck')}
              value={queue.length}
              hint={overdue > 0 ? t('overview.overdue', { count: overdue }) : queue.length > 0 ? t('overview.toCheckHint') : t('overview.nothing')}
              tone={overdue > 0 ? 'attention' : queue.length > 0 ? 'open' : 'ok'}
              onOpen={() => navigate('/master/acceptances')}
            />
            <KpiTile
              icon="video"
              label={t('overview.nextCall')}
              value={nextCall ? formatTime(new Date(nextCall.start), lang, ZONE_DE) : t('overview.noCall')}
              hint={nextCall ? `${formatWeekdayDate(new Date(nextCall.start), lang, ZONE_DE)} · ${zoneLabel(ZONE_DE, new Date(nextCall.start), lang)}` : t('overview.noCallHint')}
              onOpen={() => navigate('/master/slots')}
            />
            <KpiTile icon="calendar" label={t('overview.calls')} value={upcoming.length} hint={t('overview.callsHint')} onOpen={() => navigate('/master/slots')} />
            <KpiTile
              icon="record"
              label={t('overview.toRecord')}
              value={record.length}
              hint={record.length > 0 ? t('overview.toRecordHint') : t('overview.nothing')}
              tone={record.length > 0 ? 'open' : 'ok'}
              onOpen={() => startRecording(record[0])}
            />
          </KpiGrid>

          <Section title={t('overview.next')}>
            {queue.length === 0 && upcoming.length === 0 && record.length === 0 && <EmptyState icon="check">{t('overview.allDone')}</EmptyState>}
            {(queue.length > 0 || upcoming.length > 0 || record.length > 0) && (
              <ul className="list">
                {record.slice(0, 2).map((c) => (
                  <li key={`rec-${c.id}`}>
                    <button type="button" className="row-link" onClick={() => startRecording(c)}>
                      <span className="icon-tile !bg-brand !text-brand-ink">
                        <Icon name="record" size={22} />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="row-title font-semibold leading-snug">{topicLines(c.topic).title}</span>
                        <span className="text-sm text-ink-soft">{topicLines(c.topic).detail}</span>
                        <span>
                          <Chip kind="free" icon="plus">{t('overview.recordRow')}</Chip>
                        </span>
                      </span>
                      <Icon name="forward" size={20} />
                    </button>
                  </li>
                ))}
                {queue.slice(0, 3).map((a) => (
                  <AcceptanceRow key={a.id} acceptance={a} todo onOpen={() => navigate(`/master/acceptance/${a.id}`)} />
                ))}
                {upcoming.slice(0, 2).map((c) => (
                  <li key={c.id}>
                    <button type="button" className="row-link" onClick={() => navigate(`/master/call/${c.id}`)}>
                      <span className="icon-tile">
                        <Icon name="video" size={22} />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-sm font-semibold text-ink-soft">{timeOf(c.start)}</span>
                        <span className="row-title font-semibold leading-snug">{topicLines(c.topic).title}</span>
                        <span className="text-sm text-ink-soft">{topicLines(c.topic).detail}</span>
                        <span className="text-sm text-ink-soft">{plantById(c.plantId) ? tl(plantById(c.plantId)!.name) : c.plantId}</span>
                      </span>
                      <Icon name="forward" size={20} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <div className={MAIN}>
            <button type="button" className="btn btn-primary btn-lg w-full" onClick={() => startRecording(record[0])}>
              <Icon name="record" />
              {record.length > 0 ? t('overview.nextRecording') : t('overview.newRecording')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ---- Hersteller ----

function ManufacturerOverview() {
  const { t, tl, lang } = useT();
  const day = useDay();
  const now = useMinuteClock();
  const { ownModels: shown, ownMachines: field, loading } = useMachines();
  const all = useAcceptances();
  useEnsurePartnerDemo();
  // nur maschinen des eigenen herstellers, wie in der liste der maschinen
  const seals = PARTNERS.map((p) => ({ partner: p, state: sealOf(p, all ?? []) }));
  const count = sealCount(seals.map((s) => s.state.status as SealStatus));
  const { queue, overdue } = masterQueue(all ?? [], now);
  const late = queue.find((a) => isOverdue(a, now));
  const due = warrantyDue(field, now);
  // dieselbe rechnung wie im dashboard: gemessen auf diesem gerät, ohne abgeschlossene reparatur kein wert
  const kpis = useFieldKpis();
  const { certified: ownLevel } = useCertifiedLevel();
  const certified = certifiedPeople(ownLevel, '').length;
  const problems = seals.filter((s) => s.state.status !== 'valid');
  const hasAttention = problems.length > 0 || overdue > 0 || due.length > 0;
  const { model, plantOf } = useMachines();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle>{t('overview.title')}</PageTitle>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/portal/machines/new')}>
          <Icon name="plus" />
          {t('nav.addMachine')}
        </button>
      </div>
      {loading || all === null ? (
        <Skeleton lines={3} />
      ) : (
        <>
          <KpiGrid label={t('overview.group')} spanLast>
            <KpiTile icon="cube" label={t('overview.machinesField')} value={formatNumber(field.length, lang)} hint={shown.length === 1 ? t('overview.machinesHintOne') : t('overview.machinesHint', { count: shown.length })} onOpen={() => navigate('/portal/machines')} />
            <KpiTile
              icon="workshop"
              label={t('overview.partnersValid')}
              value={`${count.valid}/${count.total}`}
              hint={problems.length > 0 ? t('overview.sealsProblem', { count: problems.length }) : undefined}
              tone={problems.length > 0 ? 'attention' : 'ok'}
              onOpen={() => navigate('/portal/partners')}
            />
            {/* ohne abgeschlossene Reparatur gibt es keinen Wert: dann keine leere Kachel, das Ziel steht im Dashboard */}
            {kpis?.firstFix != null && <KpiTile icon="chart" label={t('dashboard.firstFix')} value={formatPercent(kpis.firstFix, lang)} hint={t('dashboard.goalFirstFix')} onOpen={() => navigate('/dashboard')} />}
            <KpiTile icon="badge" area="cert" label={t('dashboard.certified')} value={formatNumber(certified, lang)} onOpen={() => navigate('/portal/certificates')} />
          </KpiGrid>

          <Section title={t('overview.attention')}>
            {!hasAttention && <EmptyState icon="check">{t('overview.attentionNone')}</EmptyState>}
            {hasAttention && (
              <ul className="list">
                {problems.map(({ partner, state }) => (
                  <AttentionRow key={partner.id} to="/portal/partners" text={t('overview.sealProblem', { name: tl(partner.name), status: t(`seal.status.${state.status}`).toLowerCase() })} />
                ))}
                {overdue > 0 && late && <AttentionRow to={`/portal/log/${late.machineId}`} text={t('overview.overdueChecks', { count: overdue })} />}
                {due.slice(0, 3).map((m) => (
                  <AttentionRow key={m.serial} to={`/portal/log/${m.serial}`} text={t('overview.warrantyEnds', { serial: m.serial, date: day(m.warrantyUntil) })} />
                ))}
              </ul>
            )}
          </Section>

          <div className="grid gap-6 lg:grid-cols-2">
            <Section title={t('overview.machinesField')}>
              <ul className="list">
                {field.slice(0, 4).map((m) => {
                  const name = model(m.modelId)?.name;
                  const plant = plantOf(m.serial);
                  return (
                    <li key={m.serial}>
                      <button type="button" className="row-link" onClick={() => navigate(`/portal/log/${m.serial}`)}>
                        <MachineThumb modelId={m.modelId} />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="font-semibold leading-tight">{name ? tl(name) : m.modelId}</span>
                          <span className="text-sm text-ink-soft">{[m.serial, plant && tl(plant.name)].filter(Boolean).join(' · ')}</span>
                        </span>
                        <Icon name="forward" size={20} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Section>
            <Section title={t('overview.seals')}>
              <ul className="list">
                {seals.map(({ partner, state }) => (
                  <li key={partner.id}>
                    <button type="button" className="row-link" onClick={() => navigate('/portal/partners')}>
                      <span className="icon-tile">
                        <Icon name="workshop" size={22} />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="font-semibold leading-snug">{tl(partner.name)}</span>
                        <span>
                          <StatusBadge status={state.status} withdrawnAt={state.withdrawnAt} compact />
                        </span>
                      </span>
                      <Icon name="forward" size={20} />
                    </button>
                  </li>
                ))}
              </ul>
            </Section>
          </div>
        </>
      )}
    </div>
  );
}

function AttentionRow({ to, text }: { to: string; text: string }) {
  return (
    <li>
      <button type="button" className="row-link" onClick={() => navigate(to)}>
        <span className="icon-tile !bg-safety !text-safety-ink">
          <Icon name="warn" size={22} />
        </span>
        <span className="min-w-0 flex-1 font-semibold leading-snug">{text}</span>
        <Icon name="forward" size={20} />
      </button>
    </li>
  );
}

// die Übersicht der gewählten Rolle. Der Techniker hat sie auf seiner Startseite (TechnicianTiles)
export function Overview() {
  const { role } = useSettings();
  if (role === 'partner') return <PartnerOverview />;
  if (role === 'master') return <MasterOverview />;
  if (role === 'manufacturer') return <ManufacturerOverview />;
  return null;
}
