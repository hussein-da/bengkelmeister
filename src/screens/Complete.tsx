import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { AudioMessage } from '../components/AudioMessage';
import { Icon } from '../components/Icon';
import { LockExits } from '../components/TaskAccess';
import { Disclosure, Notice, PageTitle, Skeleton } from '../components/ui';
import { canonicalMachineId } from '../data/machines';
import { useInstructions } from '../data/repo';
import { CAUSES, CONDITIONS, getSession, listProofs, saveCompletion } from '../db/store';
import type { Cause, Condition } from '../db/store';
import { applyModelRules } from '../lib/machines';
import { canFinish } from '../lib/proof';
import type { CompletionStatus } from '../lib/proof';
import type { RepairSession } from '../lib/session';
import { canListen, listen } from '../lib/speech';
import { navigate } from '../router';
import { useAccess } from '../state/access';
import { useMachines } from '../state/machines';
import { activeSessionId, savedReach, setActiveSession } from '../state/session';
import { useT } from '../state/settings';

const CAUSE_ICONS: Record<Cause, string> = { moisture: 'drop', dust: 'dust', voltage: 'bolt', wear: 'wear', other: 'dots' };
const CONDITION_ICONS: Record<Condition, string> = { heat: 'heat', humidity: 'drop', dust: 'dust', voltage: 'bolt', other: 'dots' };

// nur die reparatur dieses fensters mit allen nachweisen lässt sich abschließen
type Gate = { status: 'loading' | 'none' | 'incomplete' } | { status: 'ok'; sessionId: string };

