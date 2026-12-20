import { Icon } from '../../components/Icon';
import { PartnerPicker } from '../../components/PartnerPicker';
import { ShareWhatsApp } from '../../components/ShareWhatsApp';
import { Seal, useDay } from '../../components/Seal';
import { Chip, Disclosure, LevelChip, Notice, PageTitle, Section, Skeleton } from '../../components/ui';
import { WITHDRAW_COUNT, WITHDRAW_DAYS, canRenew, checkUrl, sealCheckId } from '../../lib/seal';
import { navigate, pageOrigin } from '../../router';
import { sealOf, useAcceptances, useCurrentPartner } from '../../state/acceptances';
import { useT } from '../../state/settings';

// siegel der werkstatt mit qr-code und zertifizierten technikern. erneuern steht oben, sobald es nötig ist
export function SealPage() {
  const { t, tl } = useT();
  const day = useDay();
  const [partner, setPartner] = useCurrentPartner();
  const acceptances = useAcceptances();
  if (!acceptances) return <Skeleton lines={4} />;
  const state = sealOf(partner, acceptances);
  return (
    <div className="space-y-6">
      <PageTitle hint={t('seal.intro')}>{t('nav.seal')}</PageTitle>
      <PartnerPicker value={partner.id} onChange={setPartner} />
      {state.withdrawnAt && <Notice tone="warn">{t('seal.withdrawnOn', { date: day(state.withdrawnAt) })}</Notice>}
      {canRenew(state.status) && (
        <button type="button" className="card card-link !flex items-center gap-3" onClick={() => navigate('/learn')}>
          <span className="icon-tile !bg-brand !text-brand-ink">
            <Icon name="learn" size={22} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
            <span className="font-bold">{t('seal.renewTitle')}</span>
            <span className="text-sm text-ink-soft">{t('seal.renewText')}</span>
          </span>
          <Icon name="forward" size={20} />
        </button>
      )}
      <Seal key={partner.id} partner={partner} state={state} />
      {state.status === 'valid' && <ShareWhatsApp text={t('share.sealText', { name: tl(partner.name) })} url={checkUrl(pageOrigin(), sealCheckId(partner.id))} />}
      <ul className="list">
        <li>
          <button type="button" className="row-link" onClick={() => navigate(`/check/${sealCheckId(partner.id)}`)}>
            <span className="icon-tile">
              <Icon name="qr" size={22} />
            </span>
            <span className="flex-1 font-semibold">{t('seal.openCheck')}</span>
            <Icon name="forward" size={20} />
          </button>
        </li>
      </ul>
      <Section title={t('seal.technicians')}>
        <ul className="list">
          {partner.technicians.map((x) => (
            <li key={x.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand" aria-hidden="true">
                {initials(tl(x.name))}
              </span>
              <span className="min-w-0 flex-1 font-semibold">{tl(x.name)}</span>
              <span className="flex shrink-0 flex-wrap justify-end gap-1">
                <LevelChip level={x.level}>{t('passport.level', { level: x.level })}</LevelChip>
                {x.k3 && <Chip kind="valid">K3</Chip>}
              </span>
            </li>
          ))}
        </ul>
      </Section>
      <Disclosure plain icon="info" summary={t('seal.ruleTitle')}>
        <div className="space-y-1">
          <p>{t('seal.rule', { count: WITHDRAW_COUNT, days: WITHDRAW_DAYS })}</p>
          <p className="text-ink-soft">{t('seal.rejected', { count: state.counted, max: WITHDRAW_COUNT, days: WITHDRAW_DAYS })}</p>
          <p className="text-ink-soft">{t('seal.noReplacement')}</p>
        </div>
      </Disclosure>
    </div>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
