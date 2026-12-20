import { lazy, useState } from 'react';
import { Icon } from '../components/Icon';
import { PartnerPicker } from '../components/PartnerPicker';
import { useDay } from '../components/Seal';
import { BackButton, Chip, Disclosure, Notice, PageTitle, LevelMark, Section, Skeleton, TaskState } from '../components/ui';
import { MODULES, REFRESHER_ID, moduleById } from '../data/modules';
import { formatDate, formatTime } from '../lib/format';
import { EXAM_LEVEL, PASS_RIGHT, gradeQuiz, isAnswered, isStageOpen, isStageRecognised, nextLearnStep, stageStatus } from '../lib/learning';
import type { LearnModule, Learning, QuizResult } from '../lib/learning';
import { canRenew } from '../lib/seal';
import { nextVisit, zoneLabel } from '../lib/time';
import { LEVELS } from '../lib/types';
import type { Level } from '../lib/types';
import { navigate } from '../router';
import { renewSeal, sealOf, useAcceptances, useCurrentPartner } from '../state/acceptances';
import { useLearning } from '../state/learning';
import { useSettings, useT } from '../state/settings';

// die anleitung mit 3d lädt erst mit der übung, der lernpfad bleibt leicht
const GuideScreen = lazy(() => import('./Guide').then((m) => ({ default: m.GuideScreen })));

export function LearnScreen() {
  const { role } = useSettings();
  return role === 'partner' ? <PartnerLearn /> : <LearnPath />;
}

// stand von übung oder quiz, mit wort und symbol, nie nur farbe
// recognised: die stufe steht im zertifikat als erreicht, dann zählt der teil als anerkannt statt offen
function State({ on, recognised = false, children }: { on: boolean; recognised?: boolean; children: string }) {
  const { t } = useT();
  return (
    <TaskState done={on || recognised}>
      {children}: {t(on ? 'learn.done' : recognised ? 'learn.recognised' : 'learn.todo')}
    </TaskState>
  );
}

// ein modul als zeile: ein tipp öffnet es
function ModuleRow({ module: m, progressId = m.id, learning, locked = false, recognised = false }: { module: LearnModule; progressId?: string; learning: Learning; locked?: boolean; recognised?: boolean }) {
  const { t, tl } = useT();
  const p = learning.modules[progressId];
  const practised = Boolean(p?.practisedAt);
  const passed = Boolean(p?.passedAt);
  const done = (practised && passed) || recognised;
  return (
    <li>
      <button type="button" className="row-link" disabled={locked} onClick={() => navigate(`/learn/${m.id}`)}>
        <span className={`icon-tile ${done ? '!bg-ok-soft !text-ok-strong' : ''}`}>
          <Icon name={locked ? 'lock' : done ? 'check' : 'learn'} size={22} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="leading-snug font-semibold">{tl(m.title)}</span>
          <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <State on={practised} recognised={recognised}>{t('learn.practice')}</State>
            <State on={passed} recognised={recognised}>{t('learn.quiz')}</State>
          </span>
        </span>
        {!locked && <Icon name="forward" size={20} />}
      </button>
    </li>
  );
}

// der eine nächste schritt im lernpfad, ein tipp startet übung, quiz oder praxisprüfung
function NextUp() {
  const { t, tl } = useT();
  const { profile } = useSettings();
  const { learning } = useLearning();
  const next = nextLearnStep(profile.level, learning, MODULES);
  if (!next) return <Notice tone="ok">{t('learn.allDone')}</Notice>;
  const exam = next.kind === 'exam';
  const level = exam ? EXAM_LEVEL : (next.module.level ?? EXAM_LEVEL);
  const title = exam ? t('learn.exam') : tl(next.module.title);
  const what = exam ? t('training.title') : t(next.kind === 'practice' ? 'learn.practice' : 'learn.quiz');
  const go = () => navigate(exam ? '/training' : `/learn/${next.module.id}/${next.kind}`);
  return (
    <button type="button" className="next-card card card-link border-l-4 !border-l-brand" onClick={go} aria-label={`${t('learn.next')}: ${what}, ${title}`}>
      <span className="flex items-center gap-3">
        <span className="icon-tile icon-tile-lg !bg-brand !text-surface">
          <Icon name={exam ? 'cube' : next.kind === 'practice' ? 'play' : 'learn'} size={24} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="eyebrow">{t('learn.next')}</span>
          <span className="leading-tight font-semibold">{title}</span>
          <span className="text-sm text-ink-soft">
            {what} · {t('passport.level', { level })}
          </span>
        </span>
        <Icon name="forward" className="text-ink-soft" />
      </span>
    </button>
  );
}

