import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '../components/Icon';
import type { IconName } from '../components/Icon';
import { beatOf } from '../lib/demo';
import type { DemoCommand } from '../lib/demo';
import { LANGS } from '../lib/types';
import { LIVE } from '../lib/nav';
import { navigate } from '../router';
import { useDemo, useNow } from '../state/demo';
import { useLanBase } from '../state/network';
import { useSettings, useT } from '../state/settings';

const SPEEDS = [30, 60, 120, 300];

function Big({ icon, children, onClick, tone = 'plain', disabled }: { icon: IconName; children: ReactNode; onClick: () => void; tone?: 'plain' | 'primary' | 'danger'; disabled?: boolean }) {
  const cls = tone === 'primary' ? 'btn-primary' : tone === 'danger' ? 'btn-dark' : '';
  return (
    <button type="button" className={`btn !min-h-20 text-lg ${cls}`} onClick={onClick} disabled={disabled}>
      <Icon name={icon} size={30} />
      {children}
    </button>
  );
}

function Status({ label, ok, detail }: { label: string; ok: boolean; detail: string }) {
  return (
    <li className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2">
      <span className={`size-4 shrink-0 rounded-full ${ok ? 'bg-ok' : 'bg-safety'}`} aria-hidden="true" />
      <span className="font-semibold">{label}</span>
      <span className="ml-auto text-end text-sm">{ok ? '✓ ' : '✗ '}{detail}</span>
    </li>
  );
}

