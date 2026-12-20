import { useCallback, useEffect, useState } from 'react';
import { findOpenSession, listProofs, startSession } from '../db/store';
import type { Instruction } from '../lib/instruction';
import type { StepProof } from '../lib/proof';
import { decideEntry } from '../lib/session';
import type { RepairSession } from '../lib/session';

// werte dieses fensters, sie überstehen neuladen und den wechsel zur hilfe
function read(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    // speicher kann gesperrt sein
  }
}

const sessionKey = (instructionId: string) => `bm.session.${instructionId}`;

export const activeSessionId = (instructionId: string) => read(sessionKey(instructionId));
export const setActiveSession = (instructionId: string, id: string | null) => {
  write(sessionKey(instructionId), id);
  // nach dem abschluss gibt es nichts mehr, wozu die hilfe zurückführen könnte
  if (id === null && helpContext()?.instructionId === instructionId) write('bm.help', null);
};

// zuletzt geöffneter schritt einer sitzung
const stepKey = (sessionId: string) => `bm.step.${sessionId}`;
export const savedStep = (sessionId: string): number => {
  const n = Number(read(stepKey(sessionId)) ?? 0);
  return Number.isInteger(n) && n >= 0 ? n : 0;
};
export const saveStep = (sessionId: string, index: number) => write(stepKey(sessionId), String(index));

// schritte ohne nachweis bestätigt der techniker. gespeichert wird der erste noch nicht bestätigte schritt
const reachKey = (sessionId: string) => `bm.reach.${sessionId}`;
export const savedReach = (sessionId: string): number => {
  const n = Number(read(reachKey(sessionId)) ?? 0);
  return Number.isInteger(n) && n >= 0 ? n : 0;
};
export const saveReach = (sessionId: string, index: number) => write(reachKey(sessionId), String(index));

// zuletzt gescannte maschine. die startseite schlägt sie auch nach einem neustart wieder vor
export const activeMachine = () => read('bm.machine');
export const setActiveMachine = (serial: string) => {
  write('bm.machine', serial);
  try {
    localStorage.setItem('bm.lastMachine', serial);
  } catch {
    // speicher gesperrt
  }
};
export const lastMachine = (): string | null => {
  try {
    return localStorage.getItem('bm.lastMachine');
  } catch {
    return null;
  }
};

// maschine und schritt, zu denen hilfe gesucht wird
export interface HelpContext {
  machineId?: string;
  instructionId: string;
  step: number;
}

export const setHelpContext = (ctx: HelpContext) => write('bm.help', JSON.stringify(ctx));

export function helpContext(): HelpContext | null {
  try {
    const raw = JSON.parse(read('bm.help') ?? 'null') as Partial<HelpContext> | null;
    if (typeof raw?.instructionId !== 'string' || typeof raw.step !== 'number') return null;
    const machineId = typeof raw.machineId === 'string' ? raw.machineId : undefined;
    return { machineId, instructionId: raw.instructionId, step: raw.step };
  } catch {
    return null;
  }
}

type State =
  | { status: 'loading' }
  // ältere offene reparatur mit nachweisen gefunden
  | { status: 'ask'; session: RepairSession }
  | { status: 'ready'; session: RepairSession; proofs: StepProof[] }
  // ohne speicher sind keine nachweise möglich, der lockout bleibt dann gesperrt
  | { status: 'unavailable' };

export interface SessionPlant {
  plantId?: string;
  phoneBan: boolean;
}

export function useRepairSession(ins: Instruction | undefined, machineId: string | undefined, plant: SessionPlant, enabled: boolean) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const instructionId = ins?.id;
  // gilt nur für neue sitzungen, eine laufende behält ihre regel
  const { plantId, phoneBan } = plant;

  const begin = useCallback(async (): Promise<State> => {
    const session = await startSession(instructionId!, machineId!, { plantId, phoneBan });
    setActiveSession(session.instructionId, session.id);
    return { status: 'ready', session, proofs: [] };
  }, [instructionId, machineId, plantId, phoneBan]);

  const resume = useCallback(async (session: RepairSession): Promise<State> => {
    const proofs = await listProofs(session.id);
    setActiveSession(session.instructionId, session.id);
    return { status: 'ready', session, proofs };
  }, []);

  useEffect(() => {
    if (!enabled || !instructionId || !machineId) return;
    let alive = true;
    const enter = async (): Promise<State> => {
      const open = await findOpenSession(instructionId, machineId);
      const count = open ? (await listProofs(open.id)).length : 0;
      const decision = decideEntry(open, activeSessionId(instructionId), count);
      if (decision === 'start' || !open) return begin();
      return decision === 'resume' ? resume(open) : { status: 'ask', session: open };
    };
    enter().then(
      (s) => alive && setState(s),
      () => alive && setState({ status: 'unavailable' }),
    );
    return () => {
      alive = false;
    };
  }, [enabled, instructionId, machineId, begin, resume]);

  const run = (next: Promise<State>) => void next.then(setState, () => setState({ status: 'unavailable' }));

  return {
    state,
    startNew: () => run(begin()),
    continueOpen: () => state.status === 'ask' && run(resume(state.session)),
    // ein neuer nachweis ersetzt den alten desselben schritts
    addProof: (proof: StepProof) =>
      setState((s) =>
        s.status === 'ready' ? { ...s, proofs: [...s.proofs.filter((p) => p.stepId !== proof.stepId), proof] } : s,
      ),
  };
}
