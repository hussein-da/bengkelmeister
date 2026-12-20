import { Suspense, lazy, useState } from 'react';
import { AcceptanceNotices } from '../components/AcceptanceNotices';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { Icon } from '../components/Icon';
import { Chip, PageTitle, Skeleton } from '../components/ui';
import { BS1_ID } from '../data/bs1';
import { MACHINE_ID } from '../data/errors';
import { LC_ID } from '../data/lc3015';
import { RA_ID } from '../data/robot';
import { SG_ID } from '../data/sg4';
import type { MachineModel } from '../lib/machines';
import { navigate, withBase } from '../router';
import { useMachines } from '../state/machines';
import { useT } from '../state/settings';

const ModelViewer = lazy(() => import('../scene/ModelViewer').then((m) => ({ default: m.ModelViewer })));

// modelle mit Bild (public/machines/<id>/poster.jpg) und 3D-Modell
const WITH_MEDIA: string[] = [BS1_ID, RA_ID, SG_ID, LC_ID, MACHINE_ID];

// Bild der Maschine, auf Wunsch ersetzt durch die drehbare 3D-Ansicht (immer nur eine zugleich, das spart Speicher)
function ModelMedia({ model, live, onToggle }: { model: MachineModel; live: boolean; onToggle: () => void }) {
  const { t, tl } = useT();
  return (
    <div className="relative aspect-[4/3] bg-canvas">
      {live ? (
        <div className="absolute inset-0" role="group" aria-label={t('machines.viewer3dLabel', { name: tl(model.name) })}>
          <ErrorBoundary fallback={<p className="p-4">{t('common.error')}</p>}>
            <Suspense fallback={<Skeleton lines={1} />}>
              <ModelViewer modelId={model.id} />
            </Suspense>
          </ErrorBoundary>
        </div>
      ) : (
        <img src={withBase(`/machines/${model.id}/poster.jpg`)} alt={t('machines.photoAlt', { name: tl(model.name) })} className="size-full object-cover" loading="lazy" />
      )}
      <button type="button" className="viewer-chip absolute end-2 bottom-2 min-h-12 !px-4" aria-pressed={live} onClick={onToggle}>
        <Icon name={live ? 'camera' : 'cube'} size={18} />
        {live ? t('machines.viewImage') : t('machines.view3d')}
      </button>
    </div>
  );
}

// maschinenmodelle des herstellers: die ganze karte öffnet das modell, „maschine anlegen“ ist die hauptaktion
export function Machines() {
  const { t, tl } = useT();
  const { ownModels: models, machines, loading } = useMachines();
  const [liveId, setLiveId] = useState<string | null>(null);
  // nur die modelle des eigenen herstellers
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle hint={t('machines.intro')}>{t('machines.title')}</PageTitle>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => navigate('/guides')}>
            <Icon name="book" />
            {t('machines.showGuides')}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => navigate('/portal/machines/new')}>
            <Icon name="plus" />
            {t('nav.addMachine')}
          </button>
        </div>
      </div>
      <AcceptanceNotices />
      {loading && <Skeleton lines={3} />}
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {models.map((m) => {
          const installed = machines.filter((x) => x.modelId === m.id).length;
          return (
            <li key={m.id} className="card !flex flex-col overflow-hidden !p-0">
              {WITH_MEDIA.includes(m.id) && <ModelMedia model={m} live={liveId === m.id} onToggle={() => setLiveId(liveId === m.id ? null : m.id)} />}
              <button type="button" className="row-link h-full" onClick={() => navigate(`/portal/model/${m.id}`)}>
                {!WITH_MEDIA.includes(m.id) && (
                  <span className="icon-tile">
                    <Icon name="cube" size={22} />
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col gap-1 text-left">
                  <span className="text-lg leading-snug font-bold">{tl(m.name)}</span>
                  <span className="text-sm text-ink-soft">{tl(m.type)}</span>
                  <span className="text-sm text-ink-soft">{tl(m.manufacturer)}</span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    <Chip icon="factory">{t('portal.installedShort', { count: installed })}</Chip>
                    <Chip icon="warn">{t('portal.codesShort', { count: m.errorCodes.length })}</Chip>
                  </span>
                </span>
                <Icon name="forward" size={20} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
