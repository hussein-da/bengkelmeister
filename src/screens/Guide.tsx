import { useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { HelpTiers } from '../components/HelpTiers';
import { Icon } from '../components/Icon';
import { PhotoButton, ProofBox } from '../components/ProofBox';
import { SafetyNote } from '../components/SafetyNote';
import { Sheet } from '../components/Sheet';
import { StepMediaView } from '../components/StepMediaView';
import { CategoryBadge, LockExits } from '../components/TaskAccess';
import { BackButton, Chip, Notice, PageTitle, ReviewChip, Skeleton } from '../components/ui';
import { Watermark } from '../components/Watermark';
import { useInstructions } from '../data/repo';
import { saveFailedStep, saveProof } from '../db/store';
import { testFailedStep } from '../state/testmode';
import { openForStaff } from '../lib/access';
import type { NewProof } from '../db/store';
import { formatDate, formatTime } from '../lib/format';
import { isStepProven, isValidProof, maxReachableStep, proofOptions, requirementFor } from '../lib/proof';
import { canSpeak, speak, stopSpeaking, voiceAvailable } from '../lib/speech';
import { stepUtterance } from '../lib/voiceText';
import { navigate } from '../router';
import { useHelpPartner } from '../state/help';
import { GuideScene, useModelLoading } from '../scene/Stage';
import { useAccess } from '../state/access';
import { useGuideMachine, useMachines } from '../state/machines';
import { saveReach, saveStep, savedReach, savedStep, setHelpContext, useRepairSession } from '../state/session';
import { useSettings, useT } from '../state/settings';

// übungsmodus: ohne nachweise, ohne sitzung, für jede stufe offen
interface Practice {
  onDone: () => void;
  onExit: () => void;
}

// eine anleitung, ein schritt pro bildschirm. oben: wo bin ich. mitte: modell, titel, sicherheit, text.
// unten im daumenbereich: zurück und genau eine hauptaktion (foto, erledigt, weiter)
export function GuideScreen({ id, practice }: { id: string; practice?: Practice }) {
  const { t, tl, lang } = useT();
  const { items, loading } = useInstructions();
  // an der gescannten maschine gelten die regeln ihres modells
  const { ins, machine, loading: machinesLoading } = useGuideMachine(items.find((i) => i.id === id));
  const machines = useMachines();
  const accessFor = useAccess();
  // meister und hersteller sehen die anleitung nur an, ohne nachweise und abschluss
  const { role, rulesOf } = useSettings();
  const executes = role === 'technician' && !practice;
  // gesperrte anleitungen legen keine reparatursitzung an
  const repair = useRepairSession(ins, machine?.serial, { plantId: machine?.plantId, ...rulesOf(machine?.plantId) }, executes && !machinesLoading && ins !== undefined && accessFor(ins).allowed);
  const helpPartner = useHelpPartner(machine?.serial);

  const [wanted, setWanted] = useState(0);
  // erster schritt ohne nachweis, den der techniker noch nicht als erledigt bestätigt hat
  const [reach, setReach] = useState(0);
  const [playToken, setPlayToken] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [voiceMissing, setVoiceMissing] = useState(false);
  const [proofError, setProofError] = useState(false);
  const [deviceNumber, setDeviceNumber] = useState<string | null>(null);
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const [helpOpen, setHelpOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  // foto oder 3d-modell, gilt für alle schritte dieser anleitung
  const [view, setView] = useState<'photo' | '3d'>('photo');

  const session = repair.state.status === 'ready' ? repair.state : null;
  const sessionId = session?.session.id;
  const proofs = session?.proofs ?? [];
  // regel des werks, mit der die reparatur begonnen hat
  const phoneBan = session?.session.phoneBan ?? false;
  // kein weg am lockout, an fehlenden nachweisen oder unbestätigten schritten vorbei, auch nicht beim fortsetzen
  const unconfirmed = ins ? ins.steps.findIndex((_, i) => i >= reach && requirementFor(ins, i) === 'none') : -1;
  const limit = ins ? Math.min(maxReachableStep(ins, proofs), unconfirmed === -1 ? ins.steps.length - 1 : unconfirmed) : 0;
  const index = ins ? Math.min(wanted, executes ? limit : ins.steps.length - 1) : 0;
  const step = ins?.steps[index];
  const showMedia = view === 'photo' && (step?.media?.length ?? 0) > 0;
  const stepId = step?.id;

  // nach neuladen oder hilfe geht es beim letzten schritt weiter
  useEffect(() => {
    if (!sessionId) return;
    setWanted(savedStep(sessionId));
    setReach(savedReach(sessionId));
  }, [sessionId]);
  const confirmStep = (i: number) => {
    const next = Math.max(reach, i + 1);
    setReach(next);
    if (sessionId) saveReach(sessionId, next);
  };
  const goTo = (next: number) => {
    setWanted(next);
    // der nächste schritt beginnt oben
    document.getElementById('main')?.scrollTo(0, 0);
    setProofError(false);
    if (sessionId) saveStep(sessionId, next);
  };

  // jeder schritt wird beim ersten erreichen einmal von selbst vorgelesen (vorlesen-knopf zum wiederholen oder stoppen).
  // kurze verzögerung: beim fortsetzen springt die anleitung erst auf den gespeicherten schritt, der wird dann gelesen
  const spoken = useRef(new Set<string>());
  const currentStep = useRef(stepId);
  currentStep.current = stepId;
  const readNow = useRef<(blocked: () => void) => void>(() => undefined);
  useEffect(() => {
    spoken.current = new Set();
  }, [ins?.id]);
  useEffect(() => {
    stopSpeaking();
    setSpeaking(false);
    setVoiceMissing(false);
    if (!stepId || spoken.current.has(stepId)) return () => stopSpeaking();
    const timer = setTimeout(() => {
      spoken.current.add(stepId);
      readNow.current(() => {
        // vom browser blockiert: beim nächsten tipp irgendwo auf der seite nachholen
        spoken.current.delete(stepId);
        const retry = () => {
          if (currentStep.current !== stepId || spoken.current.has(stepId)) return;
          spoken.current.add(stepId);
          readNow.current(() => spoken.current.delete(stepId));
        };
        window.addEventListener('pointerup', retry, { once: true });
      });
    }, 400);
    return () => {
      clearTimeout(timer);
      stopSpeaking();
    };
  }, [stepId]);

  if (machinesLoading) return <Skeleton />;
  if (!ins || !step) {
    return loading ? <Skeleton /> : <Notice tone="warn">{t('guide.notFound')}</Notice>;
  }

  // schließen führt zurück zur maschine, in der übung zum modul, sonst zur liste
  const exit = () => {
    if (practice) return practice.onExit();
    if (executes) return navigate(machine ? `/machine/${machine.serial}` : '/machine');
    navigate('/guides');
  };

  // die sperre gilt auch beim direktaufruf der adresse
  const access = practice ? openForStaff(ins) : accessFor(ins);
  if (!access.allowed) {
    return (
      <div className="space-y-4">
        <PageTitle eyebrow={t('access.locked')}>{tl(ins.title)}</PageTitle>
        <CategoryBadge category={ins.category} />
        <LockExits access={access} />
        <BackButton onClick={exit} />
      </div>
    );
  }

  if (executes && repair.state.status === 'loading') return <Skeleton />;
  if (repair.state.status === 'ask') {
    const started = new Date(repair.state.session.startedAt);
    return (
      <div className="space-y-4">
        <PageTitle eyebrow={tl(ins.title)} hint={t('session.askText', { date: formatDate(started, lang), time: formatTime(started, lang) })}>
          {t('session.askTitle')}
        </PageTitle>
        <button type="button" className="btn btn-primary btn-lg w-full" onClick={repair.continueOpen}>
          <Icon name="forward" />
          {t('session.continue')}
        </button>
        <button type="button" className="btn w-full" onClick={repair.startNew}>
          <Icon name="plus" />
          {t('session.startNew')}
        </button>
      </div>
    );
  }

  const total = ins.steps.length;
  const last = index === total - 1;
  const partName = t('parts.' + step.part);
  const machineName = machine ? (machines.modelOf(machine.serial)?.name ?? null) : null;

  // automatisch: still überspringen, wenn es keine stimme gibt (der hinweis kommt nur beim tippen auf „vorlesen“)
  readNow.current = (blocked) => {
    const text = stepUtterance(step, lang);
    if (!canSpeak() || !voiceAvailable(lang, text)) return;
    setSpeaking(true);
    speak(text, lang, () => setSpeaking(false), blocked);
  };

  const toggleSpeech = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    const text = stepUtterance(step, lang);
    if (!voiceAvailable(lang, text)) {
      setVoiceMissing(true);
      return;
    }
    setVoiceMissing(false);
    setSpeaking(true);
    speak(text, lang, () => setSpeaking(false));
  };

  const requirement = requirementFor(ins, index);
  const options = proofOptions(requirement, phoneBan);
  // pflichtaktion des schritts: nachweis (lockout, kritischer schritt) oder die bestätigung „erledigt“
  const needsConfirm = executes && requirement === 'none';
  const confirmed = index < reach;
  const proven = !executes || (isStepProven(ins, index, proofs) && (!needsConfirm || confirmed));
  const proof = proofs.find((p) => p.stepId === step.id);
  const proofValid = proof !== undefined && isValidProof(requirement, proof);
  // ohne handyverbot ist das pflichtfoto die hauptaktion unten. mit handyverbot braucht es gerätenummer oder abzeichnung in der box
  const photoInBar = executes && requirement !== 'none' && !proofValid && !options.plantDevice && session !== null;

  const addProof = async (input: NewProof) => {
    if (!sessionId) return;
    try {
      repair.addProof(await saveProof(sessionId, input));
      setProofError(false);
    } catch {
      // sitzung wurde zum beispiel in einem anderen fenster beendet
      setProofError(true);
    }
  };
  // die nummer des letzten fotos ist der vorschlag, bis jemand sie ändert
  const device = deviceNumber ?? proofs.find((p) => p.deviceNumber)?.deviceNumber ?? '';
  const onPhoto = (blob: File) =>
    void addProof({
      kind: 'photo',
      stepId: step.id,
      deviceNumber: phoneBan ? device.trim() : undefined,
      blob,
    });
  const onSignOff = (signedBy: string) => void addProof({ kind: 'signoff', stepId: step.id, signedBy });

  const helpTo = (to: string) => {
    setHelpContext({ machineId: machine?.serial, instructionId: ins.id, step: index });
    navigate(to);
  };

  const reportFailed = async () => {
    testFailedStep();
    await saveFailedStep({ machineId: machine?.serial ?? ins.machineId, instructionId: ins.id, stepId: step.id });
    setFailed((prev) => new Set(prev).add(step.id));
  };

  const finish = () => navigate(`/complete/${ins.id}`);

  // die eine hauptaktion unten
  let primary;
  if (last && practice) {
    primary = (
      <button type="button" className="btn btn-ok btn-lg nowrap flex-1" onClick={practice.onDone}>
        <Icon name="check" />
        {t('learn.practiceDone')}
      </button>
    );
  } else if (last && !executes) {
    primary = (
      <button type="button" className="btn btn-primary btn-lg flex-1" onClick={() => navigate('/guides')}>
        <Icon name="book" />
        {t('guide.toGuides')}
      </button>
    );
  } else if (photoInBar) {
    primary = <PhotoButton disabled={!session} primary className="btn-lg flex-1" label={requirement === 'lockout' ? t('proof.takeLockoutPhoto') : t('proof.takePhoto')} onPhoto={onPhoto} />;
  } else if (needsConfirm && !confirmed && session) {
    // bestätigen und weitergehen in einem tipp: der text sagt, was der tipp bedeutet
    primary = (
      <button
        type="button"
        className={`btn btn-lg ${last ? 'btn-ok' : 'btn-primary'} flex-1`}
        onClick={() => {
          confirmStep(index);
          if (last) finish();
          else goTo(index + 1);
        }}
      >
        <Icon name="check" />
        {last ? t('guide.doneFinish') : t('guide.doneNext')}
      </button>
    );
  } else if (last) {
    primary = (
      <button type="button" className="btn btn-ok btn-lg nowrap flex-1" disabled={!proven} aria-describedby={proven ? undefined : 'blocked'} onClick={finish}>
        <Icon name="check" />
        {t('guide.finish')}
      </button>
    );
  } else {
    primary = (
      <button type="button" className="btn btn-primary btn-lg nowrap flex-1" disabled={!proven} aria-describedby={proven ? undefined : 'blocked'} aria-label={t('guide.next')} onClick={() => goTo(index + 1)}>
        {t('common.next')}
        <Icon name="forward" />
      </button>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <Watermark />
      {practice && <Notice icon="learn">{t('learn.practiceBanner')}</Notice>}

      {/* wo bin ich: anleitung, schritt, fortschritt */}
      <div className="space-y-2">
        <div className="flex items-center gap-1">
          <button type="button" className="icon-btn -ml-3" aria-label={t('guide.close')} onClick={exit}>
            <Icon name="x" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink-soft">{tl(ins.title)}</p>
            {/* der chip bricht bei wenig platz in die nächste zeile, statt den titel zu quetschen (indonesisch) */}
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="tabular font-bold">{t('common.stepOf', { current: index + 1, total })}</span>
              {access.requiresMasterAcceptance && (ins.redLine ? <Chip kind="redLine">{t('wizard.redLine')}</Chip> : <Chip kind="remote">{t('wizard.remote')}</Chip>)}
            </p>
          </div>
          <button type="button" className="icon-btn -mr-3" aria-label={t('guide.details')} onClick={() => setInfoOpen(true)}>
            <Icon name="info" />
          </button>
        </div>
        <div className="steps-bar" role="progressbar" aria-label={t('guide.progress')} aria-valuemin={1} aria-valuemax={total} aria-valuenow={index + 1}>
          {ins.steps.map((s, i) => (
            <span key={s.id} data-state={i < index ? 'done' : i === index ? 'current' : undefined} />
          ))}
        </div>
      </div>
      {ins.placeholder && <Notice>{t('guide.placeholderBanner')}</Notice>}

      {/* modell oder foto, das bauteil des schritts ist markiert */}
      <div
        className="viewer h-[40dvh] max-h-[26rem] min-h-56"
        role={showMedia ? undefined : 'img'}
        aria-label={showMedia ? undefined : `${t('guide.model3d', { machine: machineName ? tl(machineName) : '' })}. ${t('guide.highlighted', { part: partName })}. ${t('guide.rotateHint')}`}
      >
        {showMedia ? (
          <StepMediaView key={step.id} media={step.media!} />
        ) : (
          <ErrorBoundary fallback={<p className="p-4">{t('common.error')}</p>}>
            <GuideScene instruction={ins} stepIndex={index} playToken={playToken} />
          </ErrorBoundary>
        )}
        <div className="viewer-overlay top-3 left-3 right-3">
          <span className="viewer-chip min-w-0" aria-hidden="true">
            <span className="viewer-dot" />
            <span className="truncate">{partName}</span>
          </span>
          {step.media && step.media.length > 0 && (
            <div role="radiogroup" aria-label={t('media.view')} className="segmented ml-auto !p-0.5">
              {(['photo', '3d'] as const).map((v) => (
                <button key={v} type="button" role="radio" aria-checked={view === v} aria-label={t(v === 'photo' ? 'media.photo' : 'media.model')} className="!min-h-9 !px-2.5" onClick={() => setView(v)}>
                  <Icon name={v === 'photo' ? 'camera' : 'cube'} size={18} />
                </button>
              ))}
            </div>
          )}
        </div>
        {!showMedia && <ViewerStatus hint={index === 0} />}
        {!showMedia && step.transforms.length > 0 && (
          <div className="viewer-overlay right-3 bottom-3">
            {/* rund und klein: das bild bleibt frei, der name steht für vorleser und als tooltip da */}
            <button type="button" className="btn !size-12 !rounded-full !p-0 shadow-md" aria-label={t('guide.replay')} title={t('guide.replay')} onClick={() => setPlayToken((n) => n + 1)}>
              <Icon name="play" size={20} />
            </button>
          </div>
        )}
      </div>

      {/* der schritt: titel, sicherheit, text */}
      <section key={`text-${step.id}`} aria-live="polite" className="page-enter space-y-3">
        <h1 className="text-2xl leading-tight font-bold">{tl(step.title)}</h1>
        {step.safety && <SafetyNote text={step.safety} />}
        <p className="text-lg leading-relaxed">{tl(step.text)}</p>
        {step.partNumber && (
          <p>
            <Chip icon="file">{t('guide.partNumber', { number: step.partNumber })}</Chip>
          </p>
        )}
      </section>

      {/* werkzeuge: vorlesen, freiwilliges foto, hilfe */}
      <div className="flex flex-wrap gap-2">
        {canSpeak() && (
          <button type="button" className="btn flex-1" aria-pressed={speaking} onClick={toggleSpeech}>
            <Icon name={speaking ? 'speakerOff' : 'speaker'} />
            {speaking ? t('guide.stopListening') : t('guide.listen')}
          </button>
        )}
        {executes && requirement === 'none' && options.photo && !proofValid && session && (
          <PhotoButton disabled={false} primary={false} className="flex-1" label={t('proof.photoShort')} onPhoto={onPhoto} />
        )}
        {executes && (
          <button type="button" className="btn flex-1" aria-haspopup="dialog" onClick={() => setHelpOpen(true)}>
            <Icon name="help" />
            {t('guide.getHelp')}
          </button>
        )}
      </div>
      {voiceMissing && <Notice tone="warn">{t('guide.noVoice')}</Notice>}
      {executes && (proofError || !session) && <Notice tone="warn">{t('guide.photoFailed')}</Notice>}
      {/* befund b4: die regel des werks gilt so, wie sie beim beginn der reparatur war. eine änderung sagt die anleitung an */}
      {executes && session && rulesOf(machine?.plantId).phoneBan !== phoneBan && <Notice tone="info">{t(phoneBan ? 'guide.banChangedOff' : 'guide.banChangedOn')}</Notice>}
      {executes && (
        <ProofBox
          key={`proof-${step.id}`}
          requirement={requirement}
          phoneBan={phoneBan}
          proof={proof}
          disabled={!session}
          deviceNumber={device}
          onDeviceNumber={setDeviceNumber}
          onPhoto={onPhoto}
          onSignOff={onSignOff}
          photoInBar={photoInBar}
        />
      )}

      {/* zurück geht immer, daneben die eine hauptaktion */}
      <div className="guide-nav sticky -bottom-6 -mx-4 mt-auto -mb-6 space-y-2 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {!proven && !photoInBar && !(needsConfirm && session) && (
          <p id="blocked" className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
            <Icon name="lock" size={16} />
            <span>{t(requirement === 'lockout' ? 'proof.blockedLockout' : requirement === 'critical' ? 'proof.blocked' : 'guide.confirmHint')}</span>
          </p>
        )}
        <div className="flex gap-2">
          <button type="button" className="btn btn-lg !px-4" disabled={index === 0} aria-label={t('guide.previous')} onClick={() => goTo(index - 1)}>
            <Icon name="back" />
          </button>
          <div className="flex min-w-0 flex-1">{primary}</div>
        </div>
      </div>

      {executes && (
        <Sheet open={helpOpen} onClose={() => setHelpOpen(false)} title={t('help.sheetTitle')}>
          <HelpTiers
            partner={helpPartner.partner}
            unavailable={helpPartner.unavailable}
            onGuide={() => {
              setHelpOpen(false);
              setPlayToken((n) => n + 1);
            }}
            onChat={() => helpTo('/help/chat')}
            onCall={() => helpTo('/call')}
          />
          <div className="space-y-2">
            {failed.has(step.id) ? (
              <Notice tone="ok">{t('guide.failedSaved', { machine: machines.label(machine?.serial), step: index + 1, title: tl(step.title) })}</Notice>
            ) : (
              <>
                <button type="button" className="btn w-full" onClick={() => void reportFailed()}>
                  <Icon name="warn" />
                  {t('guide.failed')}
                </button>
                <p className="text-sm text-ink-soft">{t('guide.failedInfo')}</p>
              </>
            )}
          </div>
        </Sheet>
      )}

      <Sheet open={infoOpen} onClose={() => setInfoOpen(false)} title={tl(ins.title)}>
        <div className="flex flex-wrap gap-2">
          <CategoryBadge category={ins.category} />
          <ReviewChip review={ins.review} />
          <Chip icon="user">{t('guide.author', { name: ins.author })}</Chip>
          {ins.source === 'recorded' && <Chip kind="new">{t('guide.newlyRecorded')}</Chip>}
          {ins.translationSimulated && <Chip kind="translation">{t('guide.machineTranslated')}</Chip>}
          {executes && phoneBan && <Chip icon="lock">{t('proof.banOn')}</Chip>}
          {machine && !practice && <Chip icon="cube" className="!whitespace-normal">{machines.label(machine.serial)}</Chip>}
        </div>
        {access.requiresMasterAcceptance && <Notice tone={ins.redLine ? 'danger' : 'info'}>{t(ins.redLine ? 'access.masterAcceptance' : 'access.remoteAcceptance')}</Notice>}
        <p className="text-sm text-ink-soft">{t('guide.rotateHint')}</p>
      </Sheet>
    </div>
  );
}

// links unten, neben „bewegung abspielen“: erst der ladehinweis, danach im ersten schritt kurz „ziehen zum drehen“.
// nicht mittig: dort liegen stecker und ablagering des lockout-schritts. der status bleibt im dom, damit vorleser ihn ansagen
function ViewerStatus({ hint }: { hint: boolean }) {
  const { t } = useT();
  const loading = useModelLoading();
  return (
    <>
      <div className="viewer-overlay left-3 bottom-3" role="status">
        {loading && (
          <span className="viewer-chip">
            <Icon name="download" size={16} />
            {t('guide.loading3d')}
          </span>
        )}
      </div>
      {!loading && hint && (
        <div className="viewer-overlay viewer-hint left-3 bottom-3" aria-hidden="true">
          <span className="viewer-chip">
            <Icon name="rotate" size={16} />
            {t('guide.rotateShort')}
          </span>
        </div>
      )}
    </>
  );
}
