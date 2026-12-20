import type { Category, L10n, Level } from './types';
import { LEVELS } from './types';

// lernpfad nach task 3a und uc4: module mit übung und quiz, stufe 3 zusätzlich mit praxisprüfung

export interface Question {
  text: L10n;
  options: L10n[];
  // stelle der richtigen antwort
  correct: number;
  // kurze erklärung, ohne bewertung der person
  why: L10n;
}

export interface LearnModule {
  id: string;
  // ohne stufe: auffrischung für partner
  level?: Level;
  title: L10n;
  // anleitung für den übungsmodus
  guideId: string;
  questions: Question[];
}

export const QUESTION_COUNT = 3;
export const PASS_RIGHT = 2;

export interface ModuleProgress {
  practisedAt?: string;
  attempts: number;
  passedAt?: string;
}

export interface TrainingRecord {
  at: string;
  guideId: string;
  right: number;
  total: number;
  attempts: number;
  wrongParts: number;
  seconds: number;
  passed: boolean;
}

export interface Learning {
  modules: Record<string, ModuleProgress>;
  // letzte auswertung im vr-training
  training?: TrainingRecord;
  // praxisprüfung der stufe 3: tag und anleitung des bestandenen vr-trainings
  examPassedAt?: string;
  examGuideId?: string;
  // gebuchter termin im trainingszentrum, simuliert
  booking?: string;
  // tag, an dem eine stufe über den lernpfad bestanden wurde
  levels: Partial<Record<Level, string>>;
}

export const EMPTY_LEARNING: Learning = { modules: {}, levels: {} };

// ---- quiz ----

export interface QuizResult {
  right: number;
  total: number;
  passed: boolean;
}

export function gradeQuiz(questions: Question[], answers: (number | undefined)[]): QuizResult {
  const right = questions.filter((q, i) => answers[i] === q.correct).length;
  return { right, total: questions.length, passed: right >= PASS_RIGHT };
}

export const isAnswered = (questions: Question[], answers: (number | undefined)[]): boolean => questions.every((_, i) => answers[i] !== undefined);

// ---- fortschritt ----

const progressOf = (l: Learning, id: string): ModuleProgress => l.modules[id] ?? { attempts: 0 };
const withModule = (l: Learning, id: string, p: ModuleProgress): Learning => ({ ...l, modules: { ...l.modules, [id]: p } });

export function recordPractice(l: Learning, id: string, at: string): Learning {
  const p = progressOf(l, id);
  return withModule(l, id, { ...p, practisedAt: p.practisedAt ?? at });
}

// das quiz zählt erst nach der übung, einmal bestanden bleibt bestanden
export function recordQuiz(l: Learning, id: string, passed: boolean, at: string): Learning {
  const p = progressOf(l, id);
  if (!p.practisedAt) return l;
  return withModule(l, id, { ...p, attempts: p.attempts + 1, passedAt: p.passedAt ?? (passed ? at : undefined) });
}

// für die auffrischung: nach dem abschluss beginnt das modul von vorn
export function resetModule(l: Learning, id: string): Learning {
  const { [id]: _done, ...modules } = l.modules;
  return { ...l, modules };
}

// als praxisprüfung zählt ein vr-training einer aufgabe der kategorie b oder c, an jeder maschine:
// geprüft wird die methode (lockout zuerst, schritte in der toleranz), nicht die einzelne maschine
export const isExamTask = (task: { category: Category }): boolean => task.category !== 'A';

// bestanden gilt als praxisprüfung der stufe 3, ein späterer fehlversuch ändert daran nichts
export function recordTraining(l: Learning, record: TrainingRecord, isExam: (guideId: string) => boolean): Learning {
  const counts = !l.examPassedAt && record.passed && isExam(record.guideId);
  return {
    ...l,
    training: record,
    examPassedAt: counts ? record.at : l.examPassedAt,
    examGuideId: counts ? record.guideId : l.examGuideId,
  };
}

export interface StageStatus {
  // übungen, quizze und bei stufe 3 die praxisprüfung
  done: number;
  total: number;
  passed: boolean;
}

// stufe mit praxisprüfung
export const EXAM_LEVEL: Level = 3;

