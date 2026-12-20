import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AppMark } from '../components/AppLogo';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { Notice } from '../components/ui';
import { withLockout } from '../data/lockout';
import { useInstructions } from '../data/repo';
import { setupFor } from '../data/training';
import { i18n } from '../i18n';
import { unlockAudio } from '../lib/audioUnlock';
import type { Instruction } from '../lib/instruction';
import { JURY_VERSION } from '../lib/juryResult';
import { watermarkText } from '../lib/knowhow';
import { emulationOption } from '../lib/questEmulation';
import { prime } from '../lib/sfx';
import { canSpeak, speak, stopSpeaking } from '../lib/speech';
import { applyTheme, storedTheme } from '../lib/theme';
import { canShow, evaluate, isRight, newTraining, taskBodyName, taskTodo, trainingReducer, trainingSteps } from '../lib/training';
import type { Evaluation, TrainingEvent, TrainingState } from '../lib/training';
import type { L10n, Lang } from '../lib/types';
import { NEW_SESSION, UJI_GUIDE, UJI_MACHINE, ujiSession } from '../lib/uji';
import { stepUtterance } from '../lib/voiceText';
import type { PanelButtonSpec, PanelContent } from '../scene/TextPanel';
import { TrainingCanvas } from '../scene/TrainingScene';
import { createTrainingStore, lowQuality } from '../scene/trainingStore';
import { juryDevice, newRunId, saveJuryRun } from '../state/jury';
import { deviceId } from '../state/watermark';
import { useVr } from '../state/xr';

// vr-testmodus für die jury: versteckte adresse /uji, ohne menü und ohne onboarding. wer die quest aufsetzt,
// landet nach „mulai“ in der werkstatt vor der bs-1. sprache indonesisch nur auf dieser seite, die gespeicherten
// einstellungen des geräts (sprache, rolle, lernstand) bleiben unverändert

const LANG: Lang = 'id';
const fixedT = i18n.getFixedT(LANG);
const t = (key: string, vars?: Record<string, unknown>): string => String(vars ? fixedT(key, vars as never) : fixedT(key));
const tl = (text: L10n): string => text[LANG];

// pause nach einem gelösten schritt, wie im training
const ADVANCE_MS = 1300;
// vorlesen: begrüßung kurz nach dem betreten, schritte nach dem erfolgston
const VOICE_WELCOME_MS = 1500;
const VOICE_STEP_MS = 900;
// so lange steht die gefahrenwarnung auf der tafel
const HAZARD_MS = 3500;
// ohne vr nach dieser zeit ein hinweis auf der seite
const NO_VR_MS = 3500;

export function UjiScreen() {
  const { items, loading } = useInstructions();
  const found = items.find((i) => i.id === UJI_GUIDE && i.machineId === UJI_MACHINE);

  // dunkel und ruhig, nur auf dieser seite. danach wieder die gewählte darstellung
  useEffect(() => {
    const root = document.documentElement;
    const lang = root.lang;
    root.dataset.mode = 'dark';
    root.lang = LANG;
    return () => {
      root.lang = lang;
      applyTheme(storedTheme());
    };
  }, []);

  return (
    <main className="fixed inset-0 z-40 overflow-hidden bg-canvas text-ink" data-area="learn">
      {found ? (
        <UjiRun ins={found} />
      ) : (
        <div className="flex h-full items-center justify-center p-6">
          {loading ? <p className="text-ink-soft">{t('uji.loading')}</p> : <Notice tone="warn">{t('guide.notFound')}</Notice>}
        </div>
      )}
    </main>
  );
}

