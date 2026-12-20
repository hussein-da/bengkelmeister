import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { CAUSES } from '../db/store';
import type { Cause } from '../db/store';
import { certificatePayload } from '../lib/certificate';
import { PassportCard } from '../scene/PassportCard';
import { SavingsBox } from '../components/DemoOverlays';
import { XR, createXRStore } from '@react-three/xr';
import { emulationOption } from '../lib/questEmulation';
import { xrAssetOptions } from '../lib/xrAssets';
import { AlarmVignette, Counter } from '../components/DemoOverlays';
import { Icon } from '../components/Icon';
import { SAMPLE_SESSION } from '../data/sample';
import { PartnerMoment } from '../components/PartnerMoment';
import { PhotoButton } from '../components/ProofBox';
import { SafetyNote } from '../components/SafetyNote';
import { Watermark } from '../components/Watermark';
import { isFaulted, partnerMessages } from '../lib/demo';
import { canSpeak, speak, stopSpeaking, voiceAvailable } from '../lib/speech';
import { LANGS } from '../lib/types';
import { ArRig } from '../scene/ArRig';
import type { ViewMode } from '../scene/ArRig';
import { DebugOverlay, DebugProbe } from '../scene/debug';
import { FactoryWorld } from '../scene/Factory';
import { GhostHands } from '../scene/GhostHands';
import type { PartRegistry } from '../scene/Machine';
import { PlaybackRunner } from '../scene/PlaybackRunner';
import { requestOrientationPermission, useArSupport, useCamera, useDeviceOrientation } from '../state/device';
import { PALETTE } from '../lib/palette';
import { useDemo, useFollowDemoLang, useNow } from '../state/demo';
import { useDemoPlayback } from '../state/playback';
import { useSettings, useT } from '../state/settings';
import { useVoiceTrack } from '../state/voice';
import { VoiceLink } from '../state/voiceLink';

type Notice = 'cameraDenied' | 'orientationDenied' | null;

