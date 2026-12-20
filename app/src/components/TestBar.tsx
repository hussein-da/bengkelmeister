import { useEffect, useState } from 'react';
import { navigate } from '../router';
import { cancelTask, endTest, exportResults, finishTask, sendQueued, startTask, useQueuedCount, useTestConfig, useTestSession } from '../state/testmode';
import type { Outcome } from '../lib/testResult';
import { useSettings, useT } from '../state/settings';
import { Icon } from './Icon';
import { TaskState } from './ui';

const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

// kleiner balken für die moderation: aufgabe starten, ergebnis eintragen, test beenden
export function TestBar() {
  const { t, tl, lang } = useT();
  const { profile, setProfile, setLang } = useSettings();
  const session = useTestSession();
  const queued = useQueuedCount();
  const config = useTestConfig(session !== null);
  const [open, setOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const running = session?.current;

  useEffect(() => {
    if (!running) return;
    const tick = () => setSeconds(Math.max(0, Math.round((Date.now() - Date.parse(running.start)) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [running]);

  // offene ergebnisse vom letzten mal nachschicken
  useEffect(() => {
    if (session) void sendQueued();
  }, [session]);

  if (!session) return null;
  const plan = config?.[session.test];
  const tasks = plan?.tasks ?? [];
  const task = running ? tasks.find((x) => x.id === running.taskId) : undefined;
  const next = tasks.find((x) => !session.done.includes(x.id));

  const begin = (id: string) => {
    const x = tasks.find((y) => y.id === id);
    if (x?.lang && x.lang !== lang) setLang(x.lang);
    if (x?.role && x.role !== profile.role) setProfile({ ...profile, role: x.role });
    // zuerst zur startseite, damit die seitenliste dort beginnt
    if (x?.start) navigate(x.start);
    startTask(id);
    setOpen(false);
  };
  const finish = (o: Outcome) => {
    finishTask(o, lang);
    setOpen(true);
  };

  return (
    <div className="no-print border-b border-line bg-brand-soft px-3 py-1 text-sm" role="region" aria-label={t('test.region')}>
      {/* eine zeile: code, stand, knopf. langer text wird gekürzt, damit am handy platz bleibt */}
      <div className="flex items-center gap-2">
        <span className="badge shrink-0">{t('test.mode', { code: session.code })}</span>
        <span className={`min-w-0 flex-1 truncate ${running ? 'font-semibold' : ''}`} title={t('test.mode', { code: session.code })}>
          {running ? `${task ? tl(task.title) : running.taskId} · ${mmss(seconds)}` : t('test.done', { done: session.done.length, total: tasks.length })}
        </span>
        {queued > 0 && <span className="badge shrink-0">{t('test.queued', { count: queued })}</span>}
        <button type="button" className="btn shrink-0 !min-h-9 !px-2 !py-1 text-sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <Icon name={open ? 'x' : 'menu'} size={18} />
          {t('test.tasks')}
        </button>
      </div>

      {running && (
        <div className="mt-1 grid grid-cols-3 gap-1">
          <button type="button" className="btn !min-h-9 !px-1 text-sm btn-primary" onClick={() => finish('yes')}>
            {t('test.yes')}
          </button>
          <button type="button" className="btn !min-h-9 !px-1 text-sm" onClick={() => finish('partly')}>
            {t('test.partly')}
          </button>
          <button type="button" className="btn !min-h-9 !px-1 text-sm" onClick={() => finish('no')}>
            {t('test.no')}
          </button>
        </div>
      )}

      {open && (
        <div className="mt-2 space-y-2 pb-2">
          {plan ? <p className="font-semibold">{tl(plan.title)}</p> : <p>{config ? t('test.noPlan', { test: session.test }) : t('common.loading')}</p>}
          <ol className="space-y-1">
            {tasks.map((x, i) => (
              <li key={x.id} className="flex items-center gap-2">
                <span className="flex-1">
                  <TaskState done={session.done.includes(x.id)}>
                    {i + 1}. {tl(x.title)}
                  </TaskState>
                </span>
                {!running && (
                  <button type="button" className={`btn !min-h-9 !px-2 !py-1 text-sm ${x.id === next?.id ? 'btn-primary' : ''}`} onClick={() => begin(x.id)}>
                    <Icon name="play" size={16} />
                    {t('test.start')}
                  </button>
                )}
              </li>
            ))}
          </ol>
          {task && <p className="rounded-[var(--radius)] bg-surface p-2">{tl(task.text)}</p>}
          {running && (
            <button type="button" className="btn w-full !min-h-9 text-sm" onClick={cancelTask}>
              {t('test.cancel')}
            </button>
          )}
          <div className="grid grid-cols-2 gap-1">
            <button type="button" className="btn !min-h-9 text-sm" onClick={() => void exportResults(session.code)}>
              <Icon name="download" size={16} />
              {t('test.export')}
            </button>
            {ending ? (
              <button
                type="button"
                className="btn btn-dark !min-h-9 text-sm"
                onClick={() => {
                  void sendQueued().finally(endTest);
                }}
              >
                {t('test.endConfirm')}
              </button>
            ) : (
              <button type="button" className="btn !min-h-9 text-sm" onClick={() => setEnding(true)}>
                {t('test.end')}
              </button>
            )}
          </div>
          <p className="text-xs">{t('test.privacy')}</p>
        </div>
      )}
    </div>
  );
}
