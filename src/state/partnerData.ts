import { useEffect, useState } from 'react';
import { PARTNERS, partnerById } from '../data/partners';
import { useInstructions } from '../data/repo';
import { DATA_EVENT, listThreads } from '../db/store';
import type { ThreadSummary } from '../db/store';
import { parseThreadId } from '../lib/help';
import type { HelpTopic } from '../lib/help';
import { partnerWork } from '../lib/overview';
import type { PartnerWork } from '../lib/overview';
import type { Acceptance } from '../lib/acceptance';
import { ALL_PARTNERS, useAcceptances } from './acceptances';
import { useTopicLabel } from './help';
import { useMachines } from './machines';

// verläufe aller werkstätten, nach werkstatt geordnet. null solange geladen wird
export function usePartnerThreads(): Record<string, ThreadSummary[]> | null {
  const [threads, setThreads] = useState<Record<string, ThreadSummary[]> | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      void Promise.all(PARTNERS.map(async (p) => [p.id, await listThreads(p.id)] as const)).then(
        (x) => alive && setThreads(Object.fromEntries(x)),
        () => alive && setThreads({}),
      );
    load();
    window.addEventListener(DATA_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(DATA_EVENT, load);
    };
  }, []);
  return threads;
}

// thema eines verlaufs mit der nummer des schritts
export function useThreadTopic() {
  const { items } = useInstructions();
  const describe = useTopicLabel();
  return (threadId: string): { topic: HelpTopic; partnerId: string; label: string } | null => {
    const parsed = parseThreadId(threadId);
    if (!parsed) return null;
    const ins = items.find((i) => i.id === parsed.topic.instructionId);
    const step = ins?.steps.findIndex((s) => s.id === parsed.topic.stepId) ?? -1;
    const topic = { ...parsed.topic, step: step >= 0 ? step : undefined };
    return { topic, partnerId: parsed.partnerId, label: describe(topic).label };
  };
}

// arbeit der gewählten werkstatt (oder aller): übersicht und listen rechnen mit dieser einen funktion,
// damit jede kachelzahl gleich der liste dahinter ist. kontrollen ohne zuordnung sieht jede werkstatt
export function usePartnerWork(filter: string): {
  ready: boolean;
  threads: ThreadSummary[];
  acceptances: Acceptance[];
  work: PartnerWork;
  ownerOf: (a: Acceptance) => string | undefined;
} {
  const byPartner = usePartnerThreads();
  const all = useAcceptances();
  const machines = useMachines();
  const ownerOf = (a: Acceptance) => (partnerById(a.submission?.partnerId) ?? machines.partnerOf(a.machineId))?.id;
  const scope = PARTNERS.filter((p) => filter === ALL_PARTNERS || p.id === filter);
  const threads = scope.flatMap((p) => byPartner?.[p.id] ?? []);
  const acceptances = (all ?? []).filter((a) => {
    const owner = ownerOf(a);
    return filter === ALL_PARTNERS || owner === undefined || owner === filter;
  });
  return { ready: byPartner !== null && all !== null, threads, acceptances, work: partnerWork(threads, acceptances), ownerOf };
}
