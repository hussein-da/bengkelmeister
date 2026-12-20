import { useEffect, useMemo, useState } from 'react';
import { MachineThumb } from '../components/MachineThumb';
import { Icon } from '../components/Icon';
import { MachineLabel } from '../components/MachineLabel';
import { ScanCamera } from '../components/ScanCamera';
import { ServiceLog } from '../components/ServiceLog';
import { Chip, Disclosure, EmptyState, Notice, PageTitle, Section, Skeleton } from '../components/ui';
import { ERROR_CODES, MACHINE_ID, MAINTENANCE_TASKS } from '../data/errors';
import { LIBRARY } from '../data/library';
import { BS1, BS1_ID } from '../data/bs1';
import { RA, RA_ID } from '../data/robot';
import { DEFAULT_SERIAL } from '../data/machines';
import { LC, LC_ID } from '../data/lc3015';
import { SG, SG_ID } from '../data/sg4';
import { useOfflineAssets } from '../state/offline';
import type { Asset } from '../state/offline';
import { applyModelRules } from '../lib/machines';
import type { MachineModel } from '../lib/machines';
import { LANGS } from '../lib/types';
import type { Category, L10n } from '../lib/types';
import { serialFromCode } from '../lib/scan';
import { voiceAssets } from '../lib/speech';
import { navigate } from '../router';
import { useAccess } from '../state/access';
import { useMachines } from '../state/machines';
import { setActiveMachine } from '../state/session';
import { useT } from '../state/settings';

interface Entry {
  code?: string;
  // fehlt, solange der meister noch keine anleitung aufgenommen hat
  instructionId?: string;
  title: L10n;
  description?: L10n;
  keywords?: L10n;
}

// dateien für die arbeit ohne netz je modell
const OFFLINE: Record<string, Asset[]> = { [BS1_ID]: BS1.assets, [RA_ID]: RA.assets, [SG_ID]: SG.assets, [LC_ID]: LC.assets };

// fehlercodes und aufgaben eines modells, für die vm-200 mit beschreibung und suchbegriffen
function entriesOf(model: MachineModel): { errors: Entry[]; tasks: Entry[] } {
  if (model.id === MACHINE_ID) return { errors: ERROR_CODES, tasks: MAINTENANCE_TASKS };
  const linked = new Set(model.errorCodes.map((c) => c.instructionId).filter(Boolean));
  return {
    errors: model.errorCodes,
    // aufgaben zu einem fehlercode stehen schon dort. wartungen ohne fehlercode bleiben immer in der liste
    tasks: model.tasks
      .filter((x) => !x.instructionId || !linked.has(x.instructionId) || !LIBRARY.find((i) => i.id === x.instructionId)?.errorCode)
      .map(({ title, instructionId }) => ({ title, instructionId })),
  };
}

// suche über alle sprachen, damit auch englische begriffe in der indonesischen oberfläche treffen
function matches(e: Entry, query: string): boolean {
  const hay = [e.code ?? '', ...LANGS.flatMap((l) => [e.title[l], e.description?.[l] ?? '', e.keywords?.[l] ?? ''])].join(' ').toLowerCase();
  return query.split(/\s+/).every((w) => hay.includes(w));
}

const CAT_KIND: Record<Category, 'catA' | 'catB' | 'catC'> = { A: 'catA', B: 'catB', C: 'catC' };

