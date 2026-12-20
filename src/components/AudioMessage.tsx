import { useEffect, useRef, useState } from 'react';
import { MAX_AUDIO_SECONDS, canRecordAudio, formatSeconds, pickAudioType } from '../lib/audio';
import { useT } from '../state/settings';
import { Icon } from './Icon';

// abspielen einer gespeicherten audionachricht, zum beispiel beim meister oder hersteller
export function AudioPlayer({ blob, label }: { blob: Blob; label: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  // chrome schreibt in webm-aufnahmen keine länge. kurz ans ende springen, dann kennt der player die dauer
  const fixDuration = (a: HTMLAudioElement) => {
    if (a.duration !== Infinity) return;
    a.ontimeupdate = () => {
      a.ontimeupdate = null;
      a.currentTime = 0;
    };
    a.currentTime = 1e6;
  };
  return url ? (
    <audio controls preload="metadata" src={url} aria-label={label} className="w-full" onLoadedMetadata={(e) => fixDuration(e.currentTarget)} />
  ) : null;
}

type Phase = 'idle' | 'asking' | 'recording' | 'done';

// aufnehmen (mit timer) → stopp → anhören → neu aufnehmen oder löschen. gesendet wird mit dem bericht
export function AudioMessage({ value, onChange }: { value: Blob | null; onChange: (blob: Blob | null) => void }) {
  const { t } = useT();
  const [phase, setPhase] = useState<Phase>(value ? 'done' : 'idle');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<'denied' | 'missing' | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef(0);

  const cleanup = () => {
    window.clearInterval(timer.current);
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  };
  useEffect(() => () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
    cleanup();
  }, []);

  if (!canRecordAudio()) return <p className="text-ink-soft">{t('audio.unsupported')}</p>;

  const start = async () => {
    setError(null);
    setPhase('asking');
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      const name = (e as DOMException).name;
      setError(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'missing');
      setPhase(value ? 'done' : 'idle');
      return;
    }
    const type = pickAudioType((x) => MediaRecorder.isTypeSupported(x));
    const rec = new MediaRecorder(stream.current, type ? { mimeType: type } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
    rec.onstop = () => {
      cleanup();
      const blob = new Blob(chunks, { type: rec.mimeType || type || 'audio/webm' });
      onChange(blob.size > 0 ? blob : null);
      setPhase(blob.size > 0 ? 'done' : 'idle');
    };
    recorder.current = rec;
    rec.start(1000);
    const began = Date.now();
    setSeconds(0);
    setPhase('recording');
    timer.current = window.setInterval(() => {
      const s = (Date.now() - began) / 1000;
      setSeconds(s);
      if (s >= MAX_AUDIO_SECONDS && rec.state === 'recording') rec.stop();
    }, 250);
  };

  const stop = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  };

  const remove = () => {
    onChange(null);
    setPhase('idle');
    setSeconds(0);
  };

  return (
    <div className="space-y-2">
      {error && (
        <p role="alert" className="alert-text">
          {t(error === 'denied' ? 'audio.denied' : 'audio.missing')}
        </p>
      )}
      {phase === 'recording' ? (
        <button type="button" className="btn btn-dark w-full" onClick={stop}>
          <span className="rec-dot" aria-hidden="true" />
          <Icon name="stop" />
          {t('audio.stop')} · <span className="tabular-nums" aria-live="off">{formatSeconds(seconds)}</span>
        </button>
      ) : phase === 'done' && value ? (
        <div className="space-y-2 rounded-[var(--radius)] border-2 border-line-strong p-3">
          <p className="flex items-center gap-2 font-semibold">
            <Icon name="mic" />
            {t('audio.ready')}
          </p>
          <AudioPlayer blob={value} label={t('audio.listen')} />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn" onClick={() => void start()}>
              <Icon name="reset" />
              {t('audio.again')}
            </button>
            <button type="button" className="btn btn-quiet" onClick={remove}>
              <Icon name="trash" />
              {t('audio.delete')}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn w-full" disabled={phase === 'asking'} onClick={() => void start()}>
          <Icon name="mic" />
          {t('audio.record')}
        </button>
      )}
      <p className="text-sm text-ink-soft">{t('audio.hint', { max: MAX_AUDIO_SECONDS / 60 })}</p>
    </div>
  );
}
