import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { CategoryBadge } from '../../components/TaskAccess';
import { BackButton, Notice, PageTitle, Chip, LevelChip } from '../../components/ui';
import { canonicalMachineId } from '../../data/machines';
import { EXPERTS } from '../../data/mock';
import { DISTRIBUTOR } from '../../data/partners';
import { DATA_EVENT, listCompletions } from '../../db/store';
import { formatDate } from '../../lib/format';
import type { InstalledMachine } from '../../lib/machines';
import { isInServiceLog } from '../../lib/proof';
import { navigate } from '../../router';
import { useMachines } from '../../state/machines';
import { useT } from '../../state/settings';

// letzter tag mit einem eintrag im servicebuch je seriennummer
function useLastService(): Map<string, string> {
  const [last, setLast] = useState(new Map<string, string>());
  useEffect(() => {
    let alive = true;
    const load = () =>
      void listCompletions().then(
        (all) => {
          const map = new Map<string, string>();
          for (const c of all.filter((x) => isInServiceLog(x.status ?? 'done'))) {
            const id = canonicalMachineId(c.machineId);
            if (c.createdAt > (map.get(id) ?? '')) map.set(id, c.createdAt);
          }
          if (alive) setLast(map);
        },
        () => undefined,
      );
    load();
    window.addEventListener(DATA_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(DATA_EVENT, load);
    };
  }, []);
  return last;
}

function MachineRow({ machine, lastService }: { machine: InstalledMachine; lastService?: string }) {
  const { t, tl, lang } = useT();
  const { plantOf, partnerOf } = useMachines();
  const plant = plantOf(machine.serial);
  const partner = partnerOf(machine.serial);
  const date = (iso: string) => formatDate(new Date(`${iso.slice(0, 10)}T12:00:00Z`), lang, 'UTC');
  const last = lastService ?? machine.lastService;
  const expired = machine.warrantyUntil < new Date().toISOString().slice(0, 10);
  return (
    <li className="card grid gap-x-4 gap-y-2 lg:grid-cols-[10rem_1fr_1fr_auto] lg:items-center">
      <p className="font-bold">{machine.serial}</p>
      <div>
        <p>{plant ? tl(plant.name) : machine.plantId}</p>
        <p className="text-ink-soft">{plant?.region}</p>
        <p className="text-ink-soft">{partner ? tl(partner.name) : t('portal.noPartner')}</p>
      </div>
      <div>
        <p>
          {t('portal.warranty', { date: date(machine.warrantyUntil) })} {expired && <Chip kind="expired">{t('portal.expired')}</Chip>}
        </p>
        <p className="text-ink-soft">{last ? t('portal.lastService', { date: date(last) }) : t('portal.noService')}</p>
      </div>
      <button type="button" className="btn" onClick={() => navigate(`/portal/log/${machine.serial}`)}>
        <Icon name="book" />
        {t('log.title')}
      </button>
    </li>
  );
}

// detailseite eines maschinenmodells
export function ModelDetail({ id }: { id: string }) {
  const { t, tl } = useT();
  const { model, machines, loading } = useMachines();
  const lastService = useLastService();
  const m = model(id);
  if (!m) return loading ? <p>{t('common.loading')}</p> : <Notice tone="warn">{t('portal.unknownModel')}</Notice>;
  const own = machines.filter((x) => x.modelId === id);
  const master = EXPERTS.find((e) => e.id === m.masterId);
  return (
    <div className="space-y-4">
      <BackButton onClick={() => navigate('/portal/machines')} />
      <PageTitle hint={`${tl(m.type)} · ${tl(m.manufacturer)}`}>{tl(m.name)}</PageTitle>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-1" aria-labelledby="facts">
          <h2 id="facts" className="text-lg font-bold">
            {t('portal.facts')}
          </h2>
          {m.modelFile && <p>{t('portal.file', { name: m.modelFile })}</p>}
          <p>{t('portal.warrantyMonths', { count: m.warrantyMonths })}</p>
          <p>{t('portal.master', { name: master ? master.name : m.masterId })}</p>
          <p>{t('portal.distributor', { name: tl(DISTRIBUTOR.name) })}</p>
          <p>{t('portal.codes', { list: m.errorCodes.map((c) => c.code).join(', ') })}</p>
        </section>
        <section className="card space-y-2" aria-labelledby="tasks">
          <h2 id="tasks" className="text-lg font-bold">
            {t('machine.taskList')}
          </h2>
          <ul className="space-y-2">
            {m.tasks.map((task) => (
              <li key={task.id}>
                <p className="font-semibold">{tl(task.title)}</p>
                <p className="flex flex-wrap gap-1">
                  <CategoryBadge category={task.category} />
                  <LevelChip level={task.requiredLevel}>{t('passport.level', { level: task.requiredLevel })}</LevelChip>
                  {task.redLine && <Chip kind="redLine">{t('wizard.redLine')}</Chip>}
                  {task.remoteAcceptance && <Chip kind="remote">{t('wizard.remote')}</Chip>}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="space-y-3" aria-labelledby="serials">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="serials" className="text-lg font-bold">
            {t('portal.installed', { count: own.length })}
          </h2>
          <button type="button" className="btn" onClick={() => navigate(`/portal/qr/${id}`)}>
            <Icon name="printer" />
            {t('portal.printQr')}
          </button>
        </div>
        <ul className="space-y-2">
          {own.map((x) => (
            <MachineRow key={x.serial} machine={x} lastService={lastService.get(x.serial)} />
          ))}
        </ul>
      </section>
    </div>
  );
}
