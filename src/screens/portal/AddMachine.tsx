import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { Icon } from '../../components/Icon';
import { Notice, PageTitle, Skeleton } from '../../components/ui';
import { BUILTIN_INSTRUCTIONS } from '../../data/instructions';
import { DEMO_TASKS, LEGACY_SERIALS } from '../../data/machines';
import { EXPERTS } from '../../data/mock';
import { DISTRIBUTOR, PARTNERS } from '../../data/partners';
import { PLANTS } from '../../data/plants';
import { saveModel } from '../../db/store';
import { MIN_LEVEL } from '../../lib/access';
import { untranslated } from '../../lib/fictional';
import type { ModelTask } from '../../lib/machines';
import { CATEGORIES, LEVELS } from '../../lib/types';
import type { Category, Level } from '../../lib/types';
import { WIZARD_PAGES, buildMachines, buildModel, changeTask, checkPage, newTask } from '../../lib/wizard';
import type { Draft, DraftError } from '../../lib/wizard';
import { navigate } from '../../router';
import { ModelPreview } from '../../scene/Preview';
import { useMachines } from '../../state/machines';
import { useSettings, useT } from '../../state/settings';

const EMPTY: Draft = {
  name: '',
  type: '',
  modelFile: '',
  codes: [{ code: '', title: '' }],
  tasks: [],
  warrantyMonths: '24',
  masterId: EXPERTS[0].id,
  distributorId: DISTRIBUTOR.id,
  partnerId: PARTNERS[0].id,
  serials: [{ serial: '', plantId: PLANTS[0].id }],
};

// der entwurf übersteht neuladen und seitenwechsel in diesem fenster. „step“ ist hier die seite (1–3)
const KEY = 'bm.wizard.pages';
function loadDraft(): { draft: Draft; step: number } {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { draft: Draft; step: number } | null;
    if (raw && typeof raw.step === 'number') return { draft: { ...EMPTY, ...raw.draft }, step: Math.min(Math.max(1, raw.step), WIZARD_PAGES.length) };
  } catch {
    // kaputter oder gesperrter entwurf
  }
  return { draft: EMPTY, step: 1 };
}
function storeDraft(value: { draft: Draft; step: number } | null): void {
  try {
    if (value) sessionStorage.setItem(KEY, JSON.stringify(value));
    else sessionStorage.removeItem(KEY);
  } catch {
    // speicher kann gesperrt sein
  }
}

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block font-semibold">
        {label}
      </label>
      {children}
    </div>
  );
}

interface StepProps {
  draft: Draft;
  patch: (p: Partial<Draft>) => void;
}

function BasicsStep({ draft, patch }: StepProps) {
  // hersteller des portals: die neue maschine gehört ihm
  const { brand } = useSettings();
  const { t, tl } = useT();
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Field id="w-name" label={t('wizard.name')}>
        <input id="w-name" className="field" value={draft.name} placeholder="VM-300" onChange={(e) => patch({ name: e.target.value })} />
      </Field>
      <Field id="w-type" label={t('wizard.type')}>
        <input id="w-type" className="field" value={draft.type} placeholder={t('wizard.typePlaceholder')} onChange={(e) => patch({ type: e.target.value })} />
      </Field>
      <Field id="w-manufacturer" label={t('wizard.manufacturer')}>
        <input id="w-manufacturer" className="field" value={tl(brand.name)} readOnly />
      </Field>
    </div>
  );
}

function ModelStep({ draft, patch }: StepProps) {
  const { t } = useT();
  return (
    <div className="space-y-3">
      <p>{t('wizard.uploadHint')}</p>
      <label className="btn cursor-pointer">
        <Icon name="upload" />
        <span>{draft.modelFile || t('wizard.upload')}</span>
        <input
          type="file"
          accept=".glb,.gltf,.step,.stp,.stl,.obj"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            // nur der name wird gemerkt, die datei bleibt, wo sie ist
            if (file) patch({ modelFile: file.name });
          }}
        />
      </label>
      {/* wer keine 3d-datei hat, bleibt sonst hier hängen */}
      {!draft.modelFile && (
        <button type="button" className="btn ml-2" onClick={() => patch({ modelFile: 'standardmodell.glb' })}>
          <Icon name="cube" />
          {t('wizard.sampleFile')}
        </button>
      )}
      {draft.modelFile && (
        <>
          <p className="font-semibold">{t('wizard.previewNote')}</p>
          <div className="h-72 overflow-hidden rounded-[var(--radius)] border border-line bg-surface lg:h-96" role="img" aria-label={t('guide.model')}>
            <ErrorBoundary fallback={<p className="p-4">{t('common.error')}</p>}>
              <ModelPreview />
            </ErrorBoundary>
          </div>
        </>
      )}
    </div>
  );
}

