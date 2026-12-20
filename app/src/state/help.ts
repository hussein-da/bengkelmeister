import { useMemo } from 'react';
import { DEFAULT_SERIAL, canonicalMachineId } from '../data/machines';
import { useInstructions } from '../data/repo';
import type { Instruction } from '../lib/instruction';
import type { HelpTopic } from '../lib/help';
import { sealAllowsWork } from '../lib/seal';
import type { SealStatus } from '../lib/seal';
import type { Partner } from '../data/partners';
import { sealOf, useAcceptances } from './acceptances';
import { useMachines } from './machines';
import { activeMachine, activeSessionId, helpContext } from './session';
import { useT } from './settings';

export interface TopicView {
  topic: HelpTopic;
  ins?: Instruction;
  // „vm-200 · 200-2023-00417 · messer wechseln · schritt 3“
  label: string;
}

// beschreibung eines themas in der sprache des nutzers
export function useTopicLabel(): (topic: HelpTopic) => Omit<TopicView, 'topic'> {
  const { t, tl } = useT();
  const { items } = useInstructions();
  const machines = useMachines();
  return (topic) => {
    const ins = items.find((i) => i.id === topic.instructionId);
    const machine = machines.label(topic.machineId);
    if (!ins || topic.step === undefined) return { ins, label: ins ? `${machine} · ${tl(ins.title)}` : machine };
    return { ins, label: t('help.context', { machine, guide: tl(ins.title), step: topic.step + 1 }) };
  };
}

// thema der aktuellen hilfe, ohne laufende reparatur geht es allgemein um die maschine
export function useHelpTopic(): TopicView & { loading: boolean } {
  const { items, loading } = useInstructions();
  const describe = useTopicLabel();
  // der kontext einer reparatur gilt nur, solange dieselbe maschine gewählt ist. nach dem scan einer anderen maschine geht es um sie
  const raw = helpContext();
  const active = activeMachine();
  const ctx = raw && (!active || canonicalMachineId(raw.machineId) === canonicalMachineId(active)) ? raw : null;
  const ins = ctx ? items.find((i) => i.id === ctx.instructionId) : undefined;
  const sessionId = ctx ? (activeSessionId(ctx.instructionId) ?? undefined) : undefined;
  const instructionId = ins?.id;
  const step = ins && ctx ? Math.min(ctx.step, ins.steps.length - 1) : undefined;
  const stepId = ins && step !== undefined ? ins.steps[step].id : undefined;
  const machineId = canonicalMachineId(ctx?.machineId ?? activeMachine() ?? DEFAULT_SERIAL);
  const topic = useMemo<HelpTopic>(
    () => ({ machineId, instructionId, stepId, step, sessionId }),
    [machineId, instructionId, stepId, step, sessionId],
  );
  // aufnahmen kommen erst aus dem speicher, bis dahin wäre das thema falsch
  return { topic, ...describe(topic), loading: loading && ctx !== null && !ins };
}

export interface HelpPartner {
  // werkstatt, die jetzt hilft: nur mit gültigem siegel
  partner?: Partner;
  // zugeordnete werkstatt ohne gültiges siegel, mit grund
  unavailable?: { partner: Partner; status: SealStatus };
  via?: 'distributor' | 'manufacturer';
}

// partner-werkstatt der stufe 2 für eine maschine. ohne gültiges siegel bietet die hilfe sie nicht an, dann ist der meister dran
export function useHelpPartner(machineId: string | undefined): HelpPartner {
  const machines = useMachines();
  const acceptances = useAcceptances();
  const assigned = machines.partnerOf(machineId);
  const via = machines.partnerVia(machineId);
  if (!assigned) return { via };
  const status = sealOf(assigned, acceptances ?? []).status;
  return sealAllowsWork(status) ? { partner: assigned, via } : { unavailable: { partner: assigned, status }, via };
}
