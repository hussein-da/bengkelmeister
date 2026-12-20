import { HOME_POSES } from '../data/parts';
import { poseAt } from './instruction';
import type { Instruction } from './instruction';
import type { LiveBuffer } from './liveBuffer';
import { sampleGhost, samplePartPoses } from './recordingSession';
import type { GhostFrame, SessionRecording } from './recordingSession';
import type { PartId, Pose } from './types';

// abspielen einer aufnahme oder eines schritts, die uhr wird von außen gegeben
export interface Playback {
  // hände und kopf zum jetzigen zeitpunkt
  ghost(): GhostFrame | null;
  // posen der bauteile zum jetzigen zeitpunkt
  poses(): Record<PartId, Pose>;
  // vergangene zeit der aktuellen runde in millisekunden
  elapsed(): number;
}

const PAUSE_BETWEEN_LOOPS_MS = 2000;

// aufnahme einer ganzen sitzung, nach dem ende beginnt sie nach einer pause von vorn
export function sessionPlayback(session: SessionRecording, clock: () => number, startAt: number, loop = true): Playback {
  const span = session.durationMs + PAUSE_BETWEEN_LOOPS_MS;
  const time = () => {
    const raw = Math.max(0, clock() - startAt);
    return loop ? raw % span : Math.min(raw, session.durationMs);
  };
  return {
    ghost: () => sampleGhost(session.frames, time()),
    poses: () => samplePartPoses(session.frames, time(), HOME_POSES),
    elapsed: time,
  };
}

// ein schritt der gespeicherten anleitung mit den handbewegungen des meisters
export function stepPlayback(ins: Instruction, stepIndex: number, clock: () => number, startAt: number): Playback {
  const step = ins.steps[stepIndex];
  const duration = step ? Math.max(step.durationMs, 500) : 500;
  const span = duration + PAUSE_BETWEEN_LOOPS_MS;
  const time = () => Math.max(0, clock() - startAt) % span;
  return {
    ghost: () => (step?.ghost ? sampleGhost(step.ghost, Math.min(time(), duration)) : null),
    poses: () => poseAt(ins, stepIndex, Math.min(time(), duration), HOME_POSES),
    elapsed: time,
  };
}

// live empfangene haltungen des meisters aus dem puffer
export function livePlayback(buffer: LiveBuffer, clock: () => number, startedAt: number): Playback {
  return {
    ghost: () => buffer.get(clock()),
    poses: () => ({ ...HOME_POSES, ...buffer.latestParts() }),
    elapsed: () => Math.max(0, clock() - startedAt),
  };
}