export function stageStatus(l: Learning, modules: LearnModule[], level: Level): StageStatus {
  const own = modules.filter((m) => m.level === level);
  const parts = own.flatMap((m) => {
    const p = progressOf(l, m.id);
    return [Boolean(p.practisedAt), Boolean(p.passedAt)];
  });
  if (level === EXAM_LEVEL) parts.push(Boolean(l.examPassedAt));
  const done = parts.filter(Boolean).length;
  return { done, total: parts.length, passed: own.length > 0 && done === parts.length };
}

// eine stufe, die das zertifikat schon als erreicht ausweist, gilt im lernpfad als anerkannt (übungen und quizze erledigt)
export const isStageRecognised = (current: Level, level: Level): boolean => level <= current;

// eine stufe ist offen, wenn die davor erreicht ist
export const isStageOpen = (current: Level, level: Level): boolean => level <= current + 1;

// nächster schritt im lernpfad: zuerst die noch nicht erreichte stufe, danach offene reste darunter
export type NextLearn = { kind: 'practice' | 'quiz'; module: LearnModule } | { kind: 'exam' };
export function nextLearnStep(current: Level, l: Learning, modules: LearnModule[]): NextLearn | null {
  const order = [...LEVELS].sort((a, b) => Number(a <= current) - Number(b <= current) || a - b);
  for (const level of order) {
    if (!isStageOpen(current, level)) continue;
    // anerkannte stufen sind erledigt, die praxisprüfung der stufe 3 bleibt eigene prüfung
    for (const m of isStageRecognised(current, level) ? [] : modules.filter((x) => x.level === level)) {
      const p = progressOf(l, m.id);
      if (!p.practisedAt) return { kind: 'practice', module: m };
      if (!p.passedAt) return { kind: 'quiz', module: m };
    }
    if (level === EXAM_LEVEL && !l.examPassedAt) return { kind: 'exam' };
  }
  return null;
}

// stufe des profils nach dem lernpfad, sie sinkt nie und überspringt keine stufe
export function levelAfter(current: Level, l: Learning, modules: LearnModule[]): Level {
  let level = current;
  while (level < 3 && stageStatus(l, modules, (level + 1) as Level).passed) level = (level + 1) as Level;
  return level;
}

// stufe mit zertifikat: die vorgabe der demo plus alles, was im lernpfad bestanden ist.
// eine von hand höher gesetzte stufe (entwicklerwerkzeuge) öffnet aufgaben, bekommt aber kein zertifikat
export function certifiedLevel(profileLevel: Level, base: Level, l: Learning, modules: LearnModule[]): Level {
  return Math.min(profileLevel, levelAfter(base, l, modules)) as Level;
}

// merkt sich den tag, an dem eine stufe bestanden wurde
export function stampLevels(l: Learning, modules: LearnModule[], at: string): Learning {
  const levels = { ...l.levels };
  for (const n of LEVELS) if (!levels[n] && stageStatus(l, modules, n).passed) levels[n] = at;
  return { ...l, levels };
}

// ---- speicher ----

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const day = (v: unknown): string | undefined => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : undefined);

// liest den gespeicherten fortschritt, kaputte einträge entfallen
export function parseLearning(json: string | null): Learning {
  if (json === null) return EMPTY_LEARNING;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return EMPTY_LEARNING;
  }
  if (!isObj(raw)) return EMPTY_LEARNING;
  const modules: Record<string, ModuleProgress> = {};
  for (const [id, p] of Object.entries(isObj(raw.modules) ? raw.modules : {})) {
    if (!isObj(p)) continue;
    modules[id] = { practisedAt: day(p.practisedAt), attempts: Number.isInteger(p.attempts) ? (p.attempts as number) : 0, passedAt: day(p.passedAt) };
  }
  const levels: Partial<Record<Level, string>> = {};
  for (const n of LEVELS) {
    const at = isObj(raw.levels) ? day(raw.levels[n]) : undefined;
    if (at) levels[n] = at;
  }
  const t = raw.training;
  const training = isObj(t) && day(t.at) && typeof t.guideId === 'string' ? (t as unknown as TrainingRecord) : undefined;
  const examGuideId = typeof raw.examGuideId === 'string' ? raw.examGuideId : undefined;
  return { modules, levels, training, examPassedAt: day(raw.examPassedAt), examGuideId, booking: day(raw.booking) };
}