// feldbericht mit drei fragen, danach steht die reparatur im servicebuch
export function CompleteScreen({ id }: { id: string }) {
  const { t, tl, lang } = useT();
  const { items, loading } = useInstructions();
  const accessFor = useAccess();
  const machines = useMachines();
  const [session, setSession] = useState<RepairSession | null>(null);
  const phoneBan = session?.phoneBan ?? false;
  // regeln der maschine, an der die reparatur läuft
  const base = items.find((i) => i.id === id);
  const model = machines.modelOf(session?.machineId);
  const ins = useMemo(() => base && applyModelRules(base, session ? model : undefined), [base, model, session]);

  const [cause, setCause] = useState<Cause | null>(null);
  const [conditions, setConditions] = useState<Condition[]>([]);
  const [conditionOther, setConditionOther] = useState('');
  const [otherError, setOtherError] = useState(false);
  const [solution, setSolution] = useState('');
  const [audio, setAudio] = useState<Blob | null>(null);
  const [speechError, setSpeechError] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [listening, setListening] = useState(false);
  const stopListen = useRef<(() => void) | null>(null);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState<CompletionStatus | null>(null);
  const busy = useRef(false);
  const [gate, setGate] = useState<Gate>({ status: 'loading' });

  useEffect(() => () => stopListen.current?.(), []);
  // nach dem absenden steht die erfolgsmeldung ganz oben, die seite springt dorthin
  useEffect(() => {
    if (saved) document.getElementById('main')?.scrollTo({ top: 0 });
  }, [saved]);

  useEffect(() => {
    if (!ins) return;
    let alive = true;
    const check = async (): Promise<Gate> => {
      const active = activeSessionId(id);
      const s = active ? await getSession(active) : undefined;
      if (!s || s.state !== 'open' || s.instructionId !== id) return { status: 'none' };
      if (alive) setSession(s);
      return canFinish(ins, await listProofs(s.id), savedReach(s.id)) ? { status: 'ok', sessionId: s.id } : { status: 'incomplete' };
    };
    check().then(
      (g) => alive && setGate(g),
      () => alive && setGate({ status: 'none' }),
    );
    return () => {
      alive = false;
    };
    // die anleitung selbst ändert sich während des berichts nicht, ihre kennung genügt
  }, [id, ins?.id]);

  const toggleCondition = (c: Condition) =>
    setConditions((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));

  const speak = () => {
    if (listening) {
      stopListen.current?.();
      return;
    }
    setListening(true);
    stopListen.current = listen(
      lang,
      (text) => setSolution((prev) => `${prev} ${text}`.trim()),
      (failed) => {
        setListening(false);
        setSpeechError(Boolean(failed) && failed !== 'no-speech' && failed !== 'aborted');
      },
    );
    setSpeechError(false);
  };

  const save = async () => {
    const otherMissing = conditions.includes('other') && !conditionOther.trim();
    setOtherError(otherMissing);
    if (!cause) setError(true);
    if (!cause || otherMissing) return;
    if (!ins || gate.status !== 'ok' || busy.current) return;
    busy.current = true;
    stopListen.current?.();
    try {
      // abschluss, bericht und eintrag entstehen gemeinsam, synchronisiert wird später simuliert
      const status = await saveCompletion(gate.sessionId, ins, {
        cause,
        // reihenfolge der auswahlliste, nicht der klicks
        conditions: CONDITIONS.filter((c) => conditions.includes(c)),
        conditionOther: conditions.includes('other') ? conditionOther.trim() : undefined,
        solution: solution.trim(),
        audio: audio ?? undefined,
        photo: phoneBan ? undefined : (photo ?? undefined),
      });
      setActiveSession(id, null);
      setSaved(status);
    } catch {
      // sitzung wurde schon beendet, zum beispiel in einem anderen fenster
      setGate({ status: 'none' });
    }
  };

  if (saved && ins) {
    const waiting = saved === 'awaitingAcceptance';
    return (
      <div className="flex flex-1 flex-col gap-4">
        {/* erfolg ganz oben, mit haken: die meldung ist das erste, was der techniker sieht */}
        <div role="status" className="flex flex-col items-center gap-2 pt-6 pb-2 text-center">
          <span className="success-mark">
            <Icon name="check" size={32} />
          </span>
          <h1 className="text-2xl font-bold">{t('complete.sentTitle')}</h1>
          <p className="text-ink-soft">{tl(ins.title)}</p>
        </div>
        {waiting ? <Notice tone="warn">{t('complete.savedWaiting')}</Notice> : <Notice tone="ok">{t('complete.saved')}</Notice>}
        <ul className="list">
          {(
            [
              { to: `/machine/${canonicalMachineId(session?.machineId)}`, icon: 'book', label: t('complete.toLog') },
              { to: '/passport', icon: 'badge', label: t('complete.toPassport') },
            ] as const
          ).map((row) => (
            <li key={row.to}>
              <button type="button" className="row-link" onClick={() => navigate(row.to)}>
                <span className="icon-tile">
                  <Icon name={row.icon} size={22} />
                </span>
                <span className="flex-1 font-semibold">{row.label}</span>
                <Icon name="forward" size={20} />
              </button>
            </li>
          ))}
        </ul>
        <div className="guide-nav sticky -bottom-6 -mx-4 mt-auto -mb-6 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button type="button" className="btn btn-primary btn-lg w-full" onClick={() => navigate('/')}>
            <Icon name="home" />
            {t('complete.toHome')}
          </button>
        </div>
      </div>
    );
  }

  if (!ins) return loading ? <Skeleton /> : <Notice tone="warn">{t('guide.notFound')}</Notice>;
  const access = accessFor(ins);
  if (!access.allowed) {
    return (
      <div className="space-y-4">
        <PageTitle>{tl(ins.title)}</PageTitle>
        <LockExits access={access} />
      </div>
    );
  }

  if (gate.status === 'loading' || machines.loading) return <Skeleton />;
  if (gate.status !== 'ok') {
    return (
      <div className="space-y-4">
        <PageTitle>{tl(ins.title)}</PageTitle>
        <Notice tone="warn">{gate.status === 'incomplete' ? t('complete.proofMissing') : t('complete.noSession')}</Notice>
        <button type="button" className="btn btn-primary w-full" onClick={() => navigate(`/guide/${id}`)}>
          <Icon name="book" />
          {t('machine.openGuide')}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-6">
      {/* kopf wie in der anleitung: schließen führt zurück zum letzten schritt */}
      <div className="flex items-center gap-1">
        <button type="button" className="icon-btn -ml-3" aria-label={t('guide.close')} onClick={() => navigate(`/guide/${id}`)}>
          <Icon name="x" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink-soft">{tl(ins.title)}</p>
          <h1 className="text-xl leading-tight font-bold">{t('complete.title')}</h1>
        </div>
      </div>
      <p className="-mt-3 text-ink-soft">{t('complete.intro')}</p>
      {access.requiresMasterAcceptance && <Notice tone="warn">{t(ins.redLine ? 'access.masterAcceptance' : 'access.remoteAcceptance')}</Notice>}

      <fieldset className="space-y-2">
        <legend className="mb-2 text-lg font-bold">{t('complete.causeLabel')}</legend>
        <div role="radiogroup" aria-label={t('complete.causeLabel')} className="grid grid-cols-2 gap-2">
          {CAUSES.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={cause === c}
              className={`pick relative flex-col !items-start !gap-2 !text-left ${c === 'other' ? 'col-span-2' : ''}`}
              onClick={() => {
                setCause(c);
                setError(false);
              }}
            >
              {/* symbol über dem text: auch lange wörter („Kelembapan“) passen in die halbe breite */}
              <Icon name={CAUSE_ICONS[c]} size={24} className="text-brand" />
              <span className="font-semibold leading-tight">{t('complete.causes.' + c)}</span>
              {cause === c && <Icon name="checkCircle" size={20} className="absolute top-3 right-3 text-brand" />}
            </button>
          ))}
        </div>
        {error && (
          <p role="alert" className="alert-text">
            {t('complete.causeRequired')}
          </p>
        )}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-lg font-bold">{t('complete.conditionsLabel')}</legend>
        <div className="flex flex-wrap gap-2">
          {CONDITIONS.map((c) => {
            const on = conditions.includes(c);
            return (
              <button key={c} type="button" role="checkbox" aria-checked={on} className="toggle-chip" onClick={() => toggleCondition(c)}>
                <Icon name={on ? 'check' : CONDITION_ICONS[c]} size={18} />
                {t('complete.conditions.' + c)}
              </button>
            );
          })}
        </div>
        <p className="text-sm text-ink-soft">{t('complete.conditionsHint')}</p>
        {conditions.includes('other') && (
          <div className="space-y-1">
            <label htmlFor="cond-other" className="block font-semibold">
              {t('complete.otherLabel')}
            </label>
            <input
              id="cond-other"
              className="field"
              value={conditionOther}
              required
              aria-invalid={otherError}
              aria-describedby={otherError ? 'cond-other-err' : undefined}
              onChange={(e) => {
                setConditionOther(e.target.value);
                setOtherError(false);
              }}
            />
            {otherError && (
              <p id="cond-other-err" role="alert" className="alert-text">
                {t('complete.otherRequired')}
              </p>
            )}
          </div>
        )}
      </fieldset>

      <div className="space-y-2">
        <label htmlFor="solution" className="block text-lg font-bold">
          {t('complete.solutionLabel')} <span className="text-base font-normal text-ink-soft">({t('common.optional')})</span>
        </label>
        <div className="relative">
          <textarea
            id="solution"
            className={`field min-h-24 ${canListen() ? 'pr-14' : ''}`}
            value={solution}
            placeholder={t('complete.solutionHint')}
            onChange={(e) => setSolution(e.target.value)}
          />
          {canListen() && (
            <button
              type="button"
              className={`icon-btn absolute top-1 right-1 ${listening ? '!bg-danger !text-surface' : 'text-brand'}`}
              onClick={speak}
              aria-pressed={listening}
              aria-label={listening ? t('recorder.listening') : t('recorder.speak')}
            >
              <Icon name="mic" size={22} />
            </button>
          )}
        </div>
        {speechError && (
          <p role="alert" className="alert-text">
            {t('recorder.speechFailed')}
          </p>
        )}
      </div>

      {/* zusätze sind freiwillig und bleiben eingeklappt */}
      <Disclosure icon="plus" summary={t('complete.extras')}>
        <div className="space-y-4">
          <section className="space-y-2" aria-labelledby="audio-h">
            <h2 id="audio-h" className="flex items-center gap-2 font-semibold">
              <Icon name="mic" size={20} />
              {t('complete.audioLabel')}
            </h2>
            <AudioMessage value={audio} onChange={setAudio} />
          </section>
          {!phoneBan && (
            <label className="btn w-full cursor-pointer">
              <Icon name={photo ? 'check' : 'camera'} />
              <span>
                {t('complete.photoLabel')}
                {photo ? `: ${photo.name}` : ''}
              </span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e: ChangeEvent<HTMLInputElement>) => setPhoto(e.target.files?.[0] ?? null)}
              />
            </label>
          )}
        </div>
      </Disclosure>

      <div className="guide-nav sticky -bottom-6 -mx-4 mt-auto -mb-6 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <button type="button" className="btn btn-primary btn-lg w-full" onClick={() => void save()}>
          <Icon name="send" />
          {t('complete.save')}
        </button>
      </div>
    </div>
  );
}
