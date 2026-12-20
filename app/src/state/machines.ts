import { useCallback, useEffect, useMemo, useState } from 'react';
import { BUILTIN_MACHINES, BUILTIN_MODELS, canonicalMachineId } from '../data/machines';
import { DISTRIBUTOR, parseAssignments, partnerFor } from '../data/partners';
import type { Assignments, Partner } from '../data/partners';
import { plantById } from '../data/plants';
import type { Plant } from '../data/plants';
import { DATA_EVENT, getMeta, listMachines, listModels, setMeta } from '../db/store';
import type { Instruction } from '../lib/instruction';
import { applyModelRules, machineFor, modelsOf } from '../lib/machines';
import type { InstalledMachine, MachineModel } from '../lib/machines';
import { activeMachine } from './session';
import { useT, useSettings } from './settings';

const ASSIGNMENTS_KEY = 'assignments';

interface Data {
  models: MachineModel[];
  machines: InstalledMachine[];
  assignments: Assignments;
  loading: boolean;
}

const INITIAL: Data = {
  models: BUILTIN_MODELS,
  machines: BUILTIN_MACHINES,
  assignments: DISTRIBUTOR.assignments,
  loading: true,
};

// eingebaute und angelegte maschinen mit der aktuellen zuordnung der partner
export function useMachines() {
  const { t, tl } = useT();
  const { brand } = useSettings();
  const [data, setData] = useState<Data>(INITIAL);

  useEffect(() => {
    let alive = true;
    const load = () =>
      void Promise.all([listModels(), listMachines(), getMeta(ASSIGNMENTS_KEY)]).then(
        ([models, machines, assignments]) =>
          alive &&
          setData({
            models: [...BUILTIN_MODELS, ...models],
            machines: [...BUILTIN_MACHINES, ...machines],
            assignments: parseAssignments(assignments),
            loading: false,
          }),
        () => alive && setData({ ...INITIAL, loading: false }),
      );
    load();
    window.addEventListener(DATA_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(DATA_EVENT, load);
    };
  }, []);

  const lookups = useMemo(() => {
    const model = (id: string | undefined) => data.models.find((m) => m.id === id);
    const machine = (id: string | undefined) => data.machines.find((m) => m.serial === canonicalMachineId(id));
    const modelOf = (id: string | undefined) => model(machine(id)?.modelId);
    const plantOf = (id: string | undefined): Plant | undefined => {
      const m = machine(id);
      return m && plantById(m.plantId);
    };
    const partnerOf = (id: string | undefined): Partner | undefined => {
      const m = machine(id);
      return m && partnerFor(m.plantId, data.assignments, model(m.modelId)?.partnerId);
    };
    // woher die werkstatt kommt: zuordnung des distributors oder, ohne zuordnung, partner des herstellers für das modell
    const partnerVia = (id: string | undefined): 'distributor' | 'manufacturer' | undefined => {
      const m = machine(id);
      if (!m) return undefined;
      return data.assignments[m.plantId] ? 'distributor' : 'manufacturer';
    };
    return { model, machine, modelOf, plantOf, partnerOf, partnerVia };
  }, [data]);

  // „vm-200 (fiktiv) · 200-2023-00417“
  const label = useCallback(
    (id: string | undefined) => {
      const serial = canonicalMachineId(id);
      const m = lookups.modelOf(serial);
      return m ? t('portal.machineLabel', { model: tl(m.name), serial }) : serial;
    },
    [lookups, t, tl],
  );

  // modelle und maschinen des gewählten herstellers: das portal zeigt nur eigene maschinen (entscheidung 09.12.)
  const own = useMemo(() => {
    const ownModels = modelsOf(data.models, brand.name);
    const ids = new Set(ownModels.map((m) => m.id));
    return { ownModels, ownMachines: data.machines.filter((m) => ids.has(m.modelId)), isOwn: (machineId: string | undefined) => ids.has(lookups.machine(machineId)?.modelId ?? '') };
  }, [data, brand, lookups]);

  return { ...data, ...lookups, ...own, label };
}

// speichert die zuordnung, ein leerer partner hebt sie auf
export async function saveAssignment(current: Assignments, plantId: string, partnerId: string): Promise<void> {
  const next = { ...current };
  if (partnerId) next[plantId] = partnerId;
  else delete next[plantId];
  await setMeta(ASSIGNMENTS_KEY, JSON.stringify(next));
}

// anleitung mit den regeln der maschine, an der gerade gearbeitet wird
export function useGuideMachine(base: Instruction | undefined) {
  const { models, machines, loading } = useMachines();
  const machine = base && machineFor(base, machines, models, activeMachine());
  const model = models.find((m) => m.id === machine?.modelId);
  const ins = useMemo(() => base && applyModelRules(base, model), [base, model]);
  return { ins, machine, model, loading };
}
