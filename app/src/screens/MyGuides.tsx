import { Icon } from '../components/Icon';
import { Chip, EmptyState, PageTitle, Section, Skeleton } from '../components/ui';
import { DEFAULT_SERIAL } from '../data/machines';
import { useInstructions } from '../data/repo';
import { applyModelRules, machineFor } from '../lib/machines';
import type { Instruction } from '../lib/instruction';
import type { Category } from '../lib/types';
import { navigate } from '../router';
import { useAccess } from '../state/access';
import { useMachines } from '../state/machines';
import { activeMachine } from '../state/session';
import { useT } from '../state/settings';

const CAT_KIND: Record<Category, 'catA' | 'catB' | 'catC'> = { A: 'catA', B: 'catB', C: 'catC' };

// eine anleitung als zeile: ein tipp öffnet schritt 1. gesperrte zeigen den grund statt eines knopfs
function GuideRow({ ins }: { ins: Instruction }) {
  const { t, tl } = useT();
  const access = useAccess()(ins);
  const why = access.allowed ? null : access.reason === 'k3Licence' ? t('access.k3Needed') : t('access.levelNeeded', { level: access.neededLevel });
  return (
    <li>
      <button type="button" className="row-link" onClick={() => navigate(`/guide/${ins.id}`)}>
        <span className="icon-tile">
          <Icon name={ins.errorCode ? 'warn' : 'book'} size={22} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className={`font-semibold leading-snug ${access.allowed ? '' : 'text-ink-soft'}`}>{tl(ins.title)}</span>
          <span className="flex flex-wrap gap-1">
            <Chip kind={CAT_KIND[ins.category]}>{t('access.categoryShort', { category: ins.category })}</Chip>
            {access.requiresMasterAcceptance && (ins.redLine ? <Chip kind="redLine">{t('wizard.redLine')}</Chip> : <Chip kind="remote">{t('wizard.remote')}</Chip>)}
            {ins.source === 'recorded' && <Chip kind="new">{t('guide.newlyRecorded')}</Chip>}
            {ins.placeholder && <Chip icon="history">{t('guides.placeholder')}</Chip>}
            {why && <Chip kind="blocked">{why}</Chip>}
            <span className="tabular self-center text-sm text-ink-soft">
              {t('guides.stepsShort', { count: ins.steps.length })}
              {ins.review === 'draft' && ` · ${t('guides.reviewShort')}`}
            </span>
          </span>
        </span>
        <Icon name={access.allowed ? 'forward' : 'lock'} size={20} />
      </button>
    </li>
  );
}

// alle anleitungen auf dem gerät, nach maschine gruppiert. die zuletzt gescannte maschine steht oben
export function MyGuides() {
  const { t } = useT();
  const { items, loading } = useInstructions();
  const machines = useMachines();
  const active = activeMachine();

  const groups = new Map<string, Instruction[]>();
  for (const base of items) {
    const machine = machineFor(base, machines.machines, machines.models, active);
    const ins = applyModelRules(base, machines.model(machine?.modelId));
    const key = machine?.serial ?? '';
    groups.set(key, [...(groups.get(key) ?? []), ins]);
  }
  // zuerst die zuletzt gescannte maschine, die vm-200 der live-demo zuletzt
  const rank = (serial: string) => (serial === active ? 0 : serial === DEFAULT_SERIAL ? 2 : 1);
  const ordered = [...groups.entries()].sort(([a], [b]) => rank(a) - rank(b));

  return (
    <div className="space-y-6">
      <PageTitle>{t('guides.title')}</PageTitle>
      {loading && <Skeleton lines={4} />}
      {!loading && items.length === 0 && (
        <EmptyState icon="book" action={<button type="button" className="btn btn-primary" onClick={() => navigate('/machine')}><Icon name="scan" />{t('home.scan')}</button>}>
          {t('guides.empty')}
        </EmptyState>
      )}
      {ordered.map(([serial, list]) => (
        <Section key={serial || 'none'} title={machines.label(serial || undefined)}>
          <ul className="list">
            {list.map((ins) => (
              <GuideRow key={ins.id} ins={ins} />
            ))}
          </ul>
        </Section>
      ))}
    </div>
  );
}
