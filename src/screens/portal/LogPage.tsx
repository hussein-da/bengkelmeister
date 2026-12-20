import { ServiceLog } from '../../components/ServiceLog';
import { BackButton, Notice, PageTitle } from '../../components/ui';
import { navigate } from '../../router';
import { useMachines } from '../../state/machines';
import { useT } from '../../state/settings';

// servicebuch einer maschine aus sicht des herstellers
export function LogPage({ serial }: { serial: string }) {
  const { t, tl } = useT();
  const { machine, plantOf, label, loading } = useMachines();
  const m = machine(serial);
  if (!m) return loading ? <p>{t('common.loading')}</p> : <Notice tone="warn">{t('machine.unknown', { serial })}</Notice>;
  const plant = plantOf(serial);
  return (
    <div className="max-w-3xl space-y-4">
      <BackButton onClick={() => navigate(`/portal/model/${m.modelId}`)} />
      <PageTitle hint={plant && `${tl(plant.name)}, ${plant.region}`}>{label(serial)}</PageTitle>
      <ServiceLog machineId={m.serial} />
    </div>
  );
}