// eine zeile je fehlercode oder aufgabe: ein tipp öffnet schritt 1. gesperrte aufgaben bleiben sichtbar, mit grund
function EntryRow({ entry, model }: { entry: Entry; model: MachineModel }) {
  const { t, tl } = useT();
  const accessFor = useAccess();
  const base = LIBRARY.find((i) => i.id === entry.instructionId);
  const ins = base && applyModelRules(base, model);
  // aufgabe ohne anleitung: die regeln stehen trotzdem fest
  const task = model.tasks.find((x) => x.title === entry.title);
  const rules = ins ?? task;
  const access = rules && accessFor(rules);
  const locked = access !== undefined && !access.allowed;
  const why = locked ? (access.reason === 'k3Licence' ? t('access.k3Needed') : t('access.levelNeeded', { level: access.neededLevel })) : null;
  const open = ins && !locked;
  // gesperrte zeilen bleiben antippbar: die anleitung zeigt dann grund und ausweg
  return (
    <li>
      <button type="button" className="row-link" disabled={!ins} onClick={() => ins && navigate(`/guide/${ins.id}`)}>
        {entry.code ? (
          <span className="badge shrink-0 !bg-ink !text-surface">{entry.code}</span>
        ) : (
          <span className="icon-tile !size-9">
            <Icon name="wrench" size={18} />
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className={`font-semibold leading-snug ${open ? '' : 'text-ink-soft'}`}>{tl(entry.title)}</span>
          {entry.description && <span className="text-sm leading-snug text-ink-soft">{tl(entry.description)}</span>}
          <span className="flex flex-wrap gap-1">
            {rules && <Chip kind={CAT_KIND[rules.category]}>{t('access.categoryShort', { category: rules.category })}</Chip>}
            {access?.requiresMasterAcceptance && (rules?.redLine ? <Chip kind="redLine">{t('wizard.redLine')}</Chip> : <Chip kind="remote">{t('wizard.remote')}</Chip>)}
            {why && <Chip kind="blocked">{why}</Chip>}
            {!ins && !locked && <Chip>{t('machine.noGuideShort')}</Chip>}
          </span>
        </span>
        <Icon name={open ? 'forward' : 'lock'} size={20} />
      </button>
    </li>
  );
}

function EntryList({ id, title, entries, model }: { id: string; title: string; entries: Entry[]; model: MachineModel }) {
  if (entries.length === 0) return null;
  return (
    <Section id={id} title={title}>
      <ul className="list">
        {entries.map((e, i) => (
          <EntryRow key={`${e.code ?? 'task'}-${e.instructionId ?? ''}-${i}`} entry={e} model={model} />
        ))}
      </ul>
    </Section>
  );
}

// fotos und modell einmal laden, danach geht die anleitung ohne netz. im wlan lädt die app von selbst
function OfflineStatus({ assets }: { assets: Asset[] }) {
  const { t } = useT();
  const { status, done, total, bytes, load } = useOfflineAssets(assets);
  useEffect(() => {
    if (status !== 'missing' || !navigator.onLine) return;
    const c = (navigator as Navigator & { connection?: { saveData?: boolean; type?: string; effectiveType?: string } }).connection;
    // mobilfunk und datensparmodus: der techniker entscheidet selbst
    if (c?.saveData || c?.type === 'cellular' || /(^|-)(2g|3g)$/.test(c?.effectiveType ?? '')) return;
    void load();
  }, [status, load]);
  if (total === 0 || status === 'unknown') return null;
  const mb = (bytes / 1e6).toFixed(1);
  if (status === 'ready') return <Chip kind="offline">{t('common.offlineReady')}</Chip>;
  if (status === 'unsupported') return null;
  if (status === 'loading') {
    return (
      <span className="chip chip-brand-soft tabular" role="status">
        <Icon name="download" size={16} />
        {t('offline.loading', { done, total })}
      </span>
    );
  }
  return (
    <button type="button" className="chip chip-remote !min-h-8 cursor-pointer" onClick={() => void load()}>
      <Icon name="download" size={16} />
      {status === 'failed' ? t('offline.retry') : t('offline.loadShort', { mb })}
    </button>
  );
}

// ohne kennung: scannen. am handy öffnet sich die kamera sofort, am pc auf knopfdruck
function ScanPage({ unknown }: { unknown?: string }) {
  const { t, tl } = useT();
  const { machines, machine: find, modelOf, plantOf } = useMachines();
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const [scanning, setScanning] = useState(touch);
  const [manual, setManual] = useState('');
  const [manualError, setManualError] = useState(false);

  // gescannter oder eingegebener code: nur bekannte maschinen öffnen, groß- und kleinschreibung egal
  const known = (raw: string): string | null => {
    const serial = serialFromCode(raw);
    if (!serial) return null;
    return machines.find((m) => m.serial.toLowerCase() === serial.toLowerCase())?.serial ?? find(serial)?.serial ?? null;
  };
  const onCode = (text: string): boolean => {
    const serial = known(text);
    if (!serial) return false;
    setScanning(false);
    navigate(`/machine/${serial}`);
    return true;
  };
  const openManual = () => {
    const serial = known(manual);
    setManualError(!serial);
    if (serial) navigate(`/machine/${serial}`);
  };

  return (
    <div className="space-y-6">
      <PageTitle hint={t('machine.scanHint')}>{t('machine.scanTitle')}</PageTitle>
      {unknown !== undefined && <Notice tone="warn">{t('machine.unknown', { serial: unknown })}</Notice>}
      {scanning ? (
        <ScanCamera onCode={onCode} onClose={() => setScanning(false)} />
      ) : (
        <button type="button" className="btn btn-primary btn-lg w-full" onClick={() => setScanning(true)}>
          <Icon name="camera" />
          {t('machine.scanButton')}
        </button>
      )}
      <Section id="scan-target-h" title={t('machine.scanTarget')}>
        <ul className="list">
          {machines
            .filter((m) => m.serial !== DEFAULT_SERIAL)
            .map((m) => {
              const name = modelOf(m.serial)?.name;
              const plant = plantOf(m.serial);
              return (
                <li key={m.serial}>
                  <button type="button" data-serial={m.serial} className="row-link" onClick={() => navigate(`/machine/${m.serial}`)}>
                    <MachineThumb modelId={m.modelId} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-semibold leading-tight">{name ? tl(name) : m.modelId}</span>
                      <span className="truncate text-sm text-ink-soft">
                        {plant ? tl(plant.name) : m.serial}
                      </span>
                    </span>
                    <Icon name="forward" size={20} />
                  </button>
                </li>
              );
            })}
        </ul>
      </Section>
      <Disclosure summary={t('machine.manualLabel')} icon="search">
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            openManual();
          }}
        >
          <label htmlFor="serial-in" className="sr-only">
            {t('machine.manualLabel')}
          </label>
          <input
            id="serial-in"
            className="field font-mono"
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            value={manual}
            placeholder="SG4-2023-00159"
            aria-describedby="serial-hint"
            aria-invalid={manualError}
            onChange={(e) => {
              setManual(e.target.value);
              setManualError(false);
            }}
          />
          <p id="serial-hint" className="text-sm text-ink-soft">
            {t('machine.manualHint')}
          </p>
          {manualError && <p className="alert-text">{t('machine.unknown', { serial: manual.trim() })}</p>}
          <button type="submit" className="btn w-full" disabled={!manual.trim()}>
            <Icon name="forward" />
            {t('machine.manualOpen')}
          </button>
        </form>
      </Disclosure>
    </div>
  );
}

