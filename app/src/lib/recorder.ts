import { thinTransforms } from './instruction';
import type { CameraPose, Instruction, Step, Transform } from './instruction';
import { MIN_LEVEL } from './access';
import { simulateTranslation } from './translate';
import type { Category, L10n, PartId } from './types';

// ein schritt im recorder, texte nur auf deutsch
export interface DraftStep {
  id: string;
  titleDe: string;
  textDe: string;
  safetyDe: string;
  critical: boolean;
  part: PartId;
  camera: CameraPose;
  transforms: Transform[];
  durationMs: number;
}

export interface DraftMeta {
  id: string;
  machineId: string;
  errorCode: string;
  category: Category;
  redLine: boolean;
  title: L10n;
  author: string;
  createdAt: string;
}

export const isStepComplete = (s: DraftStep): boolean => s.titleDe.trim() !== '' && s.textDe.trim() !== '';

// macht aus den entwürfen eine anleitung, englisch und indonesisch kommen aus dem simulierten glossar
export function buildInstruction(steps: DraftStep[], meta: DraftMeta): Instruction {
  const built: Step[] = steps.map((s) => ({
    id: s.id,
    title: simulateTranslation(s.titleDe || '…'),
    text: simulateTranslation(s.textDe || '…'),
    safety: s.safetyDe.trim() ? simulateTranslation(s.safetyDe) : undefined,
    critical: s.critical || undefined,
    part: s.part,
    camera: s.camera,
    durationMs: s.durationMs,
    transforms: thinTransforms(s.transforms),
  }));
  return {
    formatVersion: 2,
    id: meta.id,
    machineId: meta.machineId,
    errorCode: meta.errorCode,
    category: meta.category,
    requiredLevel: MIN_LEVEL[meta.category],
    // rote linie gibt es nur in kategorie c
    redLine: meta.redLine && meta.category === 'C',
    title: meta.title,
    source: 'recorded',
    review: 'draft',
    author: meta.author,
    translationSimulated: true,
    placeholder: false,
    createdAt: meta.createdAt,
    steps: built,
  };
}
