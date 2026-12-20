import { useState } from 'react';
import { resetDatabase } from '../db/store';
import { clearAppKeys } from '../lib/reset';
import { withBase } from '../router';
import { useT } from '../state/settings';
import { Icon } from './Icon';

// löscht alle lokalen daten, damit jeder testteilnehmer gleich startet
export function DemoReset() {
  const { t } = useT();
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);

  const reset = async () => {
    try {
      await resetDatabase();
      clearAppKeys(localStorage);
      clearAppKeys(sessionStorage);
      // neu laden, damit nichts im speicher der seite übrig bleibt
      location.replace(withBase('/onboarding'));
    } catch {
      setFailed(true);
    }
  };

  if (!asking) {
    return (
      <button type="button" className="btn my-2 w-full" onClick={() => setAsking(true)}>
        <Icon name="reset" />
        {t('dev.reset')}
      </button>
    );
  }
  return (
    <div className="my-2 space-y-2" role="group" aria-label={t('dev.reset')}>
      <p className="alert-text">{t('dev.resetConfirm')}</p>
      {failed && <p className="alert-text">{t('dev.resetFailed')}</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" className="btn btn-dark" onClick={() => void reset()}>
          <Icon name="trash" />
          {t('dev.resetYes')}
        </button>
        <button type="button" className="btn" onClick={() => setAsking(false)}>
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
}