// mit kennung öffnet sich die maschine direkt, ohne sie kommt zuerst der scan
export function MachineScreen({ id }: { id?: string }) {
  const { t, tl, lang } = useT();
  const { machine: find, modelOf, plantOf, loading } = useMachines();
  const machine = id === undefined ? undefined : find(id);
  const model = modelOf(machine?.serial);
  const plant = plantOf(machine?.serial);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (machine) setActiveMachine(machine.serial);
  }, [machine]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pick = (list: Entry[]) => (q ? list.filter((e) => matches(e, q)) : list);
    const all = model ? entriesOf(model) : { errors: [], tasks: [] };
    return { errors: pick(all.errors), tasks: pick(all.tasks) };
  }, [query, model]);

  if (loading) return <Skeleton />;
  if (!machine || !model) return <ScanPage unknown={id} />;

  // fotos, videos, 3d-modell und die ansagen der maschine in der eingestellten sprache (scripts/voice.ts).
  // die vm-200 trägt dazu die ansagen der live-demo (fehler e-204)
  const assets = [...(OFFLINE[model.id] ?? []), ...voiceAssets(model.id, lang), ...(model.id === MACHINE_ID ? voiceAssets('live', lang) : [])];
  return (
    <div className="space-y-6">
      <div className="flex items-start gap-1">
        <button type="button" className="icon-btn -ml-3" aria-label={t('common.back')} onClick={() => navigate('/machine')}>
          <Icon name="back" />
        </button>
        <div className="min-w-0 flex-1">
          <PageTitle eyebrow={plant ? `${tl(plant.name)}, ${plant.region}` : undefined} hint={tl(model.type)}>
            {tl(model.name)}
          </PageTitle>
          <div className="-mt-2 flex flex-wrap items-center gap-2">
            <Chip icon="qr">{machine.serial}</Chip>
            <OfflineStatus assets={assets} />
          </div>
        </div>
      </div>

      <div className="relative">
        <label htmlFor="search" className="sr-only">
          {t('machine.searchLabel')}
        </label>
        <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-ink-soft">
          <Icon name="search" size={20} />
        </span>
        <input id="search" type="search" className="field !pl-11" value={query} placeholder={t('machine.searchPlaceholder')} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {results.errors.length + results.tasks.length === 0 ? (
        <EmptyState
          icon="search"
          action={
            <button type="button" className="btn btn-primary" onClick={() => navigate('/help')}>
              <Icon name="help" />
              {t('guide.getHelp')}
            </button>
          }
        >
          {t('machine.noResults')}
        </EmptyState>
      ) : (
        <>
          <EntryList id="err-h" title={t('machine.errorList')} entries={results.errors} model={model} />
          <EntryList id="task-h" title={t('machine.taskList')} entries={results.tasks} model={model} />
        </>
      )}

      <div className="space-y-3">
        <Disclosure summary={t('log.title')} icon="history">
          <ServiceLog machineId={machine.serial} hideTitle />
        </Disclosure>
        <Disclosure summary={t('machine.nameplate')} icon="qr">
          <div className="space-y-3">
            <MachineLabel serial={machine.serial} model={model} link={{ role: 'technician' }} />
            <button type="button" className="btn w-full" onClick={() => navigate('/machine')}>
              <Icon name="scan" />
              {t('machine.rescan')}
            </button>
          </div>
        </Disclosure>
      </div>
    </div>
  );
}