// lernpfad des technikers: oben der nächste schritt, darunter die drei stufen als listen
function LearnPath() {
  const { t } = useT();
  const { profile } = useSettings();
  const { learning } = useLearning();
  return (
    <div className="space-y-6">
      <PageTitle hint={t('learn.intro')}>{t('learn.path')}</PageTitle>
      <NextUp />
      {LEVELS.map((level) => {
        const status = stageStatus(learning, MODULES, level);
        const open = isStageOpen(profile.level, level);
        const reached = profile.level >= level;
        return (
          <Section
            key={level}
            id={`stage-${level}`}
            title={
              <span className="inline-flex items-center gap-2">
                <LevelMark level={level} />
                <span>{`${t('passport.level', { level })} · ${t(`learn.stages.${level}`)}`}</span>
              </span>
            }
            action={
              status.passed ? (
                <Chip kind="checked">{t('learn.passed')}</Chip>
              ) : reached ? (
                // neutral: die stufe kommt aus dem profil, nicht aus dem lernpfad
                <Chip icon="user">{t('learn.preset')}</Chip>
              ) : (
                // fortschritt im lernbereich: petrol getönt
                <Chip kind="progress" icon={open ? undefined : 'lock'}>
                  <span className="tabular">{t('learn.progress', { done: status.done, total: status.total })}</span>
                </Chip>
              )
            }
          >
            {!open && (
              <p className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
                <Icon name="lock" size={18} />
                {t('learn.locked', { level: level - 1 })}
              </p>
            )}
            <ul className="list">
              {MODULES.filter((m) => m.level === level).map((m) => (
                <ModuleRow key={m.id} module={m} learning={learning} locked={!open} recognised={isStageRecognised(profile.level, level)} />
              ))}
              {level === EXAM_LEVEL && <ExamRow open={open} />}
            </ul>
            {level === EXAM_LEVEL && open && <Booking />}
          </Section>
        );
      })}
      <Section id="vr-free" title={t('training.title')}>
        <ul className="list">
          <li>
            <button type="button" className="row-link" onClick={() => navigate('/training')}>
              <span className="icon-tile">
                <Icon name="cube" size={22} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold">{t('training.all')}</span>
                <span className="text-sm text-ink-soft">{t('learn.headset')}</span>
              </span>
              <Icon name="forward" size={20} />
            </button>
          </li>
        </ul>
      </Section>
    </div>
  );
}

// praxisprüfung der stufe 3 als zeile, das letzte training steht darunter
function ExamRow({ open }: { open: boolean }) {
  const { t } = useT();
  const { learning } = useLearning();
  const passed = Boolean(learning.examPassedAt);
  const last = learning.training;
  return (
    <li>
      <button type="button" className="row-link" disabled={!open} onClick={() => navigate('/training')}>
        <span className={`icon-tile ${passed ? '!bg-ok-soft !text-ok-strong' : ''}`}>
          <Icon name={!open ? 'lock' : passed ? 'check' : 'cube'} size={22} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="leading-snug font-semibold">{t('learn.exam')}</span>
          <span className="text-sm text-ink-soft">
            <State on={passed}>{t('learn.examShort')}</State>
          </span>
          {last && (
            <span className="text-sm text-ink-soft">
              {t('training.last', { right: last.right, total: last.total, result: t(last.passed ? 'learn.passed' : 'training.open') })}
            </span>
          )}
        </span>
        {open && <Icon name="forward" size={20} />}
      </button>
    </li>
  );
}

const MIN_NOTICE_MS = 7 * 86400000;

// drei termine ab der nächsten woche, werktags um 9 uhr wib
function examDates(from: Date): Date[] {
  const dates: Date[] = [];
  let last = new Date(from.getTime() + MIN_NOTICE_MS);
  for (let i = 0; i < 3; i++) dates.push((last = nextVisit(last)));
  return dates;
}

