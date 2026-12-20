import type { Instruction } from '../lib/instruction';
import { BS1_INSTRUCTIONS } from './bs1';
import { RA_INSTRUCTIONS } from './robot';
import { LC_INSTRUCTIONS } from './lc3015';
import { SG_INSTRUCTIONS } from './sg4';
import { BUILTIN_INSTRUCTIONS } from './instructions';

// alle mitgelieferten anleitungen: die lehrbeispiele der vm-200 und die der echten bs-1
export const LIBRARY: Instruction[] = [...BUILTIN_INSTRUCTIONS, ...BS1_INSTRUCTIONS, ...RA_INSTRUCTIONS, ...SG_INSTRUCTIONS, ...LC_INSTRUCTIONS];