function CodesStep({ draft, patch }: StepProps) {
  const { t } = useT();
  const set = (i: number, p: Partial<Draft['codes'][number]>) => patch({ codes: draft.codes.map((c, n) => (n === i ? { ...c, ...p } : c)) });
  return (
    <div className="space-y-3">
      <p>{t('wizard.codesHint')}</p>
      <ul className="space-y-3">
        {draft.codes.map((c, i) => (
          <li key={i} className="grid gap-2 border-b border-line pb-3 lg:grid-cols-[12rem_1fr_auto] lg:items-end lg:border-0 lg:pb-0">
            <Field id={`w-code-${i}`} label={t('wizard.code')}>
              <input id={`w-code-${i}`} className="field" value={c.code} placeholder="E-204" onChange={(e) => set(i, { code: e.target.value })} />
            </Field>
            <Field id={`w-code-title-${i}`} label={t('wizard.codeTitle')}>
              <input id={`w-code-title-${i}`} className="field" value={c.title} onChange={(e) => set(i, { title: e.target.value })} />
            </Field>
            <button
              type="button"
              className="btn"
              disabled={draft.codes.length === 1}
              aria-label={t('wizard.removeRow', { n: i + 1 })}
              onClick={() => patch({ codes: draft.codes.filter((_, n) => n !== i) })}
            >
              <Icon name="trash" />
              {t('wizard.remove')}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn" onClick={() => patch({ codes: [...draft.codes, { code: '', title: '' }] })}>
        <Icon name="plus" />
        {t('wizard.addRow')}
      </button>
    </div>
  );
}

function TasksStep({ draft, patch }: StepProps) {
  const { t, tl } = useT();
  const set = (id: string, next: ModelTask) => patch({ tasks: draft.tasks.map((x) => (x.id === id ? next : x)) });
  return (
    <div className="space-y-3">
      <div className="rounded-[var(--radius)] border border-line bg-brand-soft px-4 py-3">
        <p className="font-semibold">{t('wizard.rulesTitle')}</p>
        <ul className="list-disc pl-6">
          <li>{t('wizard.ruleLevel', { category: 'A', level: MIN_LEVEL.A })}</li>
          <li>{t('wizard.ruleLevel', { category: 'B', level: MIN_LEVEL.B })}</li>
          <li>{t('wizard.ruleC', { level: MIN_LEVEL.C })}</li>
          <li>{t('wizard.ruleRed')}</li>
        </ul>
      </div>
      <button type="button" className="btn btn-primary" onClick={() => patch({ tasks: DEMO_TASKS })}>
        <Icon name="download" />
        {t('wizard.import', { count: DEMO_TASKS.length })}
      </button>
      <ul className="space-y-3">
        {draft.tasks.map((task, i) => (
          <li key={task.id} className="card grid gap-3 lg:grid-cols-[1fr_15rem_11rem] lg:items-end">
            <Field id={`w-task-${i}`} label={t('wizard.taskTitle', { n: i + 1 })}>
              <input id={`w-task-${i}`} className="field" value={tl(task.title)} onChange={(e) => set(task.id, changeTask(task, { title: untranslated(e.target.value) }))} />
            </Field>
            <Field id={`w-cat-${i}`} label={t('wizard.category')}>
              <select id={`w-cat-${i}`} className="field" value={task.category} onChange={(e) => set(task.id, changeTask(task, { category: e.target.value as Category }))}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {t('log.category', { category: c })}
                  </option>
                ))}
              </select>
            </Field>
            <Field id={`w-level-${i}`} label={t('wizard.level')}>
              <select
                id={`w-level-${i}`}
                className="field"
                value={task.requiredLevel}
                onChange={(e) => set(task.id, changeTask(task, { requiredLevel: Number(e.target.value) as Level }))}
              >
                {LEVELS.map((l) => (
                  <option key={l} value={l} disabled={l < MIN_LEVEL[task.category]}>
                    {t('passport.level', { level: l })}
                  </option>
                ))}
              </select>
            </Field>
            <label className={`flex min-h-12 items-center gap-3 ${task.category === 'C' ? '' : 'opacity-55'}`}>
              <input
                type="checkbox"
                className="size-6 shrink-0"
                checked={task.redLine}
                disabled={task.category !== 'C'}
                onChange={(e) => set(task.id, changeTask(task, { redLine: e.target.checked }))}
              />
              {t('wizard.redLine')}
            </label>
            <p>{task.category === 'C' ? t('wizard.ruleC', { level: MIN_LEVEL.C }) : t(`access.categoryNames.${task.category}`)}</p>
            <button
              type="button"
              className="btn"
              aria-label={t('wizard.removeRow', { n: i + 1 })}
              onClick={() => patch({ tasks: draft.tasks.filter((x) => x.id !== task.id) })}
            >
              <Icon name="trash" />
              {t('wizard.remove')}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn" onClick={() => patch({ tasks: [...draft.tasks, newTask(newId('t'))] })}>
        <Icon name="plus" />
        {t('wizard.addTask')}
      </button>
    </div>
  );
}

function WarrantyStep({ draft, patch }: StepProps) {
  const { t, tl } = useT();
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Field id="w-warranty" label={t('wizard.warranty')}>
          <input
            id="w-warranty"
            className="field"
            inputMode="numeric"
            value={draft.warrantyMonths}
            onChange={(e) => patch({ warrantyMonths: e.target.value })}
          />
        </Field>
        <Field id="w-master" label={t('wizard.master')}>
          <select id="w-master" className="field" value={draft.masterId} onChange={(e) => patch({ masterId: e.target.value })}>
            {EXPERTS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="w-distributor" label={t('wizard.distributor')}>
          <select id="w-distributor" className="field" value={draft.distributorId} onChange={(e) => patch({ distributorId: e.target.value })}>
            <option value={DISTRIBUTOR.id}>{tl(DISTRIBUTOR.name)}</option>
          </select>
        </Field>
        <Field id="w-partner" label={t('wizard.partner')}>
          <select id="w-partner" className="field" value={draft.partnerId} onChange={(e) => patch({ partnerId: e.target.value })}>
            {PARTNERS.map((p) => (
              <option key={p.id} value={p.id}>
                {tl(p.name)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-ink-soft">{t('wizard.partnerHint')}</p>
        </Field>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-lg font-bold">{t('wizard.remoteTitle')}</legend>
        <p>{t('wizard.remoteHint')}</p>
        {draft.tasks.map((task) => (
          <label key={task.id} className="flex min-h-12 items-center gap-3">
            <input
              type="checkbox"
              className="size-6 shrink-0"
              checked={task.remoteAcceptance}
              // rote linien brauchen die abnahme immer
              disabled={task.redLine}
              onChange={(e) => patch({ tasks: draft.tasks.map((x) => (x.id === task.id ? changeTask(x, { remoteAcceptance: e.target.checked }) : x)) })}
            />
            <span>
              {tl(task.title)} ({t('log.category', { category: task.category })}
              {task.redLine ? `, ${t('wizard.redLine')}` : ''})
            </span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}

function SerialStep({ draft, patch }: StepProps) {
  const { t, tl } = useT();
  const set = (i: number, p: Partial<Draft['serials'][number]>) => patch({ serials: draft.serials.map((s, n) => (n === i ? { ...s, ...p } : s)) });
  return (
    <div className="space-y-3">
      <p>{t('wizard.serialHint')}</p>
      <ul className="space-y-3">
        {draft.serials.map((s, i) => (
          <li key={i} className="grid gap-2 border-b border-line pb-3 lg:grid-cols-[14rem_1fr_auto] lg:items-end lg:border-0 lg:pb-0">
            <Field id={`w-serial-${i}`} label={t('wizard.serial')}>
              <input id={`w-serial-${i}`} className="field" autoComplete="off" value={s.serial} placeholder="300-2026-00001" onChange={(e) => set(i, { serial: e.target.value })} />
            </Field>
            <Field id={`w-plant-${i}`} label={t('wizard.plant')}>
              <select id={`w-plant-${i}`} className="field" value={s.plantId} onChange={(e) => set(i, { plantId: e.target.value })}>
                {PLANTS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {tl(p.name)}, {p.region}
                  </option>
                ))}
              </select>
            </Field>
            <button
              type="button"
              className="btn"
              disabled={draft.serials.length === 1}
              aria-label={t('wizard.removeRow', { n: i + 1 })}
              onClick={() => patch({ serials: draft.serials.filter((_, n) => n !== i) })}
            >
              <Icon name="trash" />
              {t('wizard.remove')}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn" onClick={() => patch({ serials: [...draft.serials, { serial: '', plantId: PLANTS[0].id }] })}>
        <Icon name="plus" />
        {t('wizard.addSerial')}
      </button>
    </div>
  );
}

// teil-schritte je seite, in der reihenfolge von WIZARD_PAGES
const PARTS: Record<number, (p: StepProps) => ReactNode> = {
  1: BasicsStep,
  2: ModelStep,
  3: CodesStep,
  4: TasksStep,
  5: WarrantyStep,
  6: SerialStep,
};

// assistent „maschine anlegen“ (uc6): drei seiten, danach qr-codes
export function AddMachine() {
  // hersteller des portals: die neue maschine gehört ihm
  const { brand } = useSettings();
  const { t } = useT();
  const { models, machines, loading } = useMachines();
  const [{ draft, step: page }, setState] = useState(loadDraft);
  const [error, setError] = useState<DraftError | 'save' | null>(null);
  const busy = useRef(false);
  const last = WIZARD_PAGES.length;

  useEffect(() => {
    // nach dem speichern bleibt kein entwurf zurück
    if (!busy.current) storeDraft({ draft, step: page });
  }, [draft, page]);

  if (loading) return <Skeleton lines={4} />;

  // alte nummern sind auch vergeben: der scan würde sie auf die bekannte maschine umleiten
  const existing = { names: models.map((m) => m.name.de), serials: [...machines.map((m) => m.serial), ...Object.keys(LEGACY_SERIALS)] };
  const patch = (p: Partial<Draft>) => {
    setState((s) => ({ ...s, draft: { ...s.draft, ...p } }));
    setError(null);
  };
  const goTo = (n: number) => {
    setState((s) => ({ ...s, step: n }));
    setError(null);
    document.getElementById('main')?.scrollTo(0, 0);
  };
  const next = () => {
    const problem = checkPage(draft, page, existing);
    if (problem) setError(problem);
    else goTo(page + 1);
  };
  const save = async () => {
    // auch frühere seiten noch einmal prüfen, der entwurf kann älter sein
    for (let p = 1; p <= last; p++) {
      const problem = checkPage(draft, p, existing);
      if (problem) {
        if (p !== page) goTo(p);
        setError(problem);
        return;
      }
    }
    if (busy.current) return;
    busy.current = true;
    const id = newId('m');
    const createdAt = new Date().toISOString();
    const codeOf = (insId: string) => BUILTIN_INSTRUCTIONS.find((i) => i.id === insId)?.errorCode;
    try {
      await saveModel(buildModel(draft, id, createdAt, brand.name, codeOf), buildMachines(draft, id, createdAt));
      storeDraft(null);
      navigate(`/portal/qr/${id}`);
    } catch {
      busy.current = false;
      setError('save');
    }
  };

  const parts = WIZARD_PAGES[page - 1] ?? WIZARD_PAGES[0];
  return (
    <div className="flex flex-1 flex-col gap-5">
      <PageTitle hint={t('wizard.introShort')}>{t('nav.addMachine')}</PageTitle>

      {/* drei seiten als stepper: erledigte mit haken, die aktuelle hervorgehoben */}
      <ol className="grid grid-cols-3 gap-2" aria-label={t('guide.progress')}>
        {WIZARD_PAGES.map((_, i) => {
          const n = i + 1;
          const done = n < page;
          return (
            <li key={n} aria-current={n === page ? 'step' : undefined}>
              <button
                type="button"
                disabled={n > page}
                onClick={() => goTo(n)}
                className={`flex min-h-12 w-full items-center gap-2 rounded-[var(--radius)] px-3 py-2 text-start text-sm font-semibold ${n === page ? 'bg-brand text-brand-ink' : done ? 'bg-brand-soft text-brand' : 'bg-badge-bg text-ink-soft'}`}
              >
                <span className={`grid size-7 shrink-0 place-items-center rounded-full ${n === page ? 'bg-brand-ink/20' : 'bg-surface'}`}>
                  {done ? <Icon name="check" size={16} /> : n}
                </span>
                <span className="min-w-0 leading-tight hyphens-auto">{t(`wizard.pages.${n}`)}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {parts.map((part) => {
        const Part = PARTS[part];
        return (
          <section key={part} className="card space-y-4" aria-labelledby={`wizard-h-${part}`}>
            <h2 id={`wizard-h-${part}`} className="text-lg font-bold">
              {t(`wizard.steps.${part}`)}
            </h2>
            <Part draft={draft} patch={patch} />
          </section>
        );
      })}

      {/* zurück und die eine hauptaktion im daumenbereich, der fehler direkt darüber */}
      <div className="guide-nav sticky -bottom-6 -mx-4 mt-auto -mb-6 space-y-2 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:-mx-8 lg:px-8">
        {error && (
          <div role="alert">
            <Notice tone="warn">{error === 'save' ? t('wizard.errors.save') : t(`wizard.errors.${error}`)}</Notice>
          </div>
        )}
        <div className="flex gap-2">
          <button type="button" className="btn" disabled={page === 1} onClick={() => goTo(page - 1)}>
            <Icon name="back" />
            {t('common.back')}
          </button>
          {page === last ? (
            <button type="button" className="btn btn-ok flex-1 lg:flex-none" onClick={() => void save()}>
              <Icon name="check" />
              {t('wizard.finish')}
            </button>
          ) : (
            <button type="button" className="btn btn-primary flex-1 lg:flex-none" onClick={next}>
              {t('wizard.nextPage', { page: t(`wizard.pages.${page + 1}`) })}
              <Icon name="forward" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
