import { needsRemoteAcceptance } from './access';
import type { TaskRules } from './access';
import type { Instruction } from './instruction';

export type ProofKind = 'photo' | 'signoff';

// nachweis eines schritts, die regel des werks kommt aus der reparatursitzung
export interface StepProof {
  stepId: string;
  kind: ProofKind;
  createdAt: string;
  phoneBan: boolean;
  // werksgerät, pflicht für fotos bei handyverbot
  deviceNumber?: string;
  // name des schichtleiters, die pin wird nur geprüft und nie gespeichert
  signedBy?: string;
}

export type Requirement = 'lockout' | 'critical' | 'none';

type Steps = Pick<Instruction, 'steps'>;

// der erste schritt ist immer der lockout, unabhängig von seiner kennzeichnung (nfr09)
export function requirementFor(ins: Steps, index: number): Requirement {
  if (index === 0) return 'lockout';
  return ins.steps[index]?.critical ? 'critical' : 'none';
}

export interface ProofOptions {
  photo: boolean;
  // foto nur mit dem freigegebenen werksgerät und dessen nummer
  plantDevice: boolean;
  signoff: boolean;
}

// welche nachweise ein schritt im werk anbietet (nfr11)
export function proofOptions(requirement: Requirement, phoneBan: boolean): ProofOptions {
  return {
    // ein freiwilliges foto gibt es bei handyverbot nicht
    photo: requirement !== 'none' || !phoneBan,
    plantDevice: phoneBan,
    signoff: requirement === 'critical' && phoneBan,
  };
}

const filled = (v: string | undefined) => Boolean(v?.trim());

// das lockout-foto ist durch nichts ersetzbar, andere kritische schritte lassen bei handyverbot die abzeichnung zu
export function isValidProof(requirement: Requirement, proof: StepProof): boolean {
  const photoOk = proof.kind === 'photo' && (!proof.phoneBan || filled(proof.deviceNumber));
  const signoffOk = proof.kind === 'signoff' && proof.phoneBan && filled(proof.signedBy);
  if (requirement === 'lockout') return photoOk;
  if (requirement === 'critical') return photoOk || signoffOk;
  return true;
}

export function isStepProven(ins: Steps, index: number, proofs: StepProof[]): boolean {
  const requirement = requirementFor(ins, index);
  if (requirement === 'none') return true;
  const stepId = ins.steps[index].id;
  return proofs.some((p) => p.stepId === stepId && isValidProof(requirement, p));
}

// schritte, denen noch ein gültiger nachweis fehlt
export const missingSteps = (ins: Steps, proofs: StepProof[]): number[] =>
  ins.steps.map((_, i) => i).filter((i) => !isStepProven(ins, i, proofs));

// schritte ohne nachweispflicht, die der techniker noch nicht als erledigt bestätigt hat.
// reach ist der erste unbestätigte schritt (state/session.ts savedReach)
export const unconfirmedSteps = (ins: Steps, reach: number): number[] =>
  ins.steps.map((_, i) => i).filter((i) => i >= reach && requirementFor(ins, i) === 'none');

// abschluss erst, wenn jeder schritt nachgewiesen oder bestätigt ist, auch wer /complete/<id> direkt aufruft (befund b3)
export const canFinish = (ins: Steps, proofs: StepProof[], reach: number): boolean => missingSteps(ins, proofs).length === 0 && unconfirmedSteps(ins, reach).length === 0;

// weiter als bis zum ersten schritt ohne nachweis geht es nicht
export const maxReachableStep = (ins: Steps, proofs: StepProof[]): number =>
  missingSteps(ins, proofs)[0] ?? ins.steps.length - 1;

// ---- abschluss ----

export type CompletionStatus = 'done' | 'awaitingAcceptance' | 'accepted' | 'rejected';

// rote linie und kategorie c: fertig ist die aufgabe erst mit der abnahme durch einen meister
export const finishStatus = (task: TaskRules): CompletionStatus => (needsRemoteAcceptance(task) ? 'awaitingAcceptance' : 'done');

// im servicebuch steht nichts, was noch auf die abnahme wartet oder wiederholt werden muss
export const isInServiceLog = (status: CompletionStatus): boolean => status === 'done' || status === 'accepted';
export const isAuthorisedMaintenance = (status: CompletionStatus): boolean => status === 'accepted';

// ---- abzeichnung ----

// feste pin der demo, steht als hinweis im formular
export const DEMO_PIN = '1234';

export function checkSignOff(name: string, pin: string): 'name' | 'pin' | null {
  if (!filled(name)) return 'name';
  return pin === DEMO_PIN ? null : 'pin';
}
