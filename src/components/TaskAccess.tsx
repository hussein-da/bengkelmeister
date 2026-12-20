import { LOCK_EXIT } from '../lib/access';
import type { Access } from '../lib/access';
import type { Category } from '../lib/types';
import { navigate } from '../router';
import { useT } from '../state/settings';
import { Icon } from './Icon';
import { Chip, Notice } from './ui';

// kategorien in festen eigenen tönen: a violett, b pink, c braun
export function CategoryBadge({ category }: { category: Category }) {
  const { t } = useT();
  return (
    <Chip kind={category === 'A' ? 'catA' : category === 'B' ? 'catB' : 'catC'} className="!whitespace-normal">
      {t('access.category', { category, name: t(`access.categoryNames.${category}`) })}
    </Chip>
  );
}

// sperre mit grund und ausweg: fehlende stufe führt zum lernpfad, fehlende k3-nummer in den pass, hilfe gibt es immer
export function LockExits({ access }: { access: Access }) {
  const { t } = useT();
  const k3 = access.reason === 'k3Licence';
  return (
    <div className="space-y-3">
      <Notice tone="warn" icon="lock">
        <p>{k3 ? t('access.k3Needed') : t('access.levelNeeded', { level: access.neededLevel })}</p>
        <p className="font-normal">{k3 ? t('access.k3Hint') : t('access.levelHint', { level: access.neededLevel })}</p>
      </Notice>
      <button type="button" className="btn btn-primary w-full" onClick={() => navigate(LOCK_EXIT[access.reason ?? 'level'])}>
        <Icon name={k3 ? 'badge' : 'learn'} />
        {k3 ? t('access.toK3') : t('access.toLearn')}
      </button>
      <button type="button" className="btn w-full" onClick={() => navigate('/help')}>
        <Icon name="help" />
        {t('guide.getHelp')}
      </button>
    </div>
  );
}
