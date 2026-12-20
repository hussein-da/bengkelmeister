import { useState } from 'react';
import { AcceptanceNotices } from '../../components/AcceptanceNotices';
import { Icon } from '../../components/Icon';
import { PartnerMap } from '../../components/PartnerMap';
import { StatusBadge } from '../../components/Seal';
import { Chip, Disclosure, LevelChip, Notice, PageTitle, Section } from '../../components/ui';
import { DISTRIBUTOR, PARTNERS } from '../../data/partners';
import { PLANTS } from '../../data/plants';
import { saveAssignment, useMachines } from '../../state/machines';
import { sealOf, useAcceptances } from '../../state/acceptances';
import { useT } from '../../state/settings';

// distributor mit werken und partnerwerkstätten, die zuordnung ist änderbar
export function PartnersPage() {
  const { t, tl } = useT();
  const { machines, assignments, loading } = useMachines();
  const acceptances = useAcceptances() ?? [];
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState('');

  const assign = async (plantId: string, partnerId: string) => {
    try {
      await saveAssignment(assignments, plantId, partnerId);
      setSaved(plantId);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };

  const plantsOf = (partnerId: string) => PLANTS.filter((x) => assignments[x.id] === partnerId).map((x) => tl(x.name));

  return (
    <div className="space-y-6">
      <PageTitle hint={t('partners.intro')}>{t('nav.partners')}</PageTitle>
      {failed && <Notice tone="warn">{t('common.error')}</Notice>}

      {/* werkstätten zuerst: siegel, stufe, techniker auf einen blick */}
      <Section title={t('partners.workshops')}>
        <ul className="grid gap-3 lg:grid-cols-3">
          {PARTNERS.map((p) => {
            const plants = plantsOf(p.id);
            return (
              <li key={p.id} className="card space-y-3">
                <div className="flex items-start gap-3">
                  <span className="icon-tile">
                    <Icon name="workshop" size={22} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="leading-snug font-bold">{tl(p.name)}</h3>
                    <p className="mt-1 flex flex-wrap gap-1">
                      <StatusBadge status={sealOf(p, acceptances).status} withdrawnAt={sealOf(p, acceptances).withdrawnAt} />
                      <LevelChip level={p.level}>{t('passport.level', { level: p.level })}</LevelChip>
                    </p>
                  </div>
                </div>
                <ul className="divide-y divide-line border-y border-line text-sm">
                  {p.technicians.map((x) => (
                    <li key={x.id} className="flex items-center justify-between gap-2 py-1.5">
                      <span className="font-semibold">{tl(x.name)}</span>
                      <span className="flex gap-1">
                        <LevelChip level={x.level}>{t('passport.level', { level: x.level })}</LevelChip>
                        {x.k3 && <Chip kind="valid">K3</Chip>}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-sm text-ink-soft">{t('partners.plants', { list: plants.join(', ') || t('partners.none') })}</p>
              </li>
            );
          })}
        </ul>
      </Section>

      {/* zuordnung werk → werkstatt: eine zeile je werk, die änderung gilt sofort */}
      <Section title={t('partners.assignTitle', { distributor: tl(DISTRIBUTOR.name) })}>
        <p className="text-sm text-ink-soft">{t('partners.distributorText')}</p>
        <AcceptanceNotices />
        <ul className="list">
          {PLANTS.map((plant) => (
            <li key={plant.id} className="grid gap-2 px-4 py-3 lg:grid-cols-[1fr_20rem] lg:items-center">
              <div className="min-w-0">
                <p className="font-semibold">{tl(plant.name)}</p>
                <p className="text-sm text-ink-soft">
                  {plant.region} · {t('portal.installedShort', { count: machines.filter((m) => m.plantId === plant.id).length })}
                </p>
              </div>
              <div>
                <label htmlFor={`partner-${plant.id}`} className="sr-only">
                  {t('partners.assigned')}: {tl(plant.name)}
                </label>
                <select
                  id={`partner-${plant.id}`}
                  className="field !min-h-12"
                  disabled={loading}
                  value={assignments[plant.id] ?? ''}
                  onChange={(e) => void assign(plant.id, e.target.value)}
                >
                  <option value="">{t('partners.none')}</option>
                  {PARTNERS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {tl(p.name)}
                      {sealOf(p, acceptances).status === 'valid' ? '' : ` · ${t(`seal.status.${sealOf(p, acceptances).status}`)}`}
                    </option>
                  ))}
                </select>
                {saved === plant.id && (
                  <p role="status" className="mt-1 flex items-center gap-1 text-sm font-semibold text-ok-strong">
                    <Icon name="check" size={16} />
                    {t('partners.saved')}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Disclosure icon="pin" summary={t('map.title')}>
        <div className="max-w-3xl">
          <PartnerMap />
        </div>
      </Disclosure>
    </div>
  );
}
