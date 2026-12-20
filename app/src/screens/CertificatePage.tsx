import { CertificateDocument, useCertificate } from '../components/Certificate';
import { Icon } from '../components/Icon';
import { ShareWhatsApp } from '../components/ShareWhatsApp';
import { checkUrl } from '../lib/seal';
import { storedGet } from '../i18n';
import { navigate, pageOrigin } from '../router';
import { useCertifiedLevel } from '../state/learning';
import { useT } from '../state/settings';

// zertifikat in voller größe, druckbar (a4 quer) und als pdf speicherbar
export function CertificatePage() {
  const { t } = useT();
  const { certified } = useCertifiedLevel();
  const name = (storedGet('bm.name') ?? '').trim() || t('passport.defaultName');
  const facts = useCertificate(certified, name);
  return (
    <div className="space-y-4">
      <div className="no-print flex items-center gap-2">
        <button type="button" className="icon-btn -ml-3" aria-label={t('common.back')} onClick={() => navigate('/passport')}>
          <Icon name="back" />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-bold">{t('passport.certificate')}</h1>
        <button type="button" className="btn btn-primary shrink-0" title={t('cert.print')} onClick={() => window.print()}>
          <Icon name="printer" />
          {t('cert.printShort')}
        </button>
      </div>
      <CertificateDocument facts={facts} />
      <ShareWhatsApp text={t('share.certText', { level: facts.level })} url={checkUrl(pageOrigin(), facts.checkId)} />
      <p className="no-print text-sm text-ink-soft">{t('seal.noReplacement')}</p>
    </div>
  );
}