// seite für die person, die vorführt: große knöpfe, status, hinweise auf simuliertes
export function RegieScreen() {
  const { t, lang } = useT();
  const { setLang } = useSettings();
  const demo = useDemo();
  const { state, dispatch, link, effectiveMode, instruction, sendFeedback } = demo;
  const now = useNow(500);
  const base = useLanBase();
  const [armed, setArmed] = useState(false);
  const armTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => void (armTimer.current && clearTimeout(armTimer.current)), []);

  const send = (c: DemoCommand) => dispatch(c);
  const resetAll = () => {
    if (!armed) {
      setArmed(true);
      armTimer.current = setTimeout(() => setArmed(false), 3000);
      return;
    }
    setArmed(false);
    send({ cmd: 'reset' });
  };

  const stepCount = instruction?.steps.length ?? 1;
  const nextKey = state.dash
    ? 'dash'
    : state.phase === 'published'
      ? state.step < stepCount - 1
        ? 'published'
        : 'publishedLast'
      : state.phase;
  const onNext = () => {
    if (state.phase === 'resolved') send({ cmd: 'dashboard' });
    else send({ cmd: 'next' });
  };
  const beat = beatOf(state, now);

  const peers = link.peers;
  const phones = peers.filter((p) => p.role === 'technician').length;
  const meister = peers.some((p) => p.role === 'meister');
  const stage = peers.some((p) => p.role === 'stage');

  const sendExample = () =>
    sendFeedback({
      id: `example-${Date.now().toString(36)}`,
      at: new Date().toISOString(),
      errorCode: 'E-204',
      cause: 'moisture',
      solution: 'Silica-Gel im Schaltschrank gegen Kondenswasser.',
      lang: state.lang,
    });


  return (
    <div className="mx-auto min-h-dvh max-w-4xl space-y-5 bg-canvas p-4 text-ink">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" className="btn" onClick={() => navigate('/')}>
          <Icon name="back" />
          {t('demo.live.back')}
        </button>
        <h1 className="text-3xl font-bold">{t('demo.regie.title')}</h1>
        <div className="flex gap-1" role="group" aria-label={t('common.language')}>
          {LANGS.map((l) => (
            <button key={l} type="button" lang={l} aria-pressed={l === lang} className={`btn !min-h-12 ${l === lang ? 'btn-primary' : ''}`} onClick={() => setLang(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </header>

      <section className="card space-y-2" aria-labelledby="now-h">
        <h2 id="now-h" className="text-sm font-semibold uppercase text-ink-soft">
          {t('demo.regie.beat', { n: beat })} · {t(`demo.phone.status.${state.phase}`)}
        </h2>
        <p className="text-2xl font-bold">{t(`demo.beats.b${beat}`)}</p>
        <p className="text-sm text-ink-soft">{t('demo.regie.subtitle')}</p>
      </section>

      <button type="button" className="btn btn-primary !min-h-24 w-full text-2xl" onClick={onNext}>
        <Icon name="forward" size={36} />
        {t('demo.regie.next', { what: t(`demo.regie.nextWhat.${nextKey}`) })}
      </button>

      <div className="grid gap-3 sm:grid-cols-2">
        <Big icon="warn" tone="danger" onClick={() => send({ cmd: 'fault' })} disabled={state.phase !== 'running'}>
          {t('demo.regie.fault')}
        </Big>
        <Big icon="chat" onClick={() => send({ cmd: 'partner' })} disabled={state.phase !== 'fault'}>
          {t('demo.regie.partner')}
        </Big>
        <Big icon="call" onClick={() => send({ cmd: 'call' })} disabled={state.phase !== 'partner'}>
          {t('demo.regie.call')}
        </Big>
        <Big icon="forward" onClick={() => send({ cmd: 'next' })}>
          {t('demo.regie.step')}
        </Big>
        <Big icon="globe" onClick={() => send({ cmd: 'cycleLang' })}>
          {t('demo.regie.lang', { lang: state.lang.toUpperCase() })}
        </Big>
        <Big icon="reset" onClick={() => send({ cmd: 'resetCounter' })} disabled={state.phase === 'running'}>
          {t('demo.regie.resetCounter')}
        </Big>
        <Big icon="trash" tone={armed ? 'danger' : 'plain'} onClick={resetAll}>
          {armed ? t('demo.regie.resetConfirm') : t('demo.regie.resetAll')}
        </Big>
        <Big icon="chart" onClick={() => send({ cmd: 'dashboard' })} disabled={state.phase !== 'resolved'}>
          {state.dash ? t('demo.regie.dashboardHide') : t('demo.regie.dashboard')}
        </Big>
        <Big icon="user" onClick={sendExample}>
          {t('demo.regie.exampleFeedback')}
        </Big>
      </div>

      <section className="card space-y-2" aria-labelledby="mode-h">
        <h2 id="mode-h" className="font-bold">
          {t('demo.regie.mode')}
        </h2>
        <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="mode-h">
          <button type="button" className={`btn !min-h-14 ${state.mode === 'live' ? 'btn-primary' : ''}`} aria-pressed={state.mode === 'live'} onClick={() => send({ cmd: 'mode', mode: 'live' })}>
            {t('demo.regie.modeLive')}
          </button>
          <button type="button" className={`btn !min-h-14 ${state.mode === 'playback' ? 'btn-primary' : ''}`} aria-pressed={state.mode === 'playback'} onClick={() => send({ cmd: 'mode', mode: 'playback' })}>
            {t('demo.regie.modePlayback')}
          </button>
        </div>
        <p className="text-sm">{effectiveMode === 'live' ? t('demo.stage.live') : t('demo.stage.playback')}</p>
        <p className="text-sm text-ink-soft">{t('demo.regie.fallbackHint')}</p>
        <label className="block font-semibold" htmlFor="speed">
          {t('demo.regie.speed')}
        </label>
        <select id="speed" className="field" value={state.speed} onChange={(e) => send({ cmd: 'speed', speed: Number(e.target.value) })}>
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s / 60}
            </option>
          ))}
        </select>
      </section>

      <section className="space-y-2" aria-labelledby="status-h">
        <h2 id="status-h" className="text-xl font-bold">
          {t('demo.regie.status')}
        </h2>
        <ul className="space-y-2">
          <Status label={t('demo.regie.relay')} ok={link.status === 'open'} detail={link.status === 'open' ? t('demo.regie.relayOpen', { ms: link.rttMs ?? 0 }) : t('demo.regie.relayOff')} />
          <Status label={t('demo.regie.quest')} ok={meister} detail={meister ? t('demo.regie.present') : t('demo.regie.absent')} />
          <Status label={t('demo.regie.phones')} ok={phones > 0} detail={phones > 0 ? t('demo.regie.count', { count: phones }) : t('demo.regie.absent')} />
          <Status label={t('demo.regie.stage')} ok={stage} detail={stage ? t('demo.regie.present') : t('demo.regie.absent')} />
        </ul>
      </section>

      <section className="card space-y-2" aria-labelledby="open-h">
        <h2 id="open-h" className="font-bold">
          {t('demo.regie.open')}
        </h2>
        <ul className="space-y-1 text-sm">
          {[
            ['openStage', LIVE.stage],
            ['openPhone', LIVE.technician],
            ['openMaster', LIVE.master],
          ].map(([key, path]) => (
            <li key={path}>
              <a className="inline-flex min-h-12 items-center font-semibold text-brand underline" href={`${base}${path}`} target="_blank" rel="noreferrer">
                {t(`demo.regie.${key}`)}
              </a>{' '}
              <span className="break-all text-ink-soft">{base}{path}</span>
            </li>
          ))}
          <li>
            {t('demo.regie.audienceLink')}: <span className="break-all text-ink-soft">{base}{LIVE.technician}?audience=1</span>
          </li>
        </ul>
      </section>
    </div>
  );
}
