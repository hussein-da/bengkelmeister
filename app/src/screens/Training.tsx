import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { prime } from '../lib/sfx';
import { unlockAudio } from '../lib/audioUnlock';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { Icon } from '../components/Icon';
import { SafetyNote } from '../components/SafetyNote';
import { Disclosure, Notice, PageTitle, Skeleton } from '../components/ui';
import { Watermark } from '../components/Watermark';
import { withLockout } from '../data/lockout';
import { isExamGuideId } from '../data/modules';
import { useInstructions } from '../data/repo';
import { setupFor } from '../data/training';
import type { Instruction } from '../lib/instruction';
import { canSpeak, speak, stopSpeaking, voiceAvailable } from '../lib/speech';
import { stepUtterance } from '../lib/voiceText';
import { canShow, evaluate, newTraining, taskBodyName, taskTodo, trainingReducer, trainingSteps } from '../lib/training';
import type { Evaluation, TrainingEvent, TrainingState } from '../lib/training';
import { navigate } from '../router';
import { DebugOverlay, debugEnabled, debugStats } from '../scene/debug';
import { vrStats } from '../scene/Grab';
import { audioUnlocked } from '../lib/audioUnlock';
import { TrainingCanvas } from '../scene/TrainingScene';
import { createTrainingStore, lowQuality } from '../scene/trainingStore';
import type { PanelContent } from '../scene/TextPanel';
import { useLearning } from '../state/learning';
import { useSettings, useT } from '../state/settings';
import { useWatermark } from '../state/watermark';
import { useVr } from '../state/xr';

// pause nach einem gelösten schritt, damit die rückmeldung zu sehen ist
const ADVANCE_MS = 1300;
// vorlesen: nach dem betreten erst umsehen lassen, beim schrittwechsel nach dem erfolgston
const VOICE_FIRST_MS = 3000;
const VOICE_STEP_MS = 900;
const VOICE_KEY = 'bm.vrVoice';
// so lange steht die gefahrenwarnung auf der tafel
const HAZARD_MS = 3500;

// sitzmodus aus dem link (?seated=1) oder vom schalter, gilt für dieses fenster
const SEATED_KEY = 'bm.seated';
function initialSeated(): boolean {
  const q = new URLSearchParams(location.search);
  if (q.get('seated') === '1' || q.get('sitzen') === '1') return true;
  try {
    return sessionStorage.getItem(SEATED_KEY) === '1';
  } catch {
    return false;
  }
}

export function TrainingScreen({ guideId, machineId }: { guideId: string; machineId?: string }) {
  const { t } = useT();
  const { items, loading } = useInstructions();
  // im direktlink muss die aufgabe zur maschine passen
  const found = items.find((i) => i.id === guideId && (!machineId || i.machineId === machineId));
  if (!found) return loading ? <Skeleton lines={3} /> : <Notice tone="warn">{t('guide.notFound')}</Notice>;
  return <Training ins={found} />;
}

