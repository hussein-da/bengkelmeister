import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LIBRARY } from '../data/library';
import { EXPERTS } from '../data/mock';
import type { L10n } from '../lib/types';
import { createXRStore } from '@react-three/xr';
import { emulationOption } from '../lib/questEmulation';
import { xrAssetOptions } from '../lib/xrAssets';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { Icon } from '../components/Icon';
import { Chip, Disclosure, Notice, PageTitle } from '../components/ui';
import { ERROR_CODES, MACHINE_ID } from '../data/errors';
import { withLockout } from '../data/lockout';
import { CAMERA_OVERVIEW, HOME_POSES } from '../data/parts';
import { getCall, saveRecording, updateCall } from '../db/store';
import { parseInstruction, posesBeforeStep, serializeInstruction, thinTransforms } from '../lib/instruction';
import type { Instruction } from '../lib/instruction';
import { buildInstruction, isStepComplete } from '../lib/recorder';
import type { DraftStep } from '../lib/recorder';
import { dimensionsIn } from '../lib/knowhow';
import { canListen, listen } from '../lib/speech';
import { simulateTranslation } from '../lib/translate';
import { LIVE } from '../lib/nav';
import { navigate } from '../router';
import { CATEGORIES, PART_IDS } from '../lib/types';
import type { Category, Lang, PartId } from '../lib/types';
import { RecorderCanvas, newRecState, startRecording, stopRecording } from '../scene/RecorderScene';
import type { SceneApi } from '../scene/RecorderScene';
import type { PartRegistry } from '../scene/Machine';
import { useTopicLabel } from '../state/help';
import { useSettings, useT } from '../state/settings';
import { useVr } from '../state/xr';

let counter = 0;

const emptyStep = (camera = CAMERA_OVERVIEW): DraftStep => ({
  id: `s${++counter}`,
  titleDe: '',
  textDe: '',
  safetyDe: '',
  critical: false,
  part: 'guard',
  camera,
  transforms: [],
  durationMs: 0,
});

const draftTitle = (code: string) => ERROR_CODES.find((e) => e.code === code)?.title ?? { en: code, id: code, de: code };

