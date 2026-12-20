import { describe, expect, it } from 'vitest';
import { BUILTIN_INSTRUCTIONS } from '../data/instructions';
import { LIBRARY } from '../data/library';
import { EXAM_GUIDE_ID, MODULES, REFRESHER_ID, certificateModel, isExamGuideId, moduleById } from '../data/modules';
import { BUILTIN_MODEL } from '../data/machines';
import {
  EMPTY_LEARNING,
  PASS_RIGHT,
  QUESTION_COUNT,
  gradeQuiz,
  isAnswered,
  isStageOpen,
  isStageRecognised,
  levelAfter,
  nextLearnStep,
  parseLearning,
  recordPractice,
  recordQuiz,
  recordTraining,
  resetModule,
  stageStatus,
  stampLevels,
} from './learning';
import type { Learning, TrainingRecord } from './learning';
import { LANGS, LEVELS } from './types';
import type { Level } from './types';

const at = '2026-11-29T06:00:00.000Z';
const later = '2026-11-30T06:00:00.000Z';
const pass = (l: Learning, id: string) => recordQuiz(recordPractice(l, id, at), id, true, at);
const passStage = (l: Learning, level: Level) => MODULES.filter((m) => m.level === level).reduce((x, m) => pass(x, m.id), l);
const training = (over: Partial<TrainingRecord> = {}): TrainingRecord => ({ at, guideId: EXAM_GUIDE_ID, right: 6, total: 6, attempts: 7, wrongParts: 0, seconds: 90, passed: true, ...over });

describe('lernmodule', () => {
  it('gibt es für jede stufe, dazu die auffrischung', () => {
    for (const n of LEVELS) expect(MODULES.some((m) => m.level === n)).toBe(true);
    expect(moduleById(REFRESHER_ID)?.level).toBeUndefined();
    expect(new Set(MODULES.map((m) => m.id)).size).toBe(MODULES.length);
  });

  it('haben eine anleitung und drei fragen mit genau einer richtigen antwort', () => {
    for (const m of MODULES) {
      expect(BUILTIN_INSTRUCTIONS.some((i) => i.id === m.guideId), m.id).toBe(true);
      expect(m.questions, m.id).toHaveLength(QUESTION_COUNT);
      for (const x of m.questions) {
        expect(x.options).toHaveLength(3);
        expect(x.options[x.correct]).toBeDefined();
      }
    }
  });

  it('sind in allen sprachen gefüllt und formell', () => {
    for (const m of MODULES) {
      for (const text of [m.title, ...m.questions.flatMap((x) => [x.text, x.why, ...x.options])]) {
        for (const lang of LANGS) expect(text[lang].trim(), m.id).not.toBe('');
        expect(text.de).not.toMatch(/(?<!\p{L})(du|dich|dir|dein\p{L}*)(?!\p{L})/iu);
        expect(text.id).not.toMatch(/(?<!\p{L})(kamu|kau|engkau)(?!\p{L})/iu);
      }
    }
  });

  it('die richtige antwort steht nicht immer an derselben stelle', () => {
    for (const m of MODULES) expect(new Set(m.questions.map((x) => x.correct)).size, m.id).toBe(3);
  });
});

describe('quiz', () => {
  const { questions } = MODULES[0];
  const right = questions.map((x) => x.correct);
  const wrong = right.map((c) => (c + 1) % 3);

  it('ist ab zwei von drei bestanden', () => {
    expect(PASS_RIGHT).toBe(2);
    expect(gradeQuiz(questions, right)).toEqual({ right: 3, total: 3, passed: true });
    expect(gradeQuiz(questions, [right[0], right[1], wrong[2]])).toEqual({ right: 2, total: 3, passed: true });
    expect(gradeQuiz(questions, [right[0], wrong[1], wrong[2]])).toEqual({ right: 1, total: 3, passed: false });
    expect(gradeQuiz(questions, [])).toEqual({ right: 0, total: 3, passed: false });
  });

  it('erkennt offene fragen', () => {
    expect(isAnswered(questions, [0, 1])).toBe(false);
    expect(isAnswered(questions, [0, 0, 0])).toBe(true);
  });
});