function Training({ ins: raw }: { ins: Instruction }) {
  const { t, tl, lang } = useT();
  const { profile, trainingDone } = useTraining();
  const ins = useMemo(() => withLockout(raw), [raw.id]);
  const setup = useMemo(() => setupFor(ins), [ins]);
  const plan = useMemo(() => trainingSteps(ins, setup), [ins, setup]);
  const low = useMemo(lowQuality, []);
  const store = useMemo(createTrainingStore, []);
  const [seated, setSeatedState] = useState(initialSeated);
  const setSeated = (on: boolean) => {
    setSeatedState(on);
    try {
      sessionStorage.setItem(SEATED_KEY, on ? '1' : '0');
    } catch {
      // nur für diese seite
    }
  };
  const [recenter, setRecenter] = useState(0);
  const realign = () => setRecenter((n) => n + 1);
  const { supported, inVr } = useVr(store);
  const watermark = useWatermark();
  const [state, rawDispatch] = useReducer((s: TrainingState, e: TrainingEvent | { type: 'restart' }) => (e.type === 'restart' ? newTraining(plan) : trainingReducer(plan, s, e)), plan, newTraining);
  const startedAt = useRef<number | null>(null);
  const [result, setResult] = useState<Evaluation | null>(null);
  const [voiceMissing, setVoiceMissing] = useState(false);
  // automatisch vorlesen im headset, abschaltbar auf der tafel (gilt für dieses fenster)
  const [autoVoice, setAutoVoiceState] = useState(() => {
    try {
      return sessionStorage.getItem(VOICE_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const setAutoVoice = (on: boolean) => {
    setAutoVoiceState(on);
    if (!on) stopSpeaking();
    try {
      sessionStorage.setItem(VOICE_KEY, on ? '1' : '0');
    } catch {
      // nur für diese seite
    }
  };
  // hand im gefahrenbereich, solange die maschine lief: warnung auf der tafel, zählt in der auswertung
  const [hazardAt, setHazardAt] = useState(0);
  const hazards = useRef(0);
  const onHazard = useCallback(() => {
    hazards.current++;
    setHazardAt(Date.now());
  }, []);
  useEffect(() => {
    if (!hazardAt) return;
    const timer = setTimeout(() => setHazardAt(0), HAZARD_MS);
    return () => clearTimeout(timer);
  }, [hazardAt]);

  // die zeit beginnt mit dem ersten griff
  const dispatch = useCallback((e: TrainingEvent) => {
    startedAt.current ??= performance.now();
    rawDispatch(e);
  }, []);

  useEffect(() => {
    if (state.status !== 'done') return;
    const timer = setTimeout(() => rawDispatch({ type: 'advance' }), ADVANCE_MS);
    return () => clearTimeout(timer);
  }, [state.status, state.step]);

  // auswertung genau einmal je durchgang speichern
  const saved = useRef(false);
  useEffect(() => {
    if (state.status !== 'finished' || saved.current) return;
    saved.current = true;
    const value = evaluate(state, (performance.now() - (startedAt.current ?? performance.now())) / 1000);
    setResult(value);
    trainingDone({ ...value, at: new Date().toISOString(), guideId: ins.id });
  }, [state, ins.id, trainingDone]);

  useEffect(
    () => () => {
      stopSpeaking();
      void store.getState().session?.end().catch(() => undefined);
    },
    [store],
  );
  useEffect(() => stopSpeaking(), [state.step]);
  // am handy liegt die auswertung unter dem bild
  useEffect(() => {
    if (result) document.getElementById('result-h')?.scrollIntoView({ block: 'center' });
  }, [result]);

  const restart = () => {
    saved.current = false;
    hazards.current = 0;
    setHazardAt(0);
    startedAt.current = null;
    setResult(null);
    rawDispatch({ type: 'restart' });
  };

  const step = ins.steps[state.step];
  const bodyName = taskBodyName(plan, state.step, state.task, t);
  const todo = taskTodo(plan, state.step, state.task, setup, t);
  const progress = t('common.stepOf', { current: state.step + 1, total: plan.length });
  const r = state.results[state.step];

  const danger = hazardAt > 0 && !result;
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
  const summary = result
    ? [
        t('training.right', { right: result.right, total: result.total }),
        t('training.attempts', { count: result.attempts }),
        t('training.wrongParts', { count: result.wrongParts }),
        ...(hazards.current > 0 ? [t('training.vr.hazards', { count: hazards.current })] : []),
        time(result.seconds),
      ]
    : [];
  const verdict = result ? t(result.passed ? 'training.passed' : 'training.notPassed') : '';

  // ?debug=1: im headset auf der tafel, was ankommt (controller, tasten, ton). so lässt sich ein fehler an der quest ablesen
  const debug = useMemo(debugEnabled, []);
  const [diag, setDiag] = useState('');
  useEffect(() => {
    if (!debug || !inVr) return;
    const id = setInterval(() => {
      const xr = store.getState();
      const inputs = xr.session ? [...xr.session.inputSources].map((i) => `${i.handedness[0]}:${i.hand ? 'hand' : (i.profiles[0] ?? '?')}`).join(' ') : '';
      setDiag(
        `fps ${Math.round(debugStats.fps)} | Eingaben ${inputs || 'keine'} | Modelle ${xr.inputSourceStates.length} | Tasten ${vrStats.presses} | gegriffen ${vrStats.grabs} | Ton ${audioUnlocked() ? 'frei' : 'gesperrt'}`,
      );
    }, 1000);
    return () => clearInterval(id);
  }, [debug, inVr, store]);
  // die version oben rechts zeigt im headset, ob der neue stand läuft
  const corner = t('more.version', { version: __APP_VERSION__ });
  const withDiag = (text: string) => (debug && diag ? `${text}\n\n${diag}` : text);

  const panel: PanelContent = result
    ? { watermark, corner, progress: tl(ins.title), share: 1, title: t('training.result'), text: withDiag(summary.join('\n')), hint: verdict, tone: result.passed ? 'ok' : 'info' }
    : { watermark, corner, progress, share: (state.step + 1) / plan.length, title: tl(step.title), text: withDiag(tl(step.text)), hint: feedback || todo, tone };

  const listen = () => {
    // schritt und auftrag als zwei ansagen, beide vorab erzeugt (scripts/voice.ts)
    const parts = [stepUtterance(step, lang), todo];
    if (!voiceAvailable(lang, parts)) {
      setVoiceMissing(true);
      return;
    }
    setVoiceMissing(false);
    speak(parts, lang, () => undefined);
  };
  const exitVr = () => void store.getState().session?.end();
  // ton freigeben beim tipp auf „vr-sitzung starten“: ansagen und rückmeldetöne spielen danach im headset ohne tipp
  const enterVr = () => {
    unlockAudio();
    prime();
    void store.enterVR();
  };

  // im headset liest die app jeden schritt beim ersten erreichen einmal vor: schritt und auftrag.
  // beim betreten erst nach einer pause (man soll sich zuerst umsehen), beim schrittwechsel nach dem erfolgston.
  // am bildschirm bleibt es beim knopf „vorlesen“, im headset lässt es sich auf der tafel abschalten
  const spoken = useRef(-1);
  const entered = useRef(0);
  useEffect(() => {
    if (!inVr) {
      spoken.current = -1;
      entered.current = 0;
      return;
    }
    if (!autoVoice || result || spoken.current === state.step) return;
    const first = entered.current === 0;
    entered.current = 1;
    spoken.current = state.step;
    const timer = setTimeout(() => speak([stepUtterance(step, lang), todo], lang, () => undefined), first ? VOICE_FIRST_MS : VOICE_STEP_MS);
    return () => clearTimeout(timer);
    // nur beim schrittwechsel und beim betreten, nicht bei jeder rückmeldung
  }, [inVr, state.step, result, autoVoice]);

  const buttons = result
    ? [
        { label: t('training.repeat'), onPress: restart, primary: true },
        { label: t('recorder.exitVr'), onPress: exitVr },
      ]
    : [
        ...(state.status === 'retry' ? [{ label: t('training.retry'), onPress: () => dispatch({ type: 'retry' }), primary: true }] : []),
        ...(canShow(state) ? [{ label: t('training.show'), onPress: () => dispatch({ type: 'show' }) }] : []),
        ...(canSpeak() ? [{ label: t('guide.listen'), onPress: listen }] : []),
        { label: t(autoVoice ? 'training.vr.voiceOff' : 'training.vr.voiceOn'), onPress: () => setAutoVoice(!autoVoice) },
        { label: t('training.realign'), onPress: realign },
        { label: t('recorder.exitVr'), onPress: exitVr },
      ];

  const vrLabels = useMemo(
    () => ({ grab: t('training.vr.grab'), drop: t('training.vr.drop'), release: t('training.vr.release'), running: t('training.vr.running'), secured: t('training.vr.secured') }),
    [t],
  );

  const exam = isExamGuideId(ins.id);
  return (
    <div className="space-y-4">
      <Watermark />
      <DebugOverlay />
      <div className="flex items-start gap-1">
        <button type="button" className="icon-btn -ml-3" aria-label={t('common.back')} onClick={() => navigate('/training')}>
          <Icon name="back" />
        </button>
        <div className="min-w-0 flex-1 pt-1">
          <PageTitle eyebrow={t('training.title')} hint={t(exam ? 'training.examNote' : 'training.note')}>
            {tl(ins.title)}
          </PageTitle>
        </div>
      </div>

      <div className="viewer h-[56dvh] max-h-[40rem] min-h-80" role="application" aria-label={t('guide.model')}>
        {/* schwebendes feld mit aufgabe und rückmeldung, im headset eine tafel im raum */}
        {!result && (
          <div className={`pointer-events-none absolute inset-x-2 top-2 z-10 rounded-[var(--radius)] border-2 bg-surface px-3 py-2 ${tone === 'ok' ? 'border-ok' : 'border-brand'}`}>
            <p className="text-sm">{progress}</p>
            <p className="font-bold">{feedback || todo}</p>
          </div>
        )}
        <ErrorBoundary fallback={<p className="p-4">{t('common.error')}</p>}>
          <TrainingCanvas
            store={store}
            plan={plan}
            setup={setup}
            modelId={ins.machineId}
            seated={seated}
            recenter={recenter}
            low={low}
            state={state}
            panel={panel}
            buttons={buttons}
            dispatch={dispatch}
            labels={vrLabels}
            onHazard={onHazard}
          />
        </ErrorBoundary>
        {/* nochmal und vr direkt am bild, damit der übungskreislauf ohne scrollen läuft */}
        {(state.status === 'retry' || supported) && !result && (
          <div className="viewer-overlay right-3 bottom-3 left-3 flex-wrap justify-end">
            {state.status === 'retry' && (
              <button type="button" className="btn btn-primary !min-h-12 !rounded-full px-5 shadow-md" onClick={() => dispatch({ type: 'retry' })}>
                <Icon name="reset" size={20} />
                {t('training.retry')}
              </button>
            )}
            {supported && (
              <button type="button" className={`btn !min-h-12 !rounded-full px-5 shadow-md ${inVr || state.status === 'retry' ? '' : 'btn-primary'}`} onClick={() => (inVr ? exitVr() : enterVr())}>
                <Icon name={inVr ? 'x' : 'cube'} size={20} />
                {t(inVr ? 'recorder.exitVr' : 'recorder.enterVr')}
              </button>
            )}
          </div>
        )}
      </div>

      {result ? (
        <section className="card space-y-3" aria-labelledby="result-h">
          <h2 id="result-h" className="text-lg font-bold">
            {t('training.result')}
          </h2>
          <Notice tone={result.passed ? 'ok' : 'info'}>{verdict}</Notice>
          <ul className="space-y-1">
            {summary.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          {result.passed && exam && <p className="font-semibold">{t('training.examDone')}</p>}
          {result.passed && exam && profile.level < 3 && <p>{t('training.levelOpen')}</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" className={`btn ${result.passed ? '' : 'btn-primary'}`} onClick={restart}>
              <Icon name="reset" />
              {t('training.repeat')}
            </button>
            <button type="button" className={`btn ${result.passed ? 'btn-primary' : ''}`} onClick={() => navigate('/learn')}>
              <Icon name="learn" />
              {t('learn.toPath')}
            </button>
          </div>
        </section>
      ) : (
        <section className="card space-y-3" aria-label={t('training.panel')}>
          <div className="flex items-center gap-3 text-sm font-semibold text-ink-soft">
            <div className="progress flex-1" role="progressbar" aria-label={t('guide.progress')} aria-valuemin={0} aria-valuemax={plan.length} aria-valuenow={state.step + 1}>
              <div style={{ width: `${((state.step + 1) / plan.length) * 100}%` }} />
            </div>
            <span className="tabular shrink-0">{progress}</span>
          </div>
          <h2 className="text-xl font-bold">{tl(step.title)}</h2>
          {step.safety && <SafetyNote text={step.safety} />}
          <p>{tl(step.text)}</p>
          <p className="flex items-center gap-2 font-bold">
            <Icon name="forward" />
            <span>{todo}</span>
          </p>
          <div aria-live="polite">
            {feedback && (
              <p className={`rounded-[var(--radius)] px-4 py-3 font-semibold ${tone === 'ok' ? 'bg-ok text-ok-ink' : 'border-2 border-brand bg-brand-soft'}`} data-feedback={tone}>
                {feedback}
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {canShow(state) && (
              <button type="button" className="btn" onClick={() => dispatch({ type: 'show' })}>
                <Icon name="play" />
                {t('training.show')}
              </button>
            )}
            <button type="button" className="btn" disabled={!canSpeak()} onClick={listen}>
              <Icon name="speaker" />
              {t('guide.listen')}
            </button>
          </div>
          {voiceMissing && <p>{t('guide.noVoice')}</p>}
        </section>
      )}

      <Disclosure plain icon="info" summary={t('training.howTo')}>
        <p className="text-ink-soft">{t(supported ? 'recorder.vrHint' : 'training.desktopHint')}</p>
      </Disclosure>
      {(supported || seated) && (
        <Disclosure plain icon="settings" summary={t('training.headsetOptions')}>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex min-h-12 items-center gap-2">
              <input type="checkbox" className="size-5" checked={seated} onChange={(e) => setSeated(e.target.checked)} />
              {t('training.seated')}
            </label>
            <button type="button" className="btn" onClick={realign} disabled={!inVr}>
              <Icon name="reset" />
              {t('training.realign')}
            </button>
          </div>
        </Disclosure>
      )}
    </div>
  );
}

function useTraining() {
  const { trainingDone } = useLearning();
  const { profile } = useSettings();
  // die auswertung hängt nicht von der identität dieser funktion ab
  const ref = useRef(trainingDone);
  ref.current = trainingDone;
  return { profile, trainingDone: useCallback((x: Parameters<typeof trainingDone>[0]) => ref.current(x), []) };
}