function UjiRun({ ins: raw }: { ins: Instruction }) {
  const ins = useMemo(() => withLockout(raw), [raw.id]);
  const setup = useMemo(() => setupFor(ins), [ins]);
  const plan = useMemo(() => trainingSteps(ins, setup), [ins, setup]);
  const low = useMemo(lowQuality, []);
  const store = useMemo(createTrainingStore, []);
  const { supported, inVr } = useVr(store);
  // nur im emulator (?emulate=1): das skript steuert controller und sticks über den store
  useEffect(() => {
    if (emulationOption()) (window as unknown as { __bmXr?: typeof store }).__bmXr = store;
  }, [store]);

  const [session, send] = useReducer(ujiSession, NEW_SESSION);
  const { phase, reset } = session;
  const [state, rawDispatch] = useReducer((s: TrainingState, e: TrainingEvent | { type: 'restart' }) => (e.type === 'restart' ? newTraining(plan) : trainingReducer(plan, s, e)), plan, newTraining);
  const dispatch = useCallback((e: TrainingEvent) => rawDispatch(e), []);
  const [result, setResult] = useState<Evaluation | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [recenter, setRecenter] = useState(0);
  // die zeit läuft ab „mulai latihan“
  const started = useRef<{ at: string; perf: number } | null>(null);
  const run = useRef('');

  // hand im gefahrenbereich, solange die maschine lief: warnung auf der tafel, zählt in der auswertung (nur im lauf)
  const [hazardAt, setHazardAt] = useState(0);
  const live = phase === 'run';
  const liveRef = useRef(live);
  liveRef.current = live;
  const onHazard = useCallback(() => {
    send({ type: 'hazard' });
    if (liveRef.current) setHazardAt(Date.now());
  }, []);
  useEffect(() => {
    if (!hazardAt) return;
    const timer = setTimeout(() => setHazardAt(0), HAZARD_MS);
    return () => clearTimeout(timer);
  }, [hazardAt]);

  useEffect(() => {
    if (state.status !== 'done') return;
    const timer = setTimeout(() => rawDispatch({ type: 'advance' }), ADVANCE_MS);
    return () => clearTimeout(timer);
  }, [state.status, state.step]);

  // auswertung genau einmal je lauf, gespeichert ohne namen. die kennung J01, J02 … kommt vom server
  useEffect(() => {
    if (phase !== 'run' || state.status !== 'finished' || !started.current) return;
    const seconds = (performance.now() - started.current.perf) / 1000;
    const value = evaluate(state, seconds);
    setResult(value);
    send({ type: 'finish' });
    const id = run.current;
    void saveJuryRun({
      v: JURY_VERSION,
      run: id,
      guideId: ins.id,
      start: started.current.at,
      end: new Date().toISOString(),
      durationS: value.seconds,
      right: value.right,
      total: value.total,
      attempts: value.attempts,
      wrongParts: value.wrongParts,
      hazards: session.hazards,
      lockoutOk: isRight(state.results[0]),
      passed: value.passed,
      device: juryDevice(),
      app: __APP_VERSION__,
    }).then((c) => run.current === id && setCode(c));
  }, [phase, state, session.hazards, ins.id]);

  useEffect(
    () => () => {
      stopSpeaking();
      void store.getState().session?.end().catch(() => undefined);
    },
    [store],
  );
  useEffect(() => stopSpeaking(), [state.step, phase]);

  const beginRun = () => {
    stopSpeaking();
    run.current = newRunId();
    started.current = { at: new Date().toISOString(), perf: performance.now() };
    setHazardAt(0);
    setResult(null);
    setCode(null);
    rawDispatch({ type: 'restart' });
    send({ type: 'begin' });
  };
  // nächste person: alles zurück, wieder die begrüßung, ohne vr zu verlassen
  const nextPerson = () => {
    stopSpeaking();
    run.current = '';
    started.current = null;
    setHazardAt(0);
    setResult(null);
    setCode(null);
    rawDispatch({ type: 'restart' });
    send({ type: 'next' });
  };
  const realign = () => setRecenter((n) => n + 1);

  const enterVr = () => {
    // ton beim tipp freigeben: ansagen und rückmeldetöne spielen danach im headset ohne tipp
    unlockAudio();
    prime();
    void store.enterVR();
  };
  const [noVr, setNoVr] = useState(false);
  useEffect(() => {
    if (supported) return setNoVr(false);
    const timer = setTimeout(() => setNoVr(true), NO_VR_MS);
    return () => clearTimeout(timer);
  }, [supported]);

  const step = ins.steps[state.step];
  const todo = taskTodo(plan, state.step, state.task, setup, t);
  const bodyName = taskBodyName(plan, state.step, state.task, t);
  const welcomeLines = [t('uji.welcome.task'), t('uji.welcome.controls'), t('uji.welcome.safety')];

  // vorlesen im headset: die begrüßung beim betreten und nach „peserta berikutnya“, jeder schritt beim ersten erreichen
  const spoken = useRef('');
  useEffect(() => {
    if (!inVr) {
      spoken.current = '';
      return;
    }
    const key = result ? `result-${reset}` : phase === 'welcome' ? `welcome-${reset}` : `step-${reset}-${state.step}`;
    if (spoken.current === key) return;
    spoken.current = key;
    const parts = result
      ? [t(result.passed ? 'uji.praisePassed' : 'uji.praiseTried')]
      : phase === 'welcome'
        ? [t('uji.welcome.title'), ...welcomeLines]
        : [stepUtterance(step, LANG), todo];
    const timer = setTimeout(() => speak(parts, LANG, () => undefined), phase === 'welcome' && !result ? VOICE_WELCOME_MS : VOICE_STEP_MS);
    return () => clearTimeout(timer);
    // nur beim wechsel von phase, schritt und ergebnis, nicht bei jeder rückmeldung
  }, [inVr, phase, state.step, result, reset]);

  const listen = () => speak(phase === 'welcome' ? [t('uji.welcome.title'), ...welcomeLines] : [stepUtterance(step, LANG), todo], LANG, () => undefined);

  const watermark = useMemo(() => {
    const now = new Date();
    return watermarkText({ role: t('roles.technician'), device: deviceId(), date: now.toLocaleDateString('id-ID'), time: now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) });
  }, [reset, phase]);
  const corner = t('more.version', { version: __APP_VERSION__ });

  const danger = hazardAt > 0 && live;
  const r = state.results[state.step];
  const feedback = danger
    ? t('training.vr.danger')
    : state.status === 'done'
      ? t(r.shown ? 'training.shown' : 'training.ok')
      : state.status === 'retry'
        ? t('training.again')
        : state.wrongPart
          ? t('training.otherPart', { body: bodyName })
          : '';
  const tone: PanelContent['tone'] = danger ? 'danger' : state.status === 'done' ? 'ok' : state.status === 'retry' || state.wrongPart ? 'again' : 'info';

  const time = (s: number) => t('training.time', { minutes: Math.floor(s / 60), seconds: s % 60 });
  const panel: PanelContent = result
    ? {
        watermark,
        corner,
        progress: code ? t('uji.code', { code }) : tl(ins.title),
        share: 1,
        title: t('training.result'),
        text: [
          t(result.passed ? 'uji.praisePassed' : 'uji.praiseTried'),
          '',
          t('training.right', { right: result.right, total: result.total }),
          t('training.attempts', { count: result.attempts }),
          ...(session.hazards > 0 ? [t('training.vr.hazards', { count: session.hazards })] : []),
          time(result.seconds),
        ].join('\n'),
        hint: t(result.passed ? 'training.passed' : 'training.notPassed'),
        tone: result.passed ? 'ok' : 'info',
        large: true,
      }
    : phase === 'welcome'
      ? { watermark, corner, progress: t('uji.centre'), share: 0, title: t('uji.welcome.title'), text: welcomeLines.join('\n'), hint: '', tone: 'info', large: true }
      : {
          watermark,
          corner,
          progress: t('common.stepOf', { current: state.step + 1, total: plan.length }),
          share: (state.step + 1) / plan.length,
          title: tl(step.title),
          text: tl(step.text),
          hint: feedback || todo,
          tone,
        };

  const buttons: PanelButtonSpec[] = result
    ? [{ label: t('uji.next'), onPress: nextPerson, primary: true, wide: true }]
    : phase === 'welcome'
      ? [
          { label: t('uji.begin'), onPress: beginRun, primary: true, wide: true },
          ...(canSpeak() ? [{ label: t('guide.listen'), onPress: listen }] : []),
          { label: t('training.realign'), onPress: realign },
        ]
      : [
          ...(state.status === 'retry' ? [{ label: t('training.retry'), onPress: () => dispatch({ type: 'retry' }), primary: true }] : []),
          ...(canShow(state) ? [{ label: t('training.show'), onPress: () => dispatch({ type: 'show' }) }] : []),
          ...(canSpeak() ? [{ label: t('guide.listen'), onPress: listen }] : []),
          { label: t('training.realign'), onPress: realign },
        ];

  const labels = useMemo(
    () => ({ grab: t('training.vr.grab'), drop: t('training.vr.drop'), release: t('training.vr.release'), running: t('training.vr.running'), secured: t('training.vr.secured') }),
    [],
  );

  return (
    <>
      {/* die szene läuft immer mit, sichtbar erst im headset (der emulator zeigt sie hier) */}
      <div className={`absolute inset-0 ${inVr ? '' : 'pointer-events-none opacity-0'}`} aria-hidden={!inVr}>
        <ErrorBoundary fallback={<p className="p-4">{t('common.error')}</p>}>
          <TrainingCanvas
            store={store}
            plan={plan}
            setup={setup}
            modelId={ins.machineId}
            seated={false}
            recenter={recenter}
            low={low}
            state={state}
            panel={panel}
            buttons={buttons}
            dispatch={dispatch}
            labels={labels}
            onHazard={onHazard}
            uji={{ paused: phase !== 'run', reset }}
          />
        </ErrorBoundary>
      </div>
      {!inVr && (
        <div className="relative flex h-full flex-col items-center justify-center gap-6 p-6 text-center">
          <AppMark size={96} />
          <h1 className="max-w-xl text-3xl font-bold text-balance">{t('uji.title')}</h1>
          <p className="text-lg text-ink-soft">{t('uji.intro')}</p>
          <button type="button" className="btn btn-primary !min-h-20 w-full max-w-sm text-2xl" onClick={enterVr} disabled={!supported} data-uji-start>
            {t('uji.start')}
          </button>
          {noVr && (
            <div className="max-w-md">
              <Notice tone="info">{t('uji.noVr')}</Notice>
            </div>
          )}
          <p className="text-sm text-ink-soft">{corner}</p>
        </div>
      )}
    </>
  );
}
