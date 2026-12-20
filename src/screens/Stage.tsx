import { useEffect, useMemo, useRef, useState } from 'react';
import { Chip } from '../components/ui';
import { Canvas } from '@react-three/fiber';
import QRCode from 'qrcode';
import { AlarmVignette, Counter, SavingsBox } from '../components/DemoOverlays';
import { PartnerMoment } from '../components/PartnerMoment';
import { beatOf, isFaulted } from '../lib/demo';
import { useSimCost } from '../components/DemoOverlays';
import { AlarmSound } from '../lib/alarm';
import { DebugOverlay, DebugProbe } from '../scene/debug';
import { FactoryWorld } from '../scene/Factory';
import type { PartRegistry } from '../scene/Machine';
import { GhostHands } from '../scene/GhostHands';
import { PassportCard } from '../scene/PassportCard';
import { certificatePayload } from '../lib/certificate';
import { PlaybackRunner } from '../scene/PlaybackRunner';
import { StageCamera } from '../scene/StageCamera';
import { LIVE } from '../lib/nav';
import { PALETTE } from '../lib/palette';
import { useDemo, useFollowDemoLang, useNow } from '../state/demo';
import { useLanBase } from '../state/network';
import { useDemoPlayback } from '../state/playback';
import { useT } from '../state/settings';

