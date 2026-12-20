import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createXRStore } from '@react-three/xr';
import { emulationOption } from '../lib/questEmulation';
import { xrAssetOptions } from '../lib/xrAssets';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { Icon } from '../components/Icon';
import { Notice } from '../components/ui';
import { Watermark } from '../components/Watermark';
import { BUILTIN_INSTRUCTIONS } from '../data/instructions';
import { saveRecording } from '../db/store';
import { isFaulted } from '../lib/demo';
import type { Instruction } from '../lib/instruction';
import { LiveRecorder } from '../lib/liveRecorder';
import { isCommand, sessionToInstruction } from '../lib/segment';
import type { GhostFrame } from '../lib/recordingSession';
import { canListen, listen } from '../lib/speech';
import { simulateTranslation } from '../lib/translate';
import { DebugOverlay } from '../scene/debug';
import { MeisterCanvas } from '../scene/MeisterScene';
import type { PrompterStep } from '../scene/MeisterScene';
import type { PartRegistry } from '../scene/Machine';
import { ROLE_NAV } from '../lib/nav';
import { navigate } from '../router';
import { useDemo } from '../state/demo';
import { VoiceLink } from '../state/voiceLink';
import { useT } from '../state/settings';

const E204 = BUILTIN_INSTRUCTIONS.find((i) => i.errorCode === 'E-204')!;

