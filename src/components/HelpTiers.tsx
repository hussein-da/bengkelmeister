import type { ReactNode } from 'react';
import type { Partner } from '../data/partners';
import type { SealStatus } from '../lib/seal';
import { useT } from '../state/settings';
import { Icon } from './Icon';
import type { IconName } from './Icon';

interface Tier {
  icon: IconName;
  title: ReactNode;
  hint: ReactNode;
  onClick?: () => void;
  // aktuelle stufe: hervorgehoben, ohne pfeil
  here?: boolean;
  // empfohlene nächste stufe: gefüllt in der hauptfarbe
  next?: boolean;
  disabled?: boolean;
}

// hilfe in drei stufen als treppe: anleitung, lokaler partner, meister. die reihenfolge ist die regel
// here: stufe, auf der der techniker gerade steht (0: keine, etwa auf der hilfe-seite)
export function HelpTiers({
  partner,
  unavailable,
  onGuide,
  onChat,
  onCall,
  here = 1,
  guideTitle,
  guideHint,
}: {
  partner?: Partner;
  // zugeordnete werkstatt ohne gültiges siegel: sichtbar, aber nicht wählbar
  unavailable?: { partner: Partner; status: SealStatus };
  onGuide?: () => void;
  onChat: () => void;
  onCall: () => void;
  here?: 0 | 1 | 2;
  guideTitle?: ReactNode;
  guideHint?: ReactNode;
}) {
  const { t, tl } = useT();
  const tiers: Tier[] = [
    { icon: 'book', title: guideTitle ?? t('help.tier1'), hint: guideHint ?? t('help.tier1Hint'), onClick: onGuide, here: here === 1 },
    {
      icon: 'chat',
      title: partner ? tl(partner.name) : unavailable ? tl(unavailable.partner.name) : t('help.partner'),
      hint: partner ? t('help.tier2Hint') : unavailable ? t('help.sealBlocked', { status: t(`seal.status.${unavailable.status}`) }) : t('help.noPartnerShort'),
      onClick: partner ? onChat : undefined,
      next: partner !== undefined,
      disabled: !partner,
    },
    { icon: 'video', title: t('help.master'), hint: t('help.tier3Hint'), onClick: onCall, next: !partner },
  ];
  return (
    <ol className="list" aria-label={t('help.tiersLabel')}>
      {tiers.map((tier, i) => {
        const body = (
          <>
            <span className={`icon-tile relative ${tier.next ? '!bg-brand !text-brand-ink' : ''}`}>
              <Icon name={tier.icon} size={22} />
              <span className="tier-num" aria-hidden="true">
                {i + 1}
              </span>
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-xs font-bold tracking-wide uppercase">
                <span className="text-ink-soft">{t('help.tierLabel', { n: i + 1 })}</span>
                {tier.here && <span className="text-brand"> · {t('help.here')}</span>}
              </span>
              <span className="font-semibold leading-tight">{tier.title}</span>
              <span className="text-sm leading-snug text-ink-soft">{tier.hint}</span>
            </span>
            {tier.onClick && !tier.disabled && <Icon name={tier.here ? 'play' : 'forward'} size={20} />}
          </>
        );
        return (
          <li key={i}>
            {tier.onClick && !tier.disabled ? (
              <button type="button" className="row-link" onClick={tier.onClick}>
                {body}
              </button>
            ) : (
              <div className="row-link !cursor-default">{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
