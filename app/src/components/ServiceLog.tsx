import { useEffect, useState } from 'react';
import { CategoryBadge } from './TaskAccess';
import { Chip, useConditionList } from './ui';
import { useInstructions } from '../data/repo';
import { EXPERTS } from '../data/mock';
import { partnerById } from '../data/partners';
import { DATA_EVENT, listCallsForMachine, listServiceLog, listVisits } from '../db/store';
import type { ServiceLogEntry } from '../db/store';
import { formatDate, formatTime } from '../lib/format';
import type { MasterCall, Visit } from '../lib/help';
import { countsForWarranty } from '../lib/acceptance';
import { isAuthorisedMaintenance, isInServiceLog } from '../lib/proof';
import { zoneLabel } from '../lib/time';
import { useTopicLabel } from '../state/help';
import { useMachines } from '../state/machines';
import { useSettings, useT } from '../state/settings';
import { navigate } from '../router';
import { useNoteText } from './AcceptanceParts';
import { Icon } from './Icon';

function EntryRow({ entry, warrantyUntil }: { entry: ServiceLogEntry; warrantyUntil?: string }) {
  const { t, tl, lang } = useT();
  const conditionList = useConditionList();
  const { items } = useInstructions();
  const noteText = useNoteText();
  const ins = items.find((i) => i.id === entry.instructionId);
  const at = new Date(entry.createdAt);
  return (
    <li className="card space-y-1">
      <p className="font-bold">{ins ? tl(ins.title) : entry.instructionId}</p>
      <p className="text-ink-soft">
        {formatDate(at, lang)}, {formatTime(at, lang)}
      </p>
      <p className="flex flex-wrap gap-1">
        {ins && <CategoryBadge category={ins.category} />}
        {isAuthorisedMaintenance(entry.status) && <Chip kind="checked">{t('log.authorised')}</Chip>}
        {!isInServiceLog(entry.status) && <Chip icon="history">{t(entry.acceptanceStatus ? `accept.status.${entry.acceptanceStatus}` : `status.${entry.status}`)}</Chip>}
      </p>
      {entry.rejectedNotes && (
        <div>
          <p className="font-semibold">{t('log.redo')}</p>
          <ul className="list-disc pl-5">
            {entry.rejectedNotes.map((n, i) => (
              <li key={i}>{noteText(n)}</li>
            ))}
          </ul>
        </div>
      )}
      {entry.acceptedAt && (
        <p className="font-semibold">
          {t('log.acceptedOn', { date: formatDate(new Date(entry.acceptedAt), lang) })}{' '}
          {warrantyUntil && t(countsForWarranty(entry.createdAt, warrantyUntil) ? 'log.warrantyYes' : 'log.warrantyNo')}
        </p>
      )}
      {entry.report && (
        <>
          <p>{t('log.cause', { cause: t('complete.causes.' + entry.report.cause) })}</p>
          {entry.report.conditions.length > 0 && (
            <p>
              {t('log.conditions', { list: conditionList(entry.report.conditions, entry.report.conditionOther).join(', ') })}
            </p>
          )}
          {entry.report.solution && <p>{t('log.solution', { text: entry.report.solution })}</p>}
          {entry.adoptedAt && (
            <p className="flex items-center gap-2 rounded-[var(--radius)] bg-ok px-3 py-2 font-semibold text-ok-ink">
              <Icon name="check" />
              <span>{t('log.adopted', { date: formatDate(new Date(entry.adoptedAt), lang) })}</span>
            </p>
          )}
        </>
      )}
      <p className="text-ink-soft">{t('log.proofs', { photos: entry.photos, signoffs: entry.signoffs })}</p>
    </li>
  );
}

// simulierter besuch des lokalen partners
function VisitRow({ visit }: { visit: Visit }) {
  const { t, tl, lang, zone } = useT();
  const describe = useTopicLabel();
  const at = new Date(visit.at);
  const partner = partnerById(visit.partnerId);
  return (
    <li className="card space-y-1">
      <p className="font-bold">{t('log.visit')}</p>
      <p>{partner ? tl(partner.name) : visit.partnerId}</p>
      <p>
        {formatDate(at, lang, zone)}, {formatTime(at, lang, zone)} {zoneLabel(zone, at, lang)}
      </p>
      <p className="text-ink-soft">{describe(visit).label}</p>
    </li>
  );
}

