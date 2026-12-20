import type { Instruction } from '../lib/instruction';
import type { ToolKind, TrainingSetup } from '../lib/training';
import type { Pose, Vec3 } from '../lib/types';
import { BS1, BS1_ID } from './bs1';
import { RA, RA_ID } from './robot';
import { LC, LC_ID } from './lc3015';
import { SG, SG_ID } from './sg4';
import { HOME_POSES, IDENTITY } from './parts';

const pose = (position: Vec3): Pose => ({ position, rotation: IDENTITY });

// hauptschalter vorn am schaltschrank, knebel senkrecht heißt ein
export const MAIN_SWITCH: Pose = pose([-1, 0.78, 0.3]);

// schritte ohne bewegtes bauteil: ein werkzeug wird zur markierten stelle gebracht
const TOOLS: Record<string, ToolKind> = {
  'vm-200-e204/s4': 'cloth',
  'vm-200-cleaning/s3': 'cloth',
  'vm-200-knife/s3': 'hex_key',
  'vm-200-heating/s3': 'meter',
  ...BS1.tools,
  ...RA.tools,
  ...SG.tools,
  ...LC.tools,
};

export const TRAINING_SETUP: TrainingSetup = {
  home: HOME_POSES,
  lockout: { kind: 'switch', mainSwitch: MAIN_SWITCH, switchOff: -90, padlockStart: pose([-0.5, 0.9, 0.5]), padlockTarget: pose([-1, 0.64, 0.35]) },
  tools: TOOLS,
  toolStart: [0.42, 0.08, 0.3],
  toolTarget: [0, 0.02, 0.14],
};

// bs-1: lockout heißt netzstecker ziehen und an den markierten platz legen (entscheidung des teams)
export const BS1_TRAINING_SETUP: TrainingSetup = {
  ...TRAINING_SETUP,
  lockout: { kind: 'plug', body: 'bs_plug', target: pose(BS1.lockout.plugTarget) },
  // werkzeug auf dem tisch neben dem bauteil
  toolStart: [0.3, -0.25, 0.25],
  toolTarget: [0, 0.03, 0.05],
};

// ra-6: lockout heißt netzstecker der steuerung ziehen und an den markierten platz legen
export const RA_TRAINING_SETUP: TrainingSetup = {
  ...TRAINING_SETUP,
  lockout: { kind: 'plug', body: 'ra_plug', target: pose(RA.lockout.plugTarget) },
  toolStart: [0.3, -0.25, 0.25],
  toolTarget: [0, 0.03, 0.05],
};

// sg-4000: lockout heißt stecker des verbrauchers ziehen und an den markierten platz legen
export const SG_TRAINING_SETUP: TrainingSetup = {
  ...TRAINING_SETUP,
  lockout: { kind: 'plug', body: 'sg_plug', target: pose(SG.lockout.plugTarget) },
  toolStart: [0.3, -0.25, 0.25],
  toolTarget: [0, 0.03, 0.05],
};

// lc-3015: lockout heißt netzstecker der anlage ziehen und an den markierten platz legen
export const LC_TRAINING_SETUP: TrainingSetup = {
  ...TRAINING_SETUP,
  lockout: { kind: 'plug', body: 'lc_plug', target: pose(LC.lockout.plugTarget) },
  toolStart: [0.3, -0.25, 0.25],
  toolTarget: [0, 0.03, 0.05],
};

const SETUPS: Record<string, TrainingSetup> = { [BS1_ID]: BS1_TRAINING_SETUP, [RA_ID]: RA_TRAINING_SETUP, [SG_ID]: SG_TRAINING_SETUP, [LC_ID]: LC_TRAINING_SETUP };

export const setupFor = (ins: Pick<Instruction, 'machineId'>): TrainingSetup => SETUPS[ins.machineId] ?? TRAINING_SETUP;
