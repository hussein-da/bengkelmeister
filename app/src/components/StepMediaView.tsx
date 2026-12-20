import { useState } from 'react';
import type { StepMedia } from '../lib/instruction';
import { withBase } from '../router';
import { useT } from '../state/settings';
import { Icon } from './Icon';

// fotos und kurze videos eines schritts. mehrere bilder lassen sich durchblättern
export function StepMediaView({ media }: { media: StepMedia[] }) {
  const { t, tl } = useT();
  const [i, setI] = useState(0);
  const [broken, setBroken] = useState(false);
  const m = media[Math.min(i, media.length - 1)];
  const src = withBase(`/${m.src}`);
  return (
    <figure className="relative h-full w-full bg-black">
      {broken ? (
        <p className="grid h-full place-items-center p-4 text-center text-white">{t('media.missing')}</p>
      ) : m.kind === 'photo' ? (
        <img src={src} alt={tl(m.alt)} className="h-full w-full object-contain" onError={() => setBroken(true)} />
      ) : (
        // stumm und ohne vorladen: spart datenvolumen, abspielen nur auf wunsch
        <video src={src} className="h-full w-full object-contain" controls muted playsInline preload="none" aria-label={tl(m.alt)} onError={() => setBroken(true)} />
      )}
      {media.length > 1 && (
        <div className="absolute inset-x-2 bottom-2 flex items-center justify-between">
          <button type="button" className="btn !min-h-12 !px-3" aria-label={t('media.previous')} disabled={i === 0} onClick={() => (setBroken(false), setI(i - 1))}>
            <Icon name="back" />
          </button>
          <span className="badge">{t('media.count', { current: i + 1, total: media.length })}</span>
          <button type="button" className="btn !min-h-12 !px-3" aria-label={t('media.next')} disabled={i === media.length - 1} onClick={() => (setBroken(false), setI(i + 1))}>
            <Icon name="forward" />
          </button>
        </div>
      )}
      <figcaption className="sr-only">{tl(m.alt)}</figcaption>
    </figure>
  );
}