// beendeter meister-call mit der zusammenfassung
function CallRow({ call }: { call: MasterCall }) {
  const { t, lang, zone } = useT();
  const describe = useTopicLabel();
  const at = new Date(call.endedAt ?? call.start);
  const expert = EXPERTS.find((e) => e.id === call.masterId);
  const name = expert ? expert.name : call.masterId;
  return (
    <li className="card space-y-1">
      <p className="font-bold">{t('log.call', { name })}</p>
      <p>
        {formatDate(at, lang, zone)}, {formatTime(at, lang, zone)} {zoneLabel(zone, at, lang)}
      </p>
      <p className="text-ink-soft">{describe(call.topic).label}</p>
      <p>{t('call.summaryText', { name })}</p>
      {call.proposed && (
        <Chip kind={call.recordedAt ? 'checked' : 'neutral'} icon={call.recordedAt ? undefined : 'plus'}>
          {t(call.recordedAt ? 'call.proposalRecorded' : 'call.proposalOpen')}
        </Chip>
      )}
    </li>
  );
}

// servicebuch der maschine, was noch auf die abnahme wartet, steht getrennt davon
// hideTitle: der titel steht schon außen, zum beispiel im ausklappbereich der maschinenseite
export function ServiceLog({ machineId, hideTitle = false }: { machineId: string; hideTitle?: boolean }) {
  const { t } = useT();
  const { role } = useSettings();
  const { machine } = useMachines();
  const warrantyUntil = machine(machineId)?.warrantyUntil;
  const [entries, setEntries] = useState<ServiceLogEntry[] | null>(null);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [calls, setCalls] = useState<MasterCall[]>([]);

  useEffect(() => {
    let alive = true;
    const load = () =>
      void Promise.all([listServiceLog(machineId), listVisits(machineId), listCallsForMachine(machineId)]).then(
        ([e, v, c]) => {
          if (!alive) return;
          setEntries(e);
          setVisits(v);
          setCalls(c);
        },
        () => alive && setEntries([]),
      );
    load();
    window.addEventListener(DATA_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(DATA_EVENT, load);
    };
  }, [machineId]);

  if (entries === null) return <p>{t('common.loading')}</p>;
  const logged = entries.filter((e) => isInServiceLog(e.status));
  // reparaturen und besuche gemeinsam, neueste zuerst
  const rows = [
    ...logged.map((e) => ({ at: e.createdAt, row: <EntryRow key={`r${e.id}`} entry={e} warrantyUntil={warrantyUntil} /> })),
    ...visits.map((v) => ({ at: v.createdAt, row: <VisitRow key={`v${v.id}`} visit={v} /> })),
    ...calls.map((c) => ({ at: c.endedAt ?? c.start, row: <CallRow key={`c${c.id}`} call={c} /> })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  // abgelehnte arbeit wartet nicht auf eine kontrolle, sie muss wiederholt werden: eigener abschnitt mit ausweg
  const waiting = entries.filter((e) => e.status === 'awaitingAcceptance');
  const redo = entries.filter((e) => e.status === 'rejected');
  return (
    <>
      {redo.length > 0 && (
        <section className="space-y-3" aria-labelledby="redo-h">
          <h2 id="redo-h" className="flex items-center gap-2 text-lg font-bold">
            <Icon name="reset" />
            {t('log.redoTitle')}
          </h2>
          <p>{t('accept.rejected')}</p>
          <ul className="space-y-3">
            {redo.map((e) => (
              <EntryRow key={e.id} entry={e} />
            ))}
          </ul>
          {role === 'technician' && (
            <button type="button" className="btn btn-primary w-full" onClick={() => navigate(`/guide/${redo[0].instructionId}`)}>
              <Icon name="reset" />
              {t('log.redoAction')}
            </button>
          )}
        </section>
      )}
      {waiting.length > 0 && (
        <section className="space-y-3" aria-labelledby="wait-h">
          <h2 id="wait-h" className="flex items-center gap-2 text-lg font-bold">
            <Icon name="calendar" />
            {t('log.waitingTitle')}
          </h2>
          <p>{t('log.waitingHint')}</p>
          <ul className="space-y-3">
            {waiting.map((e) => (
              <EntryRow key={e.id} entry={e} />
            ))}
          </ul>
        </section>
      )}
      <section className="space-y-3" aria-labelledby="log-h">
        <h2 id="log-h" className={hideTitle ? 'sr-only' : 'flex items-center gap-2 text-lg font-bold'}>
          <Icon name="book" />
          {t('log.title')}
        </h2>
        {rows.length === 0 ? (
          <p className="text-ink-soft">{t('log.empty')}</p>
        ) : (
          <ul className="space-y-3">
            {rows.map((r) => r.row)}
          </ul>
        )}
      </section>
    </>
  );
}
