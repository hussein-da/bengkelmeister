import { Icon } from '../components/Icon';
import { Chip, Disclosure, PageTitle } from '../components/ui';
import { DEFAULT_SERIAL } from '../data/machines';
import { PLANTS } from '../data/plants';
import { navigate } from '../router';
import { useMachines } from '../state/machines';
import { activeMachine } from '../state/session';
import { useSettings, useT } from '../state/settings';

// regeln je werk als schalterliste. laufende reparaturen behalten die regel, mit der sie begonnen haben
export function SettingsScreen() {
  const { t, tl } = useT();
  const { rulesOf, setPhoneBan } = useSettings();
  const { plantOf } = useMachines();
  const current = plantOf(activeMachine() ?? DEFAULT_SERIAL)?.id;
  // das werk der gescannten maschine steht oben
  const plants = [...PLANTS].sort((a, b) => Number(b.id === current) - Number(a.id === current));
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-1">
        <button type="button" className="icon-btn -ml-3" aria-label={t('common.back')} onClick={() => navigate('/')}>
          <Icon name="back" />
        </button>
        <div className="min-w-0 flex-1 pt-1">
          <PageTitle hint={t('settings.phoneBanShort')}>{t('settings.phoneBan')}</PageTitle>
        </div>
      </div>
      <ul className="list">
        {plants.map((plant) => {
          const { phoneBan } = rulesOf(plant.id);
          return (
            <li key={plant.id}>
              <button
                type="button"
                role="switch"
                aria-checked={phoneBan}
                aria-label={`${t('settings.phoneBan')}: ${tl(plant.name)}`}
                className="row-link"
                onClick={() => setPhoneBan(plant.id, !phoneBan)}
              >
                <span className="icon-tile">
                  <Icon name={phoneBan ? 'phoneOff' : 'factory'} size={22} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="font-semibold leading-snug">{tl(plant.name)}</span>
                  <span className="text-sm text-ink-soft">{plant.region}</span>
                  {plant.id === current && (
                    <span>
                      <Chip icon="pin">{t('settings.currentPlant')}</Chip>
                    </span>
                  )}
                </span>
                <span className="switch" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      <Disclosure plain icon="info" summary={t('settings.whatMeans')}>
        <div className="space-y-2 text-ink-soft">
          <p>{t('settings.phoneBanHint')}</p>
          <p>{t('settings.sessionHint')}</p>
        </div>
      </Disclosure>
    </div>
  );
}
