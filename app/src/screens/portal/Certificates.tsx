import { Icon } from '../../components/Icon';
import { Chip, LevelChip, PageTitle } from '../../components/ui';
import { formatDate } from '../../lib/format';
import type { Level } from '../../lib/types';
import { Link } from '../../router';
import { certifiedPeople } from '../../state/certificate';
import { useCertifiedLevel } from '../../state/learning';
import { useT } from '../../state/settings';

// zertifizierte techniker: eine zeile je person, die ganze zeile öffnet die prüfseite. dieselbe liste zählt die kachel der übersicht
export function CertificatesPage() {
  const { t, tl, lang } = useT();
  const { certified: level } = useCertifiedLevel();
  const people = certifiedPeople(level, t('passport.defaultName'));
  const name = (n: (typeof people)[number]['name']) => (typeof n === 'string' ? n : tl(n));
  return (
    <div className="space-y-6">
      <PageTitle hint={t('certs.intro')}>{`${t('nav.certificates')} · ${people.length}`}</PageTitle>
      <ul className="list">
        {people.map((p) => (
          <li key={p.key}>
            <Link to={`/check/${p.checkId}`} className="row-link">
              <span className="icon-tile !bg-ok-soft !text-ok-strong">
                <Icon name="badge" size={22} />
              </span>
              <span className="grid min-w-0 flex-1 gap-1 lg:grid-cols-[1fr_1fr_1fr] lg:items-center lg:gap-4">
                <span className="min-w-0">
                  <span className="block font-semibold">{name(p.name)}</span>
                  <span className="block text-sm text-ink-soft">{tl(p.where)}</span>
                </span>
                <span className="flex flex-wrap items-center gap-1">
                  <LevelChip level={p.level as Level}>{t('passport.level', { level: p.level })}</LevelChip>
                  {p.k3 && <Chip>{t('help.k3Yes')}</Chip>}
                </span>
                <span className="text-sm text-ink-soft">
                  {p.number ? (
                    <>
                      <span className="block">{p.issuedAt && formatDate(new Date(p.issuedAt), lang)}</span>
                      <span className="tabular block">{t('certs.number', { id: p.number })}</span>
                    </>
                  ) : (
                    t('certs.viaSeal')
                  )}
                </span>
              </span>
              <Icon name="forward" size={20} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