// bühne für den beamer: fabrikhalle, alarm, zähler
export function StageScreen() {
  const { t, tl, lang } = useT();
  const { state, dispatch, instruction, feedback } = useDemo();
  const base = useLanBase();
  const [qr, setQr] = useState('');
  const { playbackRef, ghost } = useDemoPlayback();
  const now = useNow(100);
  const simCost = useSimCost();
  const registry: PartRegistry = useRef({});
  const alarm = useMemo(() => new AlarmSound(), []);
  const [sound, setSound] = useState(false);
  const faulted = isFaulted(state);
  useFollowDemoLang();

  // der qr-code öffnet die technikeransicht im ausprobier-modus auf dem handy des publikums
  const audienceUrl = `${base}${LIVE.technician}?audience=1`;
  useEffect(() => {
    void QRCode.toDataURL(audienceUrl, { margin: 1, width: 220 }).then(setQr, () => setQr(''));
  }, [audienceUrl]);
  const beat = beatOf(state, now);
  const cardTexts = useMemo(
    () => ({ title: t('passport.title'), level: t('passport.level', { level: 1 }), name: t('demo.passport.holder'), simulated: t('passport.verifiable'), machine: t('common.machineName') }),
    [t],
  );
  const cardPayload = useMemo(() => certificatePayload(1, new Date()), []);

  useEffect(() => {
    if (sound && faulted) alarm.start();
    else alarm.stop();
    return () => alarm.stop();
  }, [sound, faulted, alarm]);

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

  return (
    <div className="fixed inset-0 bg-black text-white">
      <Canvas
        shadows="percentage"
        dpr={[1, 2]}
        camera={{ position: [8.5, 4.2, 10], fov: 40, near: 0.1, far: 80 }}
        gl={{ antialias: true }}
      >
        <color attach="background" args={[PALETTE.hall]} />
        <FactoryWorld
          registry={registry}
          faulted={faulted}
          quality="high"
          lang={lang}
          labels={state.phase === 'running' || state.phase === 'fault' || state.phase === 'resolved'}
          hallTitle={t('demo.hallSign')}
          t={t}
        />
        <GhostHands source={ghost} handScale={1.6} />
        {state.phase === 'resolved' && !state.dash && <PassportCard texts={cardTexts} payload={cardPayload} position={[1.9, 2.4, 1.6]} scale={1.5} />}
        <PlaybackRunner playbackRef={playbackRef} registry={registry} />
        <StageCamera phase={state.phase} />
        <DebugProbe />
      </Canvas>
      <AlarmVignette active={faulted && state.phase !== 'resolved'} />
      <DebugOverlay />
      <div className="absolute right-4 top-4 z-20">
        <Counter state={state} now={now} size="big" />
      </div>
      <div className="absolute left-4 top-4 z-20 flex gap-2">
        <button
          type="button"
          className="btn !border-surface !bg-ink !text-surface"
          aria-pressed={sound}
          onClick={() => {
            if (!sound) alarm.unlock();
            setSound(!sound);
          }}
        >
          {sound ? t('demo.stage.soundOn') : t('demo.stage.soundOff')}
        </button>
      </div>
      {state.phase === 'partner' && (
        <div className="absolute left-4 top-20 z-20 w-[min(34rem,42vw)]">
          <PartnerMoment state={state} now={now} big />
        </div>
      )}
      {state.phase === 'published' && instruction && (
        <div className="absolute bottom-40 left-1/2 z-20 w-[min(46rem,60vw)] -translate-x-1/2 rounded-2xl bg-black/75 px-5 py-3">
          <p className="text-sm font-semibold uppercase">{t('common.stepOf', { current: state.step + 1, total: instruction.steps.length })}</p>
          <p className="text-2xl font-bold">{tl(instruction.steps[state.step].title)}</p>
          <p className="text-lg">{tl(instruction.steps[state.step].text)}</p>
        </div>
      )}
      {state.dash && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 p-8">
          <div className="w-full max-w-5xl space-y-5 rounded-3xl bg-surface p-8 text-ink">
            <h2 className="text-4xl font-bold">{t('demo.dash.title')}</h2>
            <div className="grid grid-cols-3 gap-4">
              {/* was der pilot misst, mit den zielen aus der balanced scorecard: ziele, keine ergebnisse */}
              {(['firstFix', 'downtime', 'certified'] as const).map((k) => (
                <div key={k} className="card">
                  <p className="text-sm font-semibold text-ink-soft">{t(`dashboard.${k}`)}</p>
                  <p className="text-3xl font-bold">{t(k === 'firstFix' ? 'dashboard.goalFirstFix' : k === 'downtime' ? 'dashboard.goalMttr' : 'dashboard.goalCertified')}</p>
                </div>
              ))}
            </div>
            <h3 className="text-2xl font-bold">{t('demo.dash.live')}</h3>
            {feedback.length === 0 ? (
              <p className="text-xl">{t('demo.dash.empty')}</p>
            ) : (
              <ul className="space-y-3">
                {[...feedback].reverse().slice(0, 3).map((f, i) => (
                  <li key={f.id} className="rounded-2xl border-2 border-line p-4">
                    <p className="flex items-center gap-3 text-lg font-semibold">
                      {i === 0 && <Chip kind="new">{t('demo.dash.fresh')}</Chip>}
                      {f.errorCode} · {t(`complete.causes.${f.cause}`)} · {t('demo.dash.from')}
                    </p>
                    {f.solution && <p className="text-2xl">{f.solution}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      {state.phase === 'resolved' && !state.dash && (
        <div className="absolute left-1/2 top-[55%] z-20 -translate-x-1/2">
          <SavingsBox state={state} now={now} />
        </div>
      )}
      <div className="absolute right-4 top-52 z-20 w-56 rounded-2xl bg-surface p-3 text-ink">
        <p className="text-sm font-bold">{t('demo.stage.qrTitle')}</p>
        {qr && <img src={qr} alt={audienceUrl} width={200} height={200} className="mx-auto" />}
        <p className="break-all text-[0.6rem] text-ink-soft">{audienceUrl}</p>
        <p className="text-xs">{t('demo.stage.qrHint')}</p>
      </div>
      {/* untertitel und hinweise stehen übereinander, damit lange texte nichts verdecken */}
      <div className="absolute inset-x-0 bottom-2 z-20 flex flex-col items-center gap-2 px-4">
        <p className="max-w-5xl rounded-2xl bg-black/75 px-6 py-3 text-center text-2xl font-bold leading-snug min-[1600px]:text-3xl" aria-live="polite">
          {t(`demo.beats.b${beat}`)}
        </p>
        <div className="flex w-full flex-wrap gap-2 text-sm">
          <span className="rounded bg-black/60 px-3 py-1">{simCost}</span>
        </div>
      </div>
    </div>
  );
}
