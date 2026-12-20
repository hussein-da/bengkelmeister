import { useEffect, useState } from 'react';
import { AcceptanceNotices } from '../components/AcceptanceNotices';
import { Icon } from '../components/Icon';
import { MachineThumb } from '../components/MachineThumb';
import { PageTitle, Section } from '../components/ui';
import { DEFAULT_SERIAL } from '../data/machines';
import { useInstructions } from '../data/repo';
import { DATA_EVENT, listResumableSessions } from '../db/store';
import type { RepairSession } from '../lib/session';
import { navigate } from '../router';
import { useMachines } from '../state/machines';
import { TechnicianTiles } from './Overview';
import { activeMachine, lastMachine, savedStep, setActiveMachine, setActiveSession } from '../state/session';
import { useT } from '../state/settings';

// die zuletzt begonnene, noch offene reparatur, damit nach einem rollenwechsel oder neustart nichts verloren geht
function ResumeRepair() {
  const { t, tl } = useT();
  const { items } = useInstructions();
  const { label } = useMachines();
  const [open, setOpen] = useState<RepairSession | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => void listResumableSessions().then((s) => alive && setOpen(s[0] ?? null), () => undefined);
    load();
    window.addEventListener(DATA_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(DATA_EVENT, load);
    };
  }, []);
  const ins = open && items.find((i) => i.id === open.instructionId);
  if (!open || !ins) return null;
  const step = savedStep(open.id);
  const resume = () => {
    setActiveMachine(open.machineId);
    setActiveSession(open.instructionId, open.id);
    navigate(`/guide/${open.instructionId}`);
  };
  return (
    <button type="button" className="card card-link space-y-3 border-l-4 !border-l-brand" onClick={resume} aria-label={`${t('home.resume')}: ${tl(ins.title)}`}>
      <span className="flex items-center gap-3">
        <span className="icon-tile">
          <Icon name="wrench" size={22} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="eyebrow">{t('home.resume')}</span>
          <span className="font-semibold leading-tight">{tl(ins.title)}</span>
          <span className="truncate text-sm text-ink-soft">{label(open.machineId)}</span>
        </span>
        <Icon name="forward" className="text-ink-soft" />
      </span>
      <span className="flex items-center gap-3 text-sm font-semibold text-ink-soft">
        <span className="steps-bar flex-1" aria-hidden="true">
          {ins.steps.map((s, i) => (
            <span key={s.id} data-state={i < step ? 'done' : i === step ? 'current' : undefined} />
          ))}
        </span>
        <span className="tabular shrink-0">{t('common.stepOf', { current: step + 1, total: ins.steps.length })}</span>
      </span>
    </button>
  );
}

// startseite „reparieren“: eine hauptaktion (scannen), daneben nur, was der techniker als nächstes braucht
export function Home() {
  const { t, tl } = useT();
  const { machine, modelOf, plantOf } = useMachines();
  // regel und meldungen für das werk der zuletzt gescannten maschine
  const recent = machine(activeMachine() ?? lastMachine() ?? '');
  const plant = plantOf(recent?.serial ?? DEFAULT_SERIAL);
  const recentModel = modelOf(recent?.serial);

  return (
    <div className="home space-y-5">
      <PageTitle>{t('home.title')}</PageTitle>
      <ResumeRepair />
      <AcceptanceNotices only="rejected" filter={(a) => plantOf(a.machineId)?.id === plant?.id} />

      <button type="button" className="hero hero-compact" onClick={() => navigate('/machine')}>
        <span className="hero-icon">
          <Icon name="scan" size={36} />
        </span>
        <span className="mt-auto flex flex-col gap-1 pr-10">
          <span className="text-2xl leading-tight font-bold">{t('home.scan')}</span>
          <span className="text-[0.9375rem] opacity-90">{t('home.scanHint')}</span>
        </span>
        <Icon name="arrow" size={28} className="hero-arrow" />
      </button>

      {recent && recentModel && (
        <Section title={t('home.lastMachine')}>
          <ul className="list">
            <li>
              <button type="button" className="row-link" onClick={() => navigate(`/machine/${recent.serial}`)}>
                <MachineThumb modelId={recent.modelId} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold leading-tight">{tl(recentModel.name)}</span>
                  <span className="truncate text-sm text-ink-soft">
                    {plant ? tl(plant.name) : recent.serial}
                  </span>
                </span>
                <Icon name="forward" size={20} />
              </button>
            </li>
          </ul>
        </Section>
      )}

      <TechnicianTiles />

      {/* meldungen an das werk der maschine */}
      <AcceptanceNotices only="accepted" filter={(a) => plantOf(a.machineId)?.id === plant?.id} />
    </div>
  );
}