// ansicht der technikerin: maschine als overlay über dem kamerabild, mit rückfallebenen
export function TechnicianScreen() {
  const { t, tl, lang } = useT();
  const { setLang } = useSettings();
  const { state, dispatch, instruction, link, sendSignal, subscribeSignal, audience, sendFeedback } = useDemo();
  const now = useNow(250);
  useFollowDemoLang();
  const { playbackRef, ghost, playback, usingLive } = useDemoPlayback();
  const registry: PartRegistry = useRef({});
  // der xr-store hängt das overlay an den body um. als portal bleiben die bedienelemente für react erreichbar
  const [overlay] = useState(() => document.createElement('div'));

  const [started, setStarted] = useState(false);
  const [mode, setMode] = useState<ViewMode>('plain');
  const [notice, setNotice] = useState<Notice>(null);
  const [placeToken, setPlaceToken] = useState(0);
  const [store, setStore] = useState<ReturnType<typeof createXRStore> | null>(null);
  const arSupported = useArSupport();
  const camera = useCamera();
  const sensor = useDeviceOrientation(mode === 'camera');

  useEffect(() => {
    overlay.className = 'pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 text-white';
    document.body.append(overlay);
    return () => overlay.remove();
  }, [overlay]);

  // der store braucht das overlay-element für die bedienung in der ar-sitzung
  useEffect(() => {
    const s = createXRStore({ emulate: emulationOption(), ...xrAssetOptions(), offerSession: false, domOverlay: overlay, hitTest: false, anchors: false, planeDetection: false, meshDetection: false, layers: false });
    setStore(s);
    return s.subscribe((st) => {
      if (!st.session) setMode((m) => (m === 'webxr' ? 'plain' : m));
    });
  }, [overlay]);

  const faulted = isFaulted(state);
  const cardTexts = useMemo(
    () => ({ title: t('passport.title'), level: t('passport.level', { level: 1 }), name: t('demo.passport.holder'), simulated: t('passport.verifiable'), machine: t('common.machineName') }),
    [t],
  );
  const cardPayload = useMemo(() => certificatePayload(1, new Date()), []);
  const [cause, setCause] = useState<Cause | null>(null);
  const [solution, setSolution] = useState('');
  const [sent, setSent] = useState(false);
  // rückmeldung: lokal speichern und live an den hersteller schicken
  const submitFeedback = () => {
    if (!cause) return;
    const entry = { id: `fb-${Date.now().toString(36)}`, at: new Date().toISOString(), errorCode: 'E-204', cause, solution: solution.trim(), lang };
    sendFeedback(entry);
    setSent(true);
  };
  useEffect(() => {
    if (state.phase === 'running') {
      setSent(false);
      setCause(null);
      setSolution('');
    }
  }, [state.phase]);
  const voiceOn = started && canSpeak();
  const { voiceMissing } = useVoiceTrack(state.phase === 'call' && !usingLive ? playback : null, SAMPLE_SESSION, lang, voiceOn);

  // gespeicherte anleitung: text des aktuellen schritts vorlesen
  const step = instruction?.steps[state.step];
  // auch in der live-demo beginnt die reparatur mit dem lockout-foto. ohne foto bleibt „weiter“ am handy zu,
  // die regie kann als fernbedienung der vortragenden weiterschalten
  const [lockoutPhoto, setLockoutPhoto] = useState(false);
  useEffect(() => {
    if (state.phase !== 'published') setLockoutPhoto(false);
  }, [state.phase]);
  const needsLockout = step?.lockout === true && !lockoutPhoto;
  const stepText = step ? tl(step.text) : '';
  const [stepVoiceMissing, setStepVoiceMissing] = useState(false);
  useEffect(() => {
    if (!voiceOn || state.phase !== 'published' || !step) return;
    if (!voiceAvailable(lang, step.text[lang])) {
      setStepVoiceMissing(true);
      return;
    }
    setStepVoiceMissing(false);
    speak(step.text[lang], lang, () => undefined);
    return () => stopSpeaking();
  }, [voiceOn, state.phase, step, lang]);

  // tasten für schnelle proben am rechner
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'f') dispatch({ cmd: 'fault' });
      if (e.key === 'n') dispatch({ cmd: 'next' });
      if (e.key === 'r') dispatch({ cmd: 'reset' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dispatch]);

  // sprache des meisters über webrtc, das handy hört nur zu
  const audio = useRef<HTMLAudioElement>(null);
  const [voice, setVoice] = useState<'off' | 'connecting' | 'on'>('off');
  const voiceLink = useRef<VoiceLink | null>(null);
  useEffect(() => {
    if (audience) return;
    const v = new VoiceLink(
      (to, data) => sendSignal(to, data),
      (stream) => {
        if (audio.current) {
          audio.current.srcObject = stream;
          void audio.current.play().catch(() => undefined);
        }
      },
      (_id, st) => setVoice(st === 'connected' ? 'on' : st === 'failed' || st === 'closed' || st === 'disconnected' ? 'off' : 'connecting'),
    );
    voiceLink.current = v;
    const unsub = subscribeSignal((from, data) => void v.handle(from, data));
    return () => {
      unsub();
      v.close();
      voiceLink.current = null;
    };
  }, [audience, sendSignal, subscribeSignal]);
  useEffect(() => {
    if (state.phase !== 'call') voiceLink.current?.close();
  }, [state.phase]);
  void link;

  const startAr = async () => {
    if (!store) return;
    setStarted(true);
    const session = await store.enterAR().catch(() => undefined);
    if (session) setMode('webxr');
    else setMode('plain');
  };
  const startCamera = async () => {
    setStarted(true);
    const sensorOk = await requestOrientationPermission();
    const camOk = await camera.start();
    if (!camOk) {
      setNotice('cameraDenied');
      setMode('plain');
      return;
    }
    setNotice(sensorOk ? null : 'orientationDenied');
    setMode('camera');
    setPlaceToken((n) => n + 1);
  };
  const startPlain = () => {
    setStarted(true);
    setMode('plain');
  };

  const transparent = mode !== 'plain';
  const canvasProps = useMemo(() => ({ alpha: transparent, antialias: true, powerPreference: 'low-power' as const }), [transparent]);

  const phaseLabel = t(`demo.phone.status.${state.phase}`);
  const live = usingLive;

  return (
    <div className="fixed inset-0 bg-hall text-white">
      {/* ein einziges video-element, damit der kamerastrom beim moduswechsel erhalten bleibt */}
      <audio ref={audio} autoPlay />
      <video ref={camera.video} className={mode === 'camera' ? 'absolute inset-0 h-full w-full object-cover' : 'hidden'} playsInline muted autoPlay />
      <Canvas dpr={[1, 1.5]} camera={{ position: [5, 3, 8.5], fov: mode === 'plain' ? 50 : 60, near: 0.05, far: 80 }} gl={canvasProps} style={{ position: 'absolute', inset: 0 }}>
        {mode === 'plain' && <color attach="background" args={[PALETTE.hall]} />}
        <XRMount store={store}>
          <ArRig mode={mode} placeToken={placeToken} orientation={sensor}>
            <FactoryWorld registry={registry} faulted={faulted} quality="low" lang={lang} hall={mode === 'plain'} labels={false} hallTitle={t('demo.hallSign')} t={t}>
              <GhostHands source={ghost} handScale={1.4} />
              {state.phase === 'resolved' && <PassportCard texts={cardTexts} payload={cardPayload} position={[0.5, 2.7, 1.1]} scale={0.9} />}
            </FactoryWorld>
          </ArRig>
          <PlaybackRunner playbackRef={playbackRef} registry={registry} />
        </XRMount>
        {mode === 'plain' && <OrbitControls enablePan={false} target={[0.5, 1.2, 0.1]} minDistance={1.5} maxDistance={14} maxPolarAngle={1.5} />}
        <DebugProbe />
      </Canvas>

      {createPortal(
      <>
        <Watermark />
        <AlarmVignette active={faulted} />
        <DebugOverlay />
        {started && (
        <>
        <header className="pointer-events-auto flex flex-wrap items-start justify-between gap-2">
          <div className="rounded-xl bg-black/70 px-3 py-2">
            <p className="text-xs font-semibold uppercase">{t('demo.phone.role')}</p>
            <p className={`text-lg font-bold ${faulted ? 'text-safety' : 'text-surface'}`}>{phaseLabel}</p>
          </div>
          <div className="flex gap-1" role="group" aria-label={t('common.language')}>
            {LANGS.map((l) => (
              <button key={l} type="button" lang={l} aria-pressed={l === lang} className={`btn !min-h-12 !min-w-12 !px-2 ${l === lang ? 'btn-primary' : ''}`} onClick={() => setLang(l)}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </header>

        <div className="pointer-events-auto flex flex-col gap-2">
          {notice && <p className="rounded-xl bg-black/80 px-3 py-2 text-sm">{t(`demo.phone.${notice}`)}</p>}
          {(voiceMissing || stepVoiceMissing) && <p className="rounded-xl bg-black/80 px-3 py-2 text-sm">{t('guide.noVoice')}</p>}

          {state.phase === 'fault' && (
            <div className="rounded-2xl bg-danger px-4 py-3 text-danger-ink">
              <p className="text-3xl font-bold">{t('demo.phone.code', { code: 'E-204' })}</p>
              <p>{t('demo.phone.faultText')}</p>
            </div>
          )}

          {audience && <p className="rounded-xl bg-black/80 px-3 py-2 text-sm">{t('demo.phone.audienceNote')}</p>}
          {audience && state.phase === 'running' && (
            <button type="button" className="btn btn-dark w-full !min-h-16 text-lg" onClick={() => dispatch({ cmd: 'fault' })}>
              <Icon name="warn" size={28} />
              {t('demo.phone.audienceStart')}
            </button>
          )}
          {audience && state.phase === 'resolved' && (
            <button type="button" className="btn w-full !min-h-14" onClick={() => dispatch({ cmd: 'reset' })}>
              <Icon name="reset" />
              {t('demo.phone.audienceRestart')}
            </button>
          )}

          {state.phase === 'fault' && (
            <button type="button" className="btn btn-primary w-full !min-h-16 text-xl" onClick={() => dispatch({ cmd: 'partner' })}>
              <Icon name="chat" size={30} />
              {t('demo.phone.askPartner')}
            </button>
          )}

          {/* stufe 2: der lokale partner, er gibt an den meister weiter */}
          {state.phase === 'partner' && <PartnerMoment state={state} now={now} />}
          {state.phase === 'partner' && audience && partnerMessages(state, now) >= 4 && (
            <button type="button" className="btn btn-primary w-full !min-h-14" onClick={() => dispatch({ cmd: 'call' })}>
              <Icon name="video" />
              {t('demo.phone.toMaster')}
            </button>
          )}

          {state.phase === 'call' && (
            <div className="rounded-2xl bg-black/75 px-4 py-3">
              <p className="font-semibold">{t('demo.partner.handedOver')}</p>
              <p className="text-lg font-bold">{live ? t('demo.phone.callLive') : t('demo.phone.callPlayback')}</p>
              <p className="flex items-center gap-2 text-sm">
                <span className="inline-block size-3 animate-pulse rounded-full bg-danger" aria-hidden="true" />
                {t('demo.phone.recording')}
              </p>
              {live && <p className="text-sm">{voice === 'on' ? t('demo.phone.voiceOn') : t('demo.phone.voiceWait')}</p>}
              {!live && state.mode === 'live' && <p className="text-sm">{t('demo.phone.noRelay')}</p>}
              {audience && (
                <button type="button" className="btn btn-primary mt-2 w-full !min-h-12" onClick={() => dispatch({ cmd: 'next' })}>
                  {t('demo.phone.audienceContinue')}
                </button>
              )}
              <button type="button" className="btn mt-2 w-full !min-h-12" onClick={() => dispatch({ cmd: 'mode', mode: state.mode === 'live' ? 'playback' : 'live' })}>
                {state.mode === 'live' ? t('demo.phone.switchPlayback') : t('demo.phone.switchLive')}
              </button>
            </div>
          )}

          {state.phase === 'published' && step && instruction && (
            <div className="rounded-2xl bg-black/80 px-4 py-3">
              <p className="text-xs font-semibold uppercase">{t('demo.phone.savedGuide')}</p>
              <p className="text-sm">{t('common.stepOf', { current: state.step + 1, total: instruction.steps.length })}</p>
              <p className="text-xl font-bold">{tl(step.title)}</p>
              <p className="text-base">{stepText}</p>
              {step.safety && (
                <div className="mt-2">
                  <SafetyNote text={step.safety} />
                </div>
              )}
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button type="button" className="btn !px-2" disabled={state.step === 0} onClick={() => dispatch({ cmd: 'step', step: state.step - 1 })}>
                  <Icon name="back" />
                  {t('guide.previous')}
                </button>
                {needsLockout ? (
                  <PhotoButton disabled={false} primary label={t('proof.takeLockoutPhoto')} onPhoto={() => setLockoutPhoto(true)} className="!px-2" />
                ) : state.step < instruction.steps.length - 1 ? (
                  <button type="button" className="btn btn-primary !px-2" onClick={() => dispatch({ cmd: 'step', step: state.step + 1 })}>
                    {t('guide.next')}
                    <Icon name="forward" />
                  </button>
                ) : (
                  <button type="button" className="btn btn-ok" onClick={() => dispatch({ cmd: 'resolve' })}>
                    <Icon name="check" />
                    {t('demo.phone.machineRuns')}
                  </button>
                )}
              </div>
            </div>
          )}

          {state.phase === 'resolved' && (
            <div className="rounded-2xl bg-ok px-4 py-3 text-ok-ink">
              <p className="text-2xl font-bold">{t('demo.phone.resolvedTitle')}</p>
            </div>
          )}
          {state.phase === 'resolved' && <SavingsBox state={state} now={now} />}
          {state.phase === 'resolved' && (
            <div className="rounded-2xl bg-surface px-4 py-3 text-ink">
              {sent ? (
                <p className="font-semibold">{t('demo.feedback.sent')}</p>
              ) : (
                <>
                  <p className="font-bold">{t('demo.feedback.title')}</p>
                  <div role="radiogroup" aria-label={t('demo.feedback.cause')} className="my-2 flex flex-wrap gap-2">
                    {CAUSES.map((c) => (
                      <button key={c} type="button" role="radio" aria-checked={cause === c} className={`btn !min-h-12 !px-3 text-sm ${cause === c ? 'btn-primary' : ''}`} onClick={() => setCause(c)}>
                        {t(`complete.causes.${c}`)}
                      </button>
                    ))}
                  </div>
                  <input className="field" value={solution} placeholder={t('demo.feedback.solution')} onChange={(e) => setSolution(e.target.value)} aria-label={t('demo.feedback.solution')} />
                  <button type="button" className="btn btn-primary mt-2 w-full" disabled={!cause} onClick={submitFeedback}>
                    <Icon name="check" />
                    {t('demo.feedback.send')}
                  </button>
                </>
              )}
            </div>
          )}

          <div className="flex items-end justify-between gap-2">
            <div className="max-w-[75%]">
              <Counter state={state} now={now} size="small" />
            </div>
            {mode !== 'plain' && (
              <button type="button" className="btn !min-h-12" onClick={() => setPlaceToken((n) => n + 1)}>
                <Icon name="reset" />
                {t('demo.phone.place')}
              </button>
            )}
          </div>
        </div>
        </>
        )}
      </>,
      overlay,
      )}

      {!started && (
        <div className="absolute inset-0 z-20 flex items-end bg-black/60 p-4">
          <div className="pointer-events-auto w-full space-y-3 rounded-2xl bg-surface p-4 text-ink">
            <h1 className="text-2xl font-bold">{t('demo.phone.start.title')}</h1>
            <p>{t('demo.phone.start.hint')}</p>
            {arSupported ? (
              <button type="button" className="btn btn-primary w-full" onClick={() => void startAr()}>
                <Icon name="cube" />
                {t('demo.phone.start.ar')}
              </button>
            ) : (
              <p className="text-sm text-ink-soft">{t('demo.phone.start.arUnavailable')}</p>
            )}
            <button type="button" className="btn w-full" onClick={() => void startCamera()}>
              <Icon name="camera" />
              {t('demo.phone.start.camera')}
            </button>
            <button type="button" className="btn w-full" onClick={startPlain}>
              <Icon name="cube" />
              {t('demo.phone.start.plain')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// xr nur einhängen, wenn der store bereit ist
function XRMount({ store, children }: { store: ReturnType<typeof createXRStore> | null; children: React.ReactNode }) {
  return store ? <XR store={store}>{children}</XR> : <>{children}</>;
}