// termin im trainingszentrum: aufklappen, termin tippen, fertig
function Booking() {
  const { t, lang, zone } = useT();
  const { learning, book } = useLearning();
  const [dates] = useState(() => examDates(new Date()));
  const label = (at: Date) => `${formatDate(at, lang, zone)}, ${formatTime(at, lang, zone)} ${zoneLabel(zone, at, lang)}`;
  if (learning.booking)
    return (
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <Notice tone="ok">{t('learn.booked', { date: label(new Date(learning.booking)) })}</Notice>
        </div>
        <button type="button" className="btn" onClick={() => book(undefined)}>
          <Icon name="x" />
          {t('learn.cancelBooking')}
        </button>
      </div>
    );
  return (
    <Disclosure icon="calendar" summary={t('learn.book')}>
      <div className="space-y-2" role="group" aria-label={t('learn.chooseDate')}>
        <p className="text-sm text-ink-soft">{t('learn.examText')}</p>
        {dates.map((d) => (
          <button key={d.toISOString()} type="button" className="btn w-full" onClick={() => book(d.toISOString())}>
            <Icon name="calendar" />
            {label(d)}
          </button>
        ))}
      </div>
    </Disclosure>
  );
}

// auffrischung für die werkstatt, erneuert ein abgelaufenes oder entzogenes siegel
function PartnerLearn() {
  const { t } = useT();
  const day = useDay();
  const [partner, setPartner] = useCurrentPartner();
  const acceptances = useAcceptances();
  const { learning } = useLearning();
  const m = moduleById(REFRESHER_ID)!;
  if (!acceptances) return <Skeleton lines={2} />;
  const state = sealOf(partner, acceptances);
  return (
    <div className="space-y-4">
      <PageTitle hint={t('learn.partnerIntro')}>{t('nav.learn')}</PageTitle>
      <PartnerPicker value={partner.id} onChange={setPartner} />
      <Notice tone={canRenew(state.status) ? 'warn' : 'info'}>
        {canRenew(state.status) ? t('learn.renewPossible', { status: t(`seal.status.${state.status}`) }) : t('learn.renewNotNeeded', { date: day(state.validUntil) })}
      </Notice>
      <ul className="list">
        <ModuleRow module={m} progressId={refresherKey(partner.id)} learning={learning} />
      </ul>
    </div>
  );
}

const refresherKey = (partnerId: string) => `${REFRESHER_ID}:${partnerId}`;

// modul und schlüssel des fortschritts, partner sehen nur die auffrischung und techniker nur den lernpfad
function useModule(id: string) {
  const { role, profile } = useSettings();
  const [partner] = useCurrentPartner();
  const found = moduleById(id);
  if (role === 'partner') return found?.id === REFRESHER_ID ? { module: found, key: refresherKey(partner.id), partner } : null;
  return found?.level && isStageOpen(profile.level, found.level) ? { module: found, key: found.id, partner: null } : null;
}

function NotOpen() {
  const { t } = useT();
  return (
    <div className="space-y-4">
      <PageTitle>{t('nav.learn')}</PageTitle>
      <Notice tone="warn">{t('learn.notOpen')}</Notice>
      <BackButton onClick={() => navigate('/learn')} />
    </div>
  );
}

// kopf mit zurück-symbol wie in den übrigen unterseiten
function Head({ back, hint, children }: { back: string; hint?: string; children: string }) {
  const { t } = useT();
  return (
    <div className="flex items-start gap-1">
      <button type="button" className="icon-btn -ml-3" aria-label={t('common.back')} onClick={() => navigate(back)}>
        <Icon name="back" />
      </button>
      <div className="min-w-0 flex-1 pt-1">
        <PageTitle hint={hint}>{children}</PageTitle>
      </div>
    </div>
  );
}

// untere leiste mit der einen hauptaktion im daumenbereich
const BAR = 'guide-nav sticky -bottom-6 -mx-4 mt-auto -mb-6 space-y-2 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]';

function StepTile({ n, done, locked = false }: { n: number; done: boolean; locked?: boolean }) {
  return (
    <span className={`icon-tile tabular text-lg font-bold ${done ? '!bg-ok-soft !text-ok-strong' : locked ? '!bg-canvas !text-ink-soft' : ''}`} aria-hidden="true">
      {locked ? <Icon name="lock" size={20} /> : n}
    </span>
  );
}

