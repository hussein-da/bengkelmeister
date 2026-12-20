import { useEffect, useState } from 'react';
import { AppMark } from './AppLogo';
import { useT } from '../state/settings';

// startbild: logo, name und satz zur app, einmal pro start der app (pro sitzung), nicht bei prüfseiten und live-ansichten.
// ein tipp oder eine taste überspringt es, sonst blendet es nach gut zwei sekunden aus
const KEY = 'bm.splash';
const SHOW_MS = 2000;
const FADE_MS = 400;

const seen = (): boolean => {
  try {
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return true;
  }
};

export function Splash({ enabled }: { enabled: boolean }) {
  const { t } = useT();
  const [phase, setPhase] = useState<'show' | 'fade' | 'gone'>(() => (enabled && !seen() ? 'show' : 'gone'));

  useEffect(() => {
    if (phase === 'gone') return;
    try {
      sessionStorage.setItem(KEY, '1');
    } catch {
      /* ohne speicher erscheint es beim nächsten start wieder, das ist unkritisch */
    }
    const t1 = setTimeout(() => setPhase('fade'), phase === 'show' ? SHOW_MS : 0);
    const t2 = phase === 'fade' ? setTimeout(() => setPhase('gone'), FADE_MS) : undefined;
    return () => {
      clearTimeout(t1);
      if (t2) clearTimeout(t2);
    };
  }, [phase]);

  if (phase === 'gone') return null;
  const skip = () => setPhase((p) => (p === 'show' ? 'fade' : p));
  return (
    <div className="splash" data-phase={phase} role="presentation" onClick={skip} onKeyDown={skip} tabIndex={-1}>
      <div className="splash-body">
        <span className="splash-mark">
          <AppMark size={104} />
        </span>
        <p className="splash-name">BengkelMeister</p>
        <p className="splash-tag">{t('onboarding.subtitle')}</p>
      </div>
      <span className="splash-bar" aria-hidden="true" />
    </div>
  );
}