// ansicht des meisters in vr oder am desktop: greifen, aufnehmen, sprechen
export function MeisterScreen() {
  const { t, lang } = useT();
  const { state, effectiveMode, link, publishInstruction, sendPose, sendSignal, subscribeSignal } = useDemo();
  const registry: PartRegistry = useRef({});
  const recorder = useRef(new LiveRecorder());
  const desktop = useRef({ grab: false, depth: 0.45 });
  const onFrame = useRef<((f: GhostFrame) => void) | null>(null);
  const store = useMemo(() => createXRStore({ emulate: emulationOption(), ...xrAssetOptions(), offerSession: false, hitTest: false, anchors: false, planeDetection: false, meshDetection: false, layers: false }), []);

  const [recording, setRecording] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [vrSupported, setVrSupported] = useState(false);
  const [inVr, setInVr] = useState(false);
  const [result, setResult] = useState<Instruction | null>(null);
  const stopListen = useRef<(() => void) | null>(null);
  const wantListen = useRef(false);
  const listenStart = useRef(0);

  // das vorlesepult zeigt die schritte der prüfliste auf deutsch
  const steps = useMemo<PrompterStep[]>(() => E204.steps.map((s) => ({ title: s.title.de, text: s.text.de })), []);

  useEffect(() => {
    const xr = (navigator as Navigator & { xr?: { isSessionSupported: (m: string) => Promise<boolean> } }).xr;
    xr?.isSessionSupported('immersive-vr').then(setVrSupported, () => setVrSupported(false));
    return store.subscribe((s) => setInVr(Boolean(s.session)));
  }, [store]);

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setElapsed(recorder.current.elapsed(performance.now())), 250);
    return () => clearInterval(id);
  }, [recording]);

  const next = useCallback(() => {
    recorder.current.mark('next', performance.now());
    setStepIndex((i) => Math.min(steps.length - 1, i + 1));
  }, [steps.length]);

  // sprache aufnehmen: jeder erkannte satz wird eine sprachspur, „weiter“ ist ein kommando
  const startVoice = useCallback(() => {
    if (!canListen()) return;
    wantListen.current = true;
    const loop = () => {
      if (!wantListen.current) return;
      listenStart.current = performance.now();
      stopListen.current = listen(
        'de',
        (text) => {
          const end = performance.now();
          const seg = { t0: 0, t1: 0, text: simulateTranslation(text), spoken: 'de' as const, simulated: true };
          recorder.current.addVoice(seg.text, 'de', listenStart.current, end, true);
          if (isCommand(seg)) setStepIndex((i) => Math.min(steps.length - 1, i + 1));
        },
        () => loop(),
      );
    };
    loop();
  }, [steps.length]);

  const stopVoice = useCallback(() => {
    wantListen.current = false;
    stopListen.current?.();
  }, []);

  const startRecording = useCallback(() => {
    setResult(null);
    setStepIndex(0);
    recorder.current.start(performance.now());
    setRecording(true);
    startVoice();
  }, [startVoice]);

  const stopRecording = useCallback(async (publish = false) => {
    stopVoice();
    const rec = recorder.current.stop(performance.now(), {
      id: `live-${Date.now().toString(36)}`,
      machineId: 'vm-200',
      errorCode: 'E-204',
      createdAt: new Date().toISOString(),
    });
    setRecording(false);
    if (!rec) return;
    const ins = sessionToInstruction(rec, {
      id: `rec-live-${Date.now().toString(36)}`,
      title: { en: 'E-204: Registration mark not detected', id: 'E-204: Tanda registrasi tidak terdeteksi', de: 'E-204: Registermarke wird nicht erkannt' },
      author: 'Meister (live)',
      createdAt: rec.createdAt,
    });
    await saveRecording(ins).catch(() => undefined);
    // im verbundenen betrieb bekommen alle geräte die neue anleitung
    if (publish) publishInstruction(ins);
    setResult(ins);
  }, [stopVoice, publishInstruction]);

  const toggle = useCallback(() => {
    if (recorder.current.active) void stopRecording(false);
    else startRecording();
  }, [startRecording, stopRecording]);

  // tasten und maus im desktop-modus
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'r') toggle();
      if (e.key === 'n') next();
    };
    const up = () => (desktop.current.grab = false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerup', up);
      stopVoice();
    };
  }, [toggle, next, stopVoice]);

  // der call löst die aufnahme aus und beendet sie, danach wird die anleitung verteilt
  useEffect(() => {
    if (state.phase === 'call' && effectiveMode === 'live' && !recorder.current.active) startRecording();
    if (state.phase !== 'call' && recorder.current.active && link.status === 'open') void stopRecording(true);
  }, [state.phase, effectiveMode, link.status, startRecording, stopRecording]);

  // live-bilder nur während des calls an die geräte schicken
  useEffect(() => {
    onFrame.current = state.phase === 'call' && link.status === 'open' ? sendPose : null;
  }, [state.phase, link.status, sendPose]);

  // sprache: mikrofon vor dem headset freigeben, dann ruft der meister die handys an
  const [mic, setMic] = useState<'off' | 'on' | 'denied'>('off');
  const voiceLink = useRef<VoiceLink | null>(null);
  useEffect(() => {
    const v = new VoiceLink((to, data) => sendSignal(to, data), () => undefined);
    voiceLink.current = v;
    const unsub = subscribeSignal((from, data) => void v.handle(from, data));
    return () => {
      unsub();
      v.close();
      v.localStream?.getTracks().forEach((t) => t.stop());
    };
  }, [sendSignal, subscribeSignal]);
  const enableMic = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
      if (voiceLink.current) voiceLink.current.localStream = stream;
      setMic('on');
    } catch {
      setMic('denied');
    }
  };
  useEffect(() => {
    const v = voiceLink.current;
    if (!v) return;
    if (state.phase !== 'call') {
      v.close();
      return;
    }
    if (effectiveMode !== 'live' || mic !== 'on') return;
    for (const peer of link.peers) if (peer.role === 'technician' && !v.has(peer.id)) void v.call(peer.id);
  }, [state.phase, effectiveMode, mic, link.peers]);

  const mm = String(Math.floor(elapsed / 60000)).padStart(2, '0');
  const ss = String(Math.floor((elapsed % 60000) / 1000)).padStart(2, '0');

  return (
    <div className="fixed inset-0 bg-hall text-white">
      <div
        className="absolute inset-0"
        onPointerDown={(e) => {
          if (e.button === 0) desktop.current.grab = true;
        }}
        onWheel={(e) => {
          desktop.current.depth = Math.max(-0.5, Math.min(1.2, desktop.current.depth - e.deltaY * 0.0008));
        }}
      >
        <ErrorBoundary fallback={<p className="p-4 text-ink">{t('common.error')}</p>}>
          <MeisterCanvas
            store={store}
            registry={registry}
            faulted={isFaulted(state)}
            lang={lang}
            t={t}
            recorder={recorder}
            recording={recording}
            steps={steps}
            stepIndex={stepIndex}
            elapsedLabel={`${mm}:${ss}`}
            quality="low"
            onToggleRecord={toggle}
            onNext={next}
            onFrame={onFrame}
            desktop={desktop}
          />
        </ErrorBoundary>
      </div>
      <DebugOverlay />
      <Watermark />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-2 p-3">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <span className="rounded-xl bg-black/70 px-3 py-2 font-bold">{t('demo.meister.role')}</span>
          {recording && (
            <span className="flex items-center gap-2 rounded-xl bg-ink px-3 py-2 font-bold text-surface">
              <span className="inline-block size-3 animate-pulse rounded-full bg-white" aria-hidden="true" />
              {t('demo.meister.rec')} {mm}:{ss}
            </span>
          )}
          <button type="button" className="btn" onClick={() => navigate(ROLE_NAV.master.home)}>
            <Icon name="back" />
            {t('demo.live.back')}
          </button>
          <button type="button" className="btn" onClick={() => void enableMic()} disabled={mic === 'on'}>
            <Icon name="mic" />
            {mic === 'on' ? t('demo.meister.micOn') : t('demo.meister.mic')}
          </button>
          {inVr ? (
            <button type="button" className="btn" onClick={() => void store.getState().session?.end()}>
              <Icon name="x" />
              {t('recorder.exitVr')}
            </button>
          ) : (
            <button type="button" className="btn" disabled={!vrSupported} onClick={() => void store.enterVR()}>
              <Icon name="cube" />
              {t('recorder.enterVr')}
            </button>
          )}
        </div>
        {mic === 'denied' && <p className="pointer-events-auto max-w-xl rounded-xl bg-black/70 px-3 py-2 text-sm">{t('demo.meister.micDenied')}</p>}
        <p className="pointer-events-auto max-w-xl rounded-xl bg-black/70 px-3 py-2 text-sm">
          {link.status === 'open' ? t('demo.meister.linked', { count: link.peers.length }) : t('demo.meister.notLinked')}
        </p>
        {!vrSupported && <p className="pointer-events-auto max-w-xl rounded-xl bg-black/70 px-3 py-2 text-sm">{t('recorder.vrUnsupported')}</p>}
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col gap-2 p-3">
        <div className="pointer-events-auto grid max-w-xl grid-cols-2 gap-2">
          <button type="button" className={`btn !min-h-14 ${recording ? 'btn-dark' : 'btn-primary'}`} onClick={toggle}>
            <Icon name={recording ? 'stop' : 'record'} />
            {recording ? t('demo.meister.stop') : t('demo.meister.start')}
          </button>
          <button type="button" className="btn !min-h-14" onClick={next} disabled={!recording}>
            {t('demo.meister.next')}
            <Icon name="forward" />
          </button>
        </div>
        {!canListen() && <p className="pointer-events-auto max-w-xl rounded-xl bg-black/70 px-3 py-2 text-sm">{t('recorder.speechUnsupported')}</p>}
        {result && (
          <div className="pointer-events-auto max-w-xl">
            <Notice tone="ok">{t('demo.meister.saved', { steps: result.steps.length })}</Notice>
          </div>
        )}
        <p className="pointer-events-auto max-w-xl rounded-xl bg-black/70 px-3 py-2 text-xs">{t('demo.meister.desktopHint')}</p>
      </div>
    </div>
  );
}
