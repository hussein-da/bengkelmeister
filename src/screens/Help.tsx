import { Glossary } from '../components/Glossary';
import { HelpTiers } from '../components/HelpTiers';
import { Icon } from '../components/Icon';
import { PartnerMap } from '../components/PartnerMap';
import { Disclosure, LevelChip, PageTitle, Section } from '../components/ui';
import { DISTRIBUTOR } from '../data/partners';
import { formatPhoneId } from '../lib/format';
import { navigate } from '../router';
import { useHelpPartner, useHelpTopic } from '../state/help';
import { useT } from '../state/settings';

// hilfe als treppe wie in der case study: anleitung, lokaler partner, meister. darunter, wer der partner ist
export function Help() {
  const { t, tl } = useT();
  const { topic, ins, label } = useHelpTopic();
  // partner des werks, in dem die maschine steht
  const { partner, unavailable, via } = useHelpPartner(topic.machineId);
  const inRepair = ins !== undefined && topic.step !== undefined;

  return (
    <div className="space-y-6">
      <PageTitle hint={t('help.intro')}>{t('help.title')}</PageTitle>

      {inRepair && (
        <button type="button" className="card card-link flex items-center gap-3 border-l-4 !border-l-brand" onClick={() => navigate(`/guide/${ins.id}`)}>
          <span className="icon-tile">
            <Icon name="wrench" size={22} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col text-left">
            <span className="eyebrow">{t('help.contextTitle')}</span>
            <span className="font-semibold leading-snug">{label}</span>
          </span>
          <Icon name="forward" size={20} />
        </button>
      )}

      <HelpTiers
        here={0}
        partner={partner}
        unavailable={unavailable}
        guideTitle={inRepair ? t('help.tier1') : t('help.tier1Guides')}
        guideHint={inRepair ? t('help.back') : t('help.tier1GuidesHint')}
        onGuide={() => navigate(inRepair ? `/guide/${ins.id}` : '/guides')}
        onChat={() => navigate('/help/chat')}
        onCall={() => navigate('/call')}
      />

      {partner && (
        <Section title={t('help.partner')}>
          <div className="card space-y-3">
            <div>
              <p className="font-bold leading-tight">{tl(partner.name)}</p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-soft">
                <LevelChip level={partner.level}>{t('passport.level', { level: partner.level })}</LevelChip>
                <span>{via === 'distributor' ? t('help.assignedBy', { name: tl(DISTRIBUTOR.name) }) : t('help.fromManufacturer')}</span>
              </p>
            </div>
            <ul className="space-y-2">
              {partner.technicians.map((p) => (
                <li key={p.id} className="flex items-center gap-3">
                  {/* initialen statt foto, wie bei den meistern im call */}
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft font-bold text-brand" aria-hidden="true">
                    {tl(p.name)
                      .split(' ')
                      .map((w) => w[0])
                      .join('')
                      .replace(/[^\p{L}]/gu, '')}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold leading-tight">{tl(p.name)}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-soft">
                      <LevelChip level={p.level}>{t('passport.level', { level: p.level })}</LevelChip>
                      <span>{p.k3 ? t('help.k3Yes') : t('help.k3No')}</span>
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            <a className="btn w-full" href={`https://wa.me/${partner.whatsapp}`} target="_blank" rel="noopener noreferrer" title={formatPhoneId(partner.whatsapp)}>
              <Icon name="whatsapp" size={22} />
              {t('help.whatsapp')}
            </a>
          </div>
        </Section>
      )}

      <Disclosure icon="info" summary={t('glossary.title')}>
        <Glossary />
      </Disclosure>

      <Disclosure icon="pin" summary={t('map.title')}>
        <PartnerMap highlight={partner?.id} />
      </Disclosure>
    </div>
  );
}