export function RecorderScreen() {
  const { t, lang } = useT();
  const { devTools } = useSettings();
  const registry: PartRegistry = useRef({});
  const rec = useRef(newRecState());
  const apiRef = useRef<SceneApi | null>(null);
  const store = useMemo(() => createXRStore({ emulate: emulationOption(), ...xrAssetOptions() }), []);
  const [steps, setSteps] = useState<DraftStep[]>(() => [emptyStep()]);
  const [idx, setIdx] = useState(0);
  const [code, setCode] = useState(ERROR_CODES[1].code);
  const [category, setCategory] = useState<Category>('B');
  const [redLine, setRedLine] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [playToken, setPlayToken] = useState(0);
  const { supported: vrSupported, inVr } = useVr(store);
  const [listening, setListening] = useState(false);
  const [speechError, setSpeechError] = useState(false);
  const [previewLang, setPreviewLang] = useState<Exclude<Lang, 'de'>>('en');
  const [needText, setNeedText] = useState(false);
  const [dimensions, setDimensions] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [cameraTaken, setCameraTaken] = useState(false);
  const stopListen = useRef<(() => void) | null>(null);

  const step = steps[idx];

  // entwurf als anleitung für die wiedergabe, ändert sich mit jedem schritt
  const draft = useRef<Instruction>(null as unknown as Instruction);
  draft.current = buildInstruction(steps, {
    id: 'draft',
    machineId: MACHINE_ID,
    errorCode: code,
    category,
    redLine,
    title: draftTitle(code),
    author: 'draft',
    createdAt: new Date().toISOString(),
  });

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setSeconds(Math.round((performance.now() - rec.current.t0) / 1000)), 250);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => () => stopListen.current?.(), []);

  // Aufnahme zu einem Vorschlag aus einem Call (?call=): Fehlercode vorbelegen, nach dem Speichern als aufgenommen markieren
  const describe = useTopicLabel();
  // vorschlag aus einem call: titel der vorgeschlagenen aufgabe und der meister des calls
  const [proposal, setProposal] = useState<{ id: number; label: string; title?: L10n; author?: string } | null>(null);
  useEffect(() => {
    const id = Number(new URLSearchParams(location.search).get('call'));
    if (!id) return;
    let alive = true;
    void getCall(id).then(
      (call) => {
        if (!alive || !call?.proposed) return;
        const match = ERROR_CODES.find((e) => e.instructionId === call.topic.instructionId);
        if (match) setCode(match.code);
        // ohne fehlercode (wartungsaufgabe wie der messerwechsel) trägt die aufnahme den titel der aufgabe
        const task = match ? undefined : LIBRARY.find((i) => i.id === call.topic.instructionId)?.title;
        setProposal({ id, label: describe(call.topic).label, title: task, author: EXPERTS.find((m) => m.id === call.masterId)?.name });
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
    // beim Öffnen einmal lesen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const patch = useCallback((i: number, p: Partial<DraftStep>) => {
    setSteps((prev) => prev.map((s, n) => (n === i ? { ...s, ...p } : s)));
  }, []);

  // aufnahme beenden und die proben im schritt ablegen
  const finishRecording = useCallback(
    (i: number) => {
      if (!rec.current.active) return;
      const { samples, durationMs } = stopRecording(rec.current, registry);
      patch(i, { transforms: thinTransforms(samples), durationMs: durationMs + 300 });
      setRecording(false);
    },
    [patch],
  );

  const toggleRecord = () => {
    if (rec.current.active) {
      finishRecording(idx);
      return;
    }
    // jede aufnahme startet aus der pose nach den vorigen schritten
    apiRef.current?.applyPoses(posesBeforeStep(draft.current, idx, HOME_POSES));
    // die ansicht beim start der aufnahme wird die kamera des schritts, ohne extra klick
    const cam = apiRef.current?.getCamera();
    if (cam) patch(idx, { camera: cam });
    startRecording(rec.current, registry);
    setSeconds(0);
    setRecording(true);
    setSaved(false);
  };

  const select = (i: number) => {
    finishRecording(idx);
    setIdx(i);
    // kurz warten, bis der entwurf die gerade beendete aufnahme enthält
    setTimeout(() => {
      apiRef.current?.applyPoses(posesBeforeStep(draft.current, i, HOME_POSES));
      apiRef.current?.setCamera(steps[i].camera);
    }, 40);
  };

  const addStep = () => {
    finishRecording(idx);
    const cam = apiRef.current?.getCamera() ?? CAMERA_OVERVIEW;
    setSteps((prev) => [...prev, emptyStep(cam)]);
    setIdx(steps.length);
  };

  const removeStep = () => {
    if (steps.length === 1) return;
    finishRecording(idx);
    setSteps((prev) => prev.filter((_, n) => n !== idx));
    setIdx(Math.max(0, idx - 1));
  };

  // die vr-schaltflächen im raum rufen immer die aktuelle fassung der funktionen auf
  const toggleRef = useRef(toggleRecord);
  toggleRef.current = toggleRecord;
  const nextRef = useRef(() => undefined as void);
  nextRef.current = () => {
    if (idx < steps.length - 1) select(idx + 1);
    else addStep();
  };
  const partRef = useRef((id: PartId) => patch(idx, { part: id }));
  partRef.current = (id) => patch(idx, { part: id });
  const onToggle = useCallback(() => toggleRef.current(), []);
  const onNext = useCallback(() => nextRef.current(), []);
  const onSelectPart = useCallback((id: PartId) => partRef.current(id), []);

  const speakText = () => {
    if (listening) {
      stopListen.current?.();
      return;
    }
    setListening(true);
    const i = idx;
    stopListen.current = listen(
      'de',
      (text) => setSteps((prev) => prev.map((s, n) => (n === i ? { ...s, textDe: `${s.textDe} ${text}`.trim() } : s))),
      (error) => {
        setListening(false);
        setSpeechError(Boolean(error) && error !== 'no-speech' && error !== 'aborted');
      },
    );
    setSpeechError(false);
  };

  const takeCamera = () => {
    const cam = apiRef.current?.getCamera();
    if (!cam) return;
    patch(idx, { camera: cam });
    setCameraTaken(true);
    setTimeout(() => setCameraTaken(false), 2000);
  };

  const build = (): Instruction | null => {
    finishRecording(idx);
    if (!steps.every(isStepComplete)) {
      setNeedText(true);
      return null;
    }
    setNeedText(false);
    // know-how-schutz (nfr12): bauteile nur mit teilenummer, keine maße
    const found = steps.flatMap((s) => [s.titleDe, s.textDe, s.safetyDe].flatMap(dimensionsIn));
    setDimensions(found);
    if (found.length > 0) return null;
    const ins = buildInstruction(steps, {
      id: `rec-${Date.now().toString(36)}`,
      machineId: MACHINE_ID,
      errorCode: code,
      category,
      redLine,
      title: proposal?.title ?? { en: `${code}: ${draftTitle(code).en}`, id: `${code}: ${draftTitle(code).id}`, de: `${code}: ${draftTitle(code).de}` },
      author: proposal?.author ?? EXPERTS[0].name,
      createdAt: new Date().toISOString(),
    });
    return parseInstruction(withLockout(ins));
  };

  const save = async () => {
    const ins = build();
    if (!ins) return;
    await saveRecording(ins);
    if (proposal) await updateCall(proposal.id, { recordedAt: new Date().toISOString() }).catch(() => undefined);
    setSaved(true);
  };

  const download = () => {
    const ins = build();
    if (!ins) return;
    const url = URL.createObjectURL(new Blob([serializeInstruction(ins)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ins.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const preview = simulateTranslation(step.textDe || '…')[previewLang];
  const previewTitle = simulateTranslation(step.titleDe || '…')[previewLang];
  const takeSeconds = Math.round(step.durationMs / 1000);
  const codeTitle = draftTitle(code)[lang];

  return (
    <div className="flex flex-1 flex-col gap-4">
      <PageTitle hint={t('recorder.introShort')}>{t('recorder.title')}</PageTitle>
      {proposal && !saved && <Notice>{t('recorder.forCall', { topic: proposal.label })}</Notice>}

      {/* was aufgenommen wird: gute vorgabe, nur bei bedarf ändern */}
      <Disclosure
        icon="warn"
        summary={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold">
              {code} · {codeTitle}
            </span>
            <Chip kind={category === 'A' ? 'catA' : category === 'B' ? 'catB' : 'catC'}>{t('access.categoryShort', { category })}</Chip>
            {category === 'C' && redLine && <Chip kind="redLine">{t('wizard.redLine')}</Chip>}
          </span>
        }
      >
        <div className="space-y-3">
          <div>
            <label htmlFor="r-code" className="mb-1 block font-semibold">
              {t('recorder.errorCode')}
            </label>
            <select id="r-code" className="field" value={code} onChange={(e) => setCode(e.target.value)}>
              {ERROR_CODES.map((e) => (
                <option key={e.code} value={e.code}>
                  {e.code} · {e.title[lang]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="r-category" className="mb-1 block font-semibold">
              {t('recorder.category')}
            </label>
            <select id="r-category" className="field" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t('access.category', { category: c, name: t(`access.categoryNames.${c}`) })}
                </option>
              ))}
            </select>
          </div>
          {category === 'C' && (
            <button type="button" role="switch" aria-checked={redLine} className="flex min-h-12 w-full items-center gap-3 text-left" onClick={() => setRedLine(!redLine)}>
              <span className="flex-1">{t('recorder.redLine')}</span>
              <span className="switch" aria-hidden="true" />
            </button>
          )}
        </div>
      </Disclosure>

      {/* 3d-ansicht mit der einen hauptaktion im bild: aufnehmen und stoppen */}
      <div className="viewer h-[42dvh] max-h-[28rem] min-h-60" role="application" aria-label={t('guide.model')}>
        <ErrorBoundary fallback={<p className="p-4">{t('common.error')}</p>}>
          <RecorderCanvas
            store={store}
            registry={registry}
            rec={rec}
            apiRef={apiRef}
            draft={draft}
            stepIndex={idx}
            playToken={playToken}
            highlight={step.part}
            recording={recording}
            onSelectPart={onSelectPart}
            onToggleRecord={onToggle}
            onNext={onNext}
          />
        </ErrorBoundary>
        <div className="viewer-overlay top-3 left-3 right-3 flex-wrap">
          <span className="viewer-chip min-w-0">
            <span className="viewer-dot" aria-hidden="true" />
            <span className="truncate">
              {t('recorder.stepLabel', { n: idx + 1 })} · {t('parts.' + step.part)}
            </span>
          </span>
          <span role="status" className="ml-auto">
            {recording ? (
              <span className="viewer-chip">
                <span className="rec-dot" aria-hidden="true" />
                {t('recorder.recordingNow', { seconds })}
              </span>
            ) : step.transforms.length > 0 ? (
              <span className="viewer-chip">
                <Icon name="check" size={16} />
                {t('recorder.takeDone', { seconds: takeSeconds })}
              </span>
            ) : null}
          </span>
        </div>
        <div className="viewer-overlay bottom-3 left-3 items-center">
          <button type="button" className="btn !size-12 !min-h-12 !rounded-full !p-0 shadow-md" aria-label={cameraTaken ? t('recorder.cameraTaken') : t('recorder.takeCamera')} title={t('recorder.takeCamera')} onClick={takeCamera}>
            <Icon name={cameraTaken ? 'check' : 'camera'} size={20} />
          </button>
          {inVr ? (
            <button type="button" className="btn !min-h-12 !rounded-full shadow-md" onClick={() => void store.getState().session?.end()}>
              <Icon name="x" size={20} />
              {t('recorder.exitVr')}
            </button>
          ) : (
            vrSupported && (
              <button type="button" className="btn !min-h-12 !rounded-full shadow-md" onClick={() => void store.enterVR()}>
                <Icon name="cube" size={20} />
                {t('recorder.enterVrShort')}
              </button>
            )
          )}
        </div>
        <div className="viewer-overlay right-3 bottom-3">
          <button type="button" className={`btn !min-h-12 !rounded-full px-5 shadow-md ${recording ? 'btn-danger' : 'btn-primary'}`} onClick={toggleRecord}>
            <Icon name={recording ? 'stop' : 'record'} size={20} />
            {recording ? t('recorder.stopShort') : t('recorder.recordShort')}
          </button>
        </div>
      </div>

      {/* werkzeuge für die maus: drehen, abspielen, verwerfen, zurücksetzen */}
      <div className="grid grid-cols-5 gap-1.5" role="toolbar" aria-label={t('recorder.tools')}>
        <button type="button" className="btn tool-btn" onClick={() => apiRef.current?.rotate(step.part, -15)}>
          <Icon name="turnLeft" size={20} />
          {t('recorder.turnLeft')}
        </button>
        <button type="button" className="btn tool-btn" onClick={() => apiRef.current?.rotate(step.part, 15)}>
          <Icon name="turnRight" size={20} />
          {t('recorder.turnRight')}
        </button>
        <button type="button" className="btn tool-btn" disabled={step.transforms.length === 0} onClick={() => setPlayToken((n) => n + 1)}>
          <Icon name="play" size={20} />
          {t('recorder.playShort')}
        </button>
        <button type="button" className="btn tool-btn" disabled={step.transforms.length === 0} onClick={() => patch(idx, { transforms: [], durationMs: 0 })}>
          <Icon name="trash" size={20} />
          {t('recorder.clearShort')}
        </button>
        <button type="button" className="btn tool-btn" onClick={() => apiRef.current?.applyPoses(posesBeforeStep(draft.current, idx, HOME_POSES))}>
          <Icon name="undo" size={20} />
          {t('recorder.resetShort')}
        </button>
      </div>

      <Disclosure plain icon="info" summary={t('recorder.howTo')}>
        <ul className="list-disc space-y-1 pl-5 text-ink-soft">
          <li>{t('recorder.selectPartHint')}</li>
          <li>{t('recorder.dragHint')}</li>
          <li>{vrSupported ? t('recorder.vrHint') : t('recorder.vrUnsupported')}</li>
          <li>{t('recorder.lockoutNote')}</li>
        </ul>
      </Disclosure>

      <section aria-labelledby="steps-h" className="space-y-2">
        <h2 id="steps-h" className="eyebrow">
          {t('recorder.steps')}
        </h2>
        <div className="quick-row" role="tablist" aria-labelledby="steps-h">
          {steps.map((s, n) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={n === idx}
              aria-label={t('recorder.stepLabel', { n: n + 1 })}
              className={`btn !min-w-12 shrink-0 !px-3 ${n === idx ? 'btn-primary' : ''}`}
              onClick={() => select(n)}
            >
              <span className="tabular">{n + 1}</span>
              {s.transforms.length > 0 && <Icon name="record" size={14} />}
            </button>
          ))}
          <button type="button" className="btn shrink-0" onClick={addStep}>
            <Icon name="plus" size={20} />
            {t('recorder.addStepShort')}
          </button>
        </div>
      </section>

      <section className="card space-y-3" aria-labelledby="step-h">
        <div className="flex items-center gap-2">
          <h3 id="step-h" className="flex-1 font-bold">
            {t('recorder.stepLabel', { n: idx + 1 })}
          </h3>
          {steps.length > 1 && (
            <button type="button" className="icon-btn -mr-2 text-ink-soft" aria-label={t('recorder.removeStep')} title={t('recorder.removeStep')} onClick={removeStep}>
              <Icon name="trash" size={20} />
            </button>
          )}
        </div>
        <div>
          <label htmlFor="r-title" className="mb-1 block font-semibold">
            {t('recorder.stepTitle')}
          </label>
          <input id="r-title" lang="de" className="field" value={step.titleDe} onChange={(e) => patch(idx, { titleDe: e.target.value })} />
        </div>
        <div>
          <label htmlFor="r-text" className="mb-1 block font-semibold">
            {t('recorder.stepText')}
          </label>
          <div className="relative">
            <textarea id="r-text" lang="de" className={`field min-h-24 ${canListen() ? 'pr-14' : ''}`} value={step.textDe} onChange={(e) => patch(idx, { textDe: e.target.value })} />
            {canListen() && (
              <button
                type="button"
                className={`icon-btn absolute top-1 right-1 ${listening ? '!bg-danger !text-surface' : 'text-brand'}`}
                onClick={speakText}
                aria-pressed={listening}
                aria-label={listening ? t('recorder.listening') : t('recorder.speak')}
              >
                <Icon name="mic" size={22} />
              </button>
            )}
          </div>
          {speechError && (
            <p role="alert" className="alert-text mt-1">
              {t('recorder.speechFailed')}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="r-safety" className="mb-1 block font-semibold">
            {t('recorder.safetyText')}
          </label>
          <textarea id="r-safety" lang="de" className="field min-h-14" value={step.safetyDe} onChange={(e) => patch(idx, { safetyDe: e.target.value })} />
        </div>
        {/* nachweispflicht bleibt sichtbar: sicherheit geht vor kürze */}
        <button type="button" role="switch" aria-checked={step.critical} className="flex min-h-12 w-full items-center gap-3 text-left" onClick={() => patch(idx, { critical: !step.critical })}>
          <span className="flex-1">{t('recorder.critical')}</span>
          <span className="switch" aria-hidden="true" />
        </button>
        <div>
          <label htmlFor="r-part" className="mb-1 block font-semibold">
            {t('recorder.part')}
          </label>
          <select id="r-part" className="field" value={step.part} onChange={(e) => patch(idx, { part: e.target.value as PartId })}>
            {PART_IDS.map((id) => (
              <option key={id} value={id}>
                {t('parts.' + id)}
              </option>
            ))}
          </select>
        </div>
      </section>

      <Disclosure plain icon="translate" summary={t('recorder.translationTitle')}>
        <div className="space-y-2">
          <p className="text-sm text-ink-soft">{t('recorder.translationNote')}</p>
          <div role="radiogroup" aria-label={t('recorder.previewLang')} className="segmented">
            {(['en', 'id'] as const).map((l) => (
              <button key={l} type="button" role="radio" aria-checked={previewLang === l} onClick={() => setPreviewLang(l)}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
          <p className="font-semibold" lang={previewLang}>
            {previewTitle}
          </p>
          <p lang={previewLang}>{preview}</p>
        </div>
      </Disclosure>

      <ul className="list">
        <li>
          <button type="button" className="row-link" onClick={() => navigate('/guides')}>
            <span className="icon-tile">
              <Icon name="book" size={22} />
            </span>
            <span className="flex-1 font-semibold">{t('recorder.showGuides')}</span>
            <Icon name="forward" size={20} />
          </button>
        </li>
        <li>
          <button type="button" className="row-link" onClick={() => navigate(LIVE.master)}>
            <span className="icon-tile">
              <Icon name="cube" size={22} />
            </span>
            <span className="flex-1 font-semibold">{t('demo.live.master')}</span>
            <Icon name="forward" size={20} />
          </button>
        </li>
        {/* know-how-schutz (nfr12): kein export für nutzer, nur zum entwickeln */}
        {devTools && (
          <li>
            <button type="button" className="row-link" onClick={download}>
              <span className="icon-tile">
                <Icon name="download" size={22} />
              </span>
              <span className="flex-1 font-semibold">{t('recorder.download')}</span>
            </button>
          </li>
        )}
      </ul>

      {/* eine hauptaktion im daumenbereich: speichern. fehler und erfolg direkt darüber */}
      <div className="guide-nav sticky -bottom-6 -mx-4 mt-auto -mb-6 space-y-2 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {needText && (
          <p role="alert" className="alert-text">
            {t('recorder.needText')}
          </p>
        )}
        {dimensions.length > 0 && (
          <p role="alert" className="alert-text">
            {t('recorder.noDimensions', { list: dimensions.join(', ') })}
          </p>
        )}
        {saved && <Notice tone="ok">{t('recorder.saved')}</Notice>}
        <button type="button" className="btn btn-ok btn-lg w-full" onClick={() => void save()}>
          <Icon name="check" />
          {t('recorder.saveGuide')}
        </button>
      </div>
    </div>
  );
}