describe('fortschritt', () => {
  it('das quiz zählt erst nach der übung', () => {
    expect(recordQuiz(EMPTY_LEARNING, 'care', true, at)).toEqual(EMPTY_LEARNING);
    expect(pass(EMPTY_LEARNING, 'care').modules.care).toEqual({ practisedAt: at, attempts: 1, passedAt: at });
  });

  it('zählt versuche, bestanden bleibt bestanden', () => {
    let l = recordQuiz(recordPractice(EMPTY_LEARNING, 'care', at), 'care', false, at);
    expect(l.modules.care).toEqual({ practisedAt: at, attempts: 1, passedAt: undefined });
    l = recordQuiz(l, 'care', true, at);
    l = recordQuiz(l, 'care', false, later);
    expect(l.modules.care).toEqual({ practisedAt: at, attempts: 3, passedAt: at });
  });

  it('zeigt übung und quiz je stufe', () => {
    expect(stageStatus(EMPTY_LEARNING, MODULES, 2)).toEqual({ done: 0, total: 4, passed: false });
    expect(stageStatus(pass(EMPTY_LEARNING, 'knife'), MODULES, 2)).toEqual({ done: 2, total: 4, passed: false });
    expect(stageStatus(passStage(EMPTY_LEARNING, 2), MODULES, 2)).toEqual({ done: 4, total: 4, passed: true });
  });

  it('stufe 3 braucht zusätzlich die praxisprüfung', () => {
    const l = passStage(EMPTY_LEARNING, 3);
    expect(stageStatus(l, MODULES, 3)).toEqual({ done: 2, total: 3, passed: false });
    expect(levelAfter(2, l, MODULES)).toBe(2);
    const done = recordTraining(l, training(), isExamGuideId);
    expect(stageStatus(done, MODULES, 3).passed).toBe(true);
    expect(levelAfter(2, done, MODULES)).toBe(3);
  });

  // entscheidung 08.12.: die praxisprüfung zählt an jeder maschine (kategorie b oder c), weil sie die methode prüft.
  // vorher nur an der vm-200, dann hätte das vr-training der jury an der bs-1 kein zertifikat ergeben
  it('ein bestandenes training einer aufgabe der kategorie b oder c gilt als praxisprüfung, an jeder maschine', () => {
    expect(recordTraining(EMPTY_LEARNING, training({ passed: false }), isExamGuideId).examPassedAt).toBeUndefined();
    const knife = recordTraining(EMPTY_LEARNING, training({ guideId: 'vm-200-knife' }), isExamGuideId);
    expect(knife.examPassedAt).toBe(at);
    expect(knife.examGuideId).toBe('vm-200-knife');
    const passed = recordTraining(EMPTY_LEARNING, training(), isExamGuideId);
    expect(recordTraining(passed, training({ passed: false, at: later }), isExamGuideId).examPassedAt).toBe(at);
    // ein späteres bestehen an einer anderen maschine ändert tag und anleitung nicht
    expect(recordTraining(passed, training({ guideId: 'vm-200-knife', at: later }), isExamGuideId).examGuideId).toBe(EXAM_GUIDE_ID);
  });

  it('die hauptaufgabe jeder maschine zählt als praxisprüfung, eine aufgabe der kategorie a nie', () => {
    const main = LIBRARY.filter((i) => i.source === 'builtin' && i.category !== 'A');
    expect(new Set(main.map((i) => i.machineId)).size).toBeGreaterThanOrEqual(5);
    for (const ins of main) expect(isExamGuideId(ins.id), ins.id).toBe(true);
    for (const ins of LIBRARY.filter((i) => i.category === 'A')) expect(isExamGuideId(ins.id), ins.id).toBe(false);
    expect(isExamGuideId('gibt-es-nicht')).toBe(false);
  });

  it('die stufe steigt nacheinander und sinkt nie', () => {
    const all = recordTraining(passStage(passStage(EMPTY_LEARNING, 2), 3), training(), isExamGuideId);
    expect(levelAfter(1, all, MODULES)).toBe(3);
    const onlyThree = recordTraining(passStage(EMPTY_LEARNING, 3), training(), isExamGuideId);
    expect(levelAfter(1, onlyThree, MODULES)).toBe(1);
    expect(levelAfter(3, EMPTY_LEARNING, MODULES)).toBe(3);
  });

  it('schlägt den nächsten schritt vor, zuerst in der noch nicht erreichten stufe', () => {
    const next = (level: Level, l: Learning) => {
      const n = nextLearnStep(level, l, MODULES);
      return n && (n.kind === 'exam' ? 'exam' : `${n.kind}:${n.module.id}`);
    };
    expect(next(2, EMPTY_LEARNING)).toBe('practice:heating');
    expect(next(2, recordPractice(EMPTY_LEARNING, 'heating', at))).toBe('quiz:heating');
    expect(next(2, pass(EMPTY_LEARNING, 'heating'))).toBe('exam');
    // erreichte stufen gelten als anerkannt: ihre offenen module werden nicht mehr vorgeschlagen
    const top = recordTraining(pass(EMPTY_LEARNING, 'heating'), training(), isExamGuideId);
    expect(next(2, top)).toBeNull();
    expect(isStageRecognised(2, 1)).toBe(true);
    expect(isStageRecognised(2, 3)).toBe(false);
    expect(next(1, EMPTY_LEARNING)).toBe('practice:diagnosis');
    const all = recordTraining(passStage(passStage(passStage(EMPTY_LEARNING, 1), 2), 3), training(), isExamGuideId);
    expect(next(3, all)).toBeNull();
  });

  it('öffnet nur die nächste stufe', () => {
    expect([1, 2, 3].map((n) => isStageOpen(1, n as Level))).toEqual([true, true, false]);
    expect(isStageOpen(2, 3)).toBe(true);
  });

  it('merkt sich den tag des bestehens einmal', () => {
    const first = stampLevels(passStage(EMPTY_LEARNING, 1), MODULES, at);
    expect(first.levels).toEqual({ 1: at });
    expect(stampLevels(passStage(first, 2), MODULES, later).levels).toEqual({ 1: at, 2: later });
  });

  it('die auffrischung beginnt nach dem abschluss von vorn', () => {
    const l = pass(EMPTY_LEARNING, 'refresher:cv-teknik-maju');
    expect(resetModule(l, 'refresher:cv-teknik-maju')).toEqual(EMPTY_LEARNING);
    expect(stageStatus(l, MODULES, 1).done).toBe(0);
  });

  it('übersteht speichern und verwirft kaputte einträge', () => {
    const l = stampLevels(recordTraining(pass(EMPTY_LEARNING, 'care'), training(), isExamGuideId), MODULES, at);
    expect(parseLearning(JSON.stringify({ ...l, booking: later }))).toEqual({ ...l, booking: later });
    for (const bad of [null, '{', '3', '[]', '{"modules":4,"levels":[]}']) expect(parseLearning(bad).modules).toEqual({});
    expect(parseLearning('{"modules":{"care":{"practisedAt":"x","attempts":"y"}}}').modules.care).toEqual({ practisedAt: undefined, attempts: 0, passedAt: undefined });
  });
});

describe('maschinengruppe des zertifikats', () => {
  it('nennt bei stufe 3 die maschine der praxisprüfung, sonst die des lernpfads', () => {
    const bs1 = LIBRARY.find((i) => i.machineId !== BUILTIN_MODEL.id && i.category !== 'A')!;
    expect(certificateModel(3, bs1.id).id).toBe(bs1.machineId);
    expect(certificateModel(2, bs1.id).id).toBe(BUILTIN_MODEL.id);
    expect(certificateModel(3, undefined).id).toBe(BUILTIN_MODEL.id);
    expect(certificateModel(3, 'gibt-es-nicht').id).toBe(BUILTIN_MODEL.id);
  });
});
