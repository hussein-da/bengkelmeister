import { AppMark } from '../components/AppLogo';
import { LanguageSwitch, RoleList } from '../components/MoreSheet';
import { useSettings, useT } from '../state/settings';

// ein bildschirm, ein tipp: sprache steht oben (vorgabe bahasa indonesia), der tipp auf die rolle startet die app
export function Onboarding() {
  const { t } = useT();
  const { finishOnboarding } = useSettings();
  return (
    <div className="mx-auto max-w-xl space-y-6 pt-2">
      <div className="space-y-3">
        <AppMark size={56} />
        <h1 className="text-3xl leading-tight font-bold">{t('onboarding.title')}</h1>
        <p className="text-lg text-ink-soft">{t('onboarding.subtitle')}</p>
      </div>
      <LanguageSwitch />
      <section className="space-y-2" aria-labelledby="role-h">
        <h2 id="role-h" className="eyebrow">
          {t('onboarding.chooseRole')}
        </h2>
        <RoleList current={null} label={t('onboarding.chooseRole')} onPick={finishOnboarding} />
      </section>
      <p className="text-sm text-ink-soft">{t('onboarding.note')}</p>
    </div>
  );
}