// modul in zwei schritten: übung, dann quiz. die leiste unten startet, was als nächstes dran ist
export function ModuleScreen({ id }: { id: string }) {
  const { t, tl } = useT();
  const { learning } = useLearning();
  const found = useModule(id);
  if (!found) return <NotOpen />;
  const { module: m, key } = found;
  const p = learning.modules[key];
  const practised = Boolean(p?.practisedAt);
  const passed = Boolean(p?.passedAt);
  const practice = () => navigate(`/learn/${m.id}/practice`);
  const quiz = () => navigate(`/learn/${m.id}/quiz`);
  return (
    <div className="flex flex-1 flex-col gap-4">
      <Head back="/learn" hint={t('learn.workload')}>
        {tl(m.title)}
      </Head>
      <ol className="list">
        <li>
          <button type="button" className="row-link" onClick={practice}>
            <StepTile n={1} done={practised} />
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="font-semibold">{t('learn.practice')}</span>
              <span className="text-sm text-ink-soft">{t('learn.practiceText')}</span>
              <span className="text-sm text-ink-soft">
                <State on={practised}>{t('learn.practice')}</State>
              </span>
            </span>
            <Icon name="forward" size={20} />
          </button>
        </li>
        <li>
          <button type="button" className="row-link" disabled={!practised} onClick={quiz}>
            <StepTile n={2} done={passed} locked={!practised} />
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="font-semibold">{t('learn.quiz')}</span>
              <span className="text-sm text-ink-soft">{practised ? t('learn.quizText', { count: m.questions.length, pass: PASS_RIGHT }) : t('learn.practiceFirst')}</span>
              <span className="text-sm text-ink-soft">
                <State on={passed}>{t('learn.quiz')}</State>
              </span>
            </span>
            {practised && <Icon name="forward" size={20} />}
          </button>
        </li>
      </ol>
      {m.level && (
        <ul className="list">
          <li>
            <button type="button" className="row-link" onClick={() => navigate(`/training/${m.guideId}`)}>
              <span className="icon-tile">
                <Icon name="cube" size={22} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold">{t('training.start')}</span>
                <span className="text-sm text-ink-soft">{t('learn.headset')}</span>
              </span>
              <Icon name="forward" size={20} />
            </button>
          </li>
        </ul>
      )}
      <div className={BAR}>
        {!practised ? (
          <button type="button" className="btn btn-primary btn-lg w-full" onClick={practice}>
            <Icon name="play" />
            {t('learn.startPractice')}
          </button>
        ) : !passed ? (
          <button type="button" className="btn btn-primary btn-lg w-full" onClick={quiz}>
            <Icon name="learn" />
            {t('learn.startQuiz')}
          </button>
        ) : (
          <button type="button" className="btn btn-primary btn-lg w-full" onClick={() => navigate('/learn')}>
            <Icon name="learn" />
            {t('learn.toPath')}
          </button>
        )}
      </div>
    </div>
  );
}

// anleitung ohne nachweise und ohne eintrag ins servicebuch
export function PracticeScreen({ id }: { id: string }) {
  const found = useModule(id);
  const { practised } = useLearning();
  if (!found) return <NotOpen />;
  const back = `/learn/${id}`;
  return (
    <GuideScreen
      id={found.module.guideId}
      practice={{
        onExit: () => navigate(back),
        onDone: () => {
          practised(found.key);
          navigate(back);
        },
      }}
    />
  );
}

type Outcome = QuizResult & { raised?: Level; renewed?: boolean };

