import { useCallback, useSyncExternalStore } from 'react';
import { MODULES, isExamGuideId } from '../data/modules';
import { storedGet, storedSet } from '../i18n';
import { certifiedLevel, levelAfter, parseLearning, recordPractice, recordQuiz, recordTraining, resetModule, stampLevels } from '../lib/learning';
import type { Learning, TrainingRecord } from '../lib/learning';
import { DEFAULT_PROFILE } from '../lib/profile';
import type { Level } from '../lib/types';
import { demoCertificate } from './certificate';
import { useSettings } from './settings';

// lernfortschritt auf diesem gerät
const KEY = 'bm.learning';
const EVENT = 'bm:learning';

let cached: { json: string | null; value: Learning } | null = null;
export function currentLearning(): Learning {
  const json = storedGet(KEY);
  if (!cached || cached.json !== json) cached = { json, value: parseLearning(json) };
  return cached.value;
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

// stufe, für die es ein zertifikat gibt, und die eingestellte stufe zum vergleich
export function useCertifiedLevel(): { level: Level; certified: Level } {
  const learning = useSyncExternalStore(subscribe, currentLearning, currentLearning);
  const { level } = useSettings().profile;
  return { level, certified: certifiedLevel(level, DEFAULT_PROFILE.level, learning, MODULES) };
}

export function useLearning() {
  const learning = useSyncExternalStore(subscribe, currentLearning, currentLearning);
  const { profile, setProfile } = useSettings();

  // nach jeder änderung: bestandene stufen merken und das profil anheben
  const update = useCallback(
    (change: (l: Learning, at: string) => Learning) => {
      const at = new Date().toISOString();
      const next = stampLevels(change(currentLearning(), at), MODULES, at);
      storedSet(KEY, JSON.stringify(next));
      const level = levelAfter(profile.level, next, MODULES);
      if (level !== profile.level) {
        demoCertificate();
        setProfile({ ...profile, level });
      }
      window.dispatchEvent(new Event(EVENT));
    },
    [profile, setProfile],
  );

  return {
    learning,
    practised: (id: string) => update((l, at) => recordPractice(l, id, at)),
    quizDone: (id: string, passed: boolean) => update((l, at) => recordQuiz(l, id, passed, at)),
    reset: (id: string) => update((l) => resetModule(l, id)),
    trainingDone: (record: TrainingRecord) => update((l) => recordTraining(l, record, isExamGuideId)),
    book: (iso: string | undefined) => update((l) => ({ ...l, booking: iso })),
  };
}
