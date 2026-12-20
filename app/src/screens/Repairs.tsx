import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { EmptyState, PageTitle, Skeleton, StatusChip } from '../components/ui';
import { useInstructions } from '../data/repo';
import { listCompletions } from '../db/store';
import type { CompletionRecord } from '../db/store';
import { formatDate, formatTime } from '../lib/format';
import { ownRepairs } from '../lib/overview';
import { navigate } from '../router';
import { useMachines } from '../state/machines';
import { useT } from '../state/settings';

// abgeschlossene reparaturen auf diesem gerät, neueste zuerst. ein tipp öffnet die maschine mit ihrem servicebuch
export function Repairs() {
  const { t, tl, lang } = useT();
  const { items } = useInstructions();
  const { label } = useMachines();
  const [repairs, setRepairs] = useState<CompletionRecord[] | null>(null);

  useEffect(() => {
    let alive = true;
    listCompletions().then(
      (c) => alive && setRepairs(ownRepairs(c)),
      () => alive && setRepairs([]),
    );
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="space-y-4">
      <PageTitle>{t('repairs.title')}</PageTitle>
      {repairs === null && <Skeleton lines={3} />}
      {repairs?.length === 0 && (
        <EmptyState
          icon="history"
          action={
            <button type="button" className="btn btn-primary" onClick={() => navigate('/machine')}>
              <Icon name="scan" />
              {t('home.scan')}
            </button>
          }
        >
          {t('repairs.empty')}
        </EmptyState>
      )}
      {repairs && repairs.length > 0 && (
        <ul className="list">
          {repairs.map((r) => {
            const ins = items.find((i) => i.id === r.instructionId);
            const at = new Date(r.createdAt);
            const done = (r.status ?? 'done') === 'done' || r.status === 'accepted';
            return (
              <li key={r.id}>
                <button type="button" className="row-link" onClick={() => navigate(`/machine/${r.machineId}`)}>
                  <span className={`icon-tile ${done ? '!bg-ok-soft !text-ok-strong' : ''}`}>
                    <Icon name={done ? 'checkCircle' : 'history'} size={22} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="font-semibold leading-snug">{ins ? tl(ins.title) : r.instructionId}</span>
                    <span className="text-sm text-ink-soft">
                      {label(r.machineId)} · {formatDate(at, lang)}, {formatTime(at, lang)}
                    </span>
                    <span>
                      <StatusChip status={r.status ?? 'done'} />
                    </span>
                  </span>
                  <Icon name="forward" size={20} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