export function QuizScreen({ id }: { id: string }) {
  const { t, tl } = useT();
  const found = useModule(id);
  const { profile } = useSettings();
  const acceptances = useAcceptances();
  const { learning, quizDone, reset } = useLearning();
  const [answers, setAnswers] = useState<(number | undefined)[]>([]);
  const [missing, setMissing] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [before] = useState(profile.level);

  if (!found) return <NotOpen />;
  const { module: m, key, partner } = found;
  if (!learning.modules[key]?.practisedAt && !outcome) return <NotOpen />;

  const submit = () => {
    if (!isAnswered(m.questions, answers)) {
      setMissing(true);
      return;
    }
    const result = gradeQuiz(m.questions, answers);
    let renewed: boolean | undefined;
    if (partner && result.passed && acceptances) {
      renewed = renewSeal(partner, acceptances);
      // die nächste erneuerung verlangt wieder das ganze modul
      reset(key);
    } else quizDone(key, result.passed);
    setOutcome({ ...result, renewed });
    document.getElementById('main')?.scrollTo(0, 0);
  };
  const again = () => {
    setAnswers([]);
    setOutcome(null);
    setMissing(false);
    document.getElementById('main')?.scrollTo(0, 0);
  };
  const raised = profile.level > before;
  const answered = m.questions.filter((_, i) => answers[i] !== undefined).length;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <Head back={`/learn/${id}`} hint={tl(m.title)}>
        {t('learn.quiz')}
      </Head>
      {outcome && (
        <div className="space-y-3">
          <Notice tone={outcome.passed ? 'ok' : 'info'}>{t(outcome.passed ? 'learn.quizPassed' : 'learn.quizAgain', { right: outcome.right, total: outcome.total })}</Notice>
          {raised && <Notice tone="ok">{t('learn.raised', { level: profile.level })}</Notice>}
          {partner && outcome.passed && <Notice tone={outcome.renewed ? 'ok' : 'info'}>{t(outcome.renewed ? 'learn.renewed' : 'learn.renewNoChange')}</Notice>}
        </div>
      )}
      {m.questions.map((question, i) => (
        <fieldset key={i} className="card space-y-2" disabled={outcome !== null}>
          <legend className="float-left mb-2 w-full font-bold">
            {i + 1}. {tl(question.text)}
          </legend>
          <div className="clear-both space-y-2">
            {question.options.map((o, n) => {
              const chosen = answers[i] === n;
              const checked = outcome !== null;
              const right = checked && n === question.correct;
              const wrong = checked && chosen && !right;
              // nach dem prüfen: richtige antwort leuchtgrün, falsch gewählte rot, jeweils mit icon und label
              const state = right ? 'is-right' : wrong ? 'is-wrong' : chosen ? 'is-chosen' : '';
              return (
                <label key={n} className={`answer ${state}`}>
                  <input
                    type="radio"
                    className="size-5 shrink-0"
                    name={`q${i}`}
                    checked={chosen}
                    onChange={() => {
                      setAnswers((a) => Object.assign([...a], { [i]: n }));
                      setMissing(false);
                    }}
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span>{tl(o)}</span>
                    {right && <span className="answer-label">{t('learn.rightAnswer')}</span>}
                    {wrong && <span className="answer-label">{t('learn.yourAnswer')}</span>}
                  </span>
                  {right && <Icon name="check" />}
                  {wrong && <Icon name="x" />}
                </label>
              );
            })}
          </div>
          {outcome && <p className="text-ink-soft">{tl(question.why)}</p>}
        </fieldset>
      ))}
      <div className={BAR}>
        {missing && (
          <p role="alert" className="alert-text">
            {t('learn.answerAll')}
          </p>
        )}
        {!outcome ? (
          <button type="button" className="btn btn-primary btn-lg w-full" onClick={submit}>
            <Icon name="check" />
            {t('learn.submit')}
            <span className="tabular font-normal opacity-80">
              {answered}/{m.questions.length}
            </span>
          </button>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {!outcome.passed && (
              <button type="button" className="btn btn-primary" onClick={again}>
                <Icon name="reset" />
                {t('learn.tryAgain')}
              </button>
            )}
            {partner && outcome.passed && (
              <button type="button" className="btn btn-primary" onClick={() => navigate('/partner/seal')}>
                <Icon name="badge" />
                {t('learn.toSeal')}
              </button>
            )}
            {raised && (
              <button type="button" className="btn btn-primary" onClick={() => navigate('/passport')}>
                <Icon name="badge" />
                {t('learn.toPassport')}
              </button>
            )}
            <button type="button" className={`btn ${outcome.passed && !partner && !raised ? 'btn-primary' : ''}`} onClick={() => navigate('/learn')}>
              <Icon name="learn" />
              {t('learn.toPath')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
