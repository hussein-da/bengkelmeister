import { useEffect, useState } from 'react';
import { Chip } from './ui';
import { LevelMedal } from './LevelMedal';
import QRCode from 'qrcode';
import { modelOfBrand } from '../data/machines';
import { EXPERTS } from '../data/mock';
import type { Partner } from '../data/partners';
import { formatDate } from '../lib/format';
import { checkUrl, sealCheckId } from '../lib/seal';
import type { SealState, SealStatus } from '../lib/seal';
import { pageOrigin } from '../router';
import { useSettings, useT } from '../state/settings';
import { AppGlyph, CertStamp, Signature } from './AppLogo';
import { CertId } from './CertId';
import { sealNumber } from '../lib/certnumber';

export function useDay() {
  const { lang } = useT();
  return (iso: string) => formatDate(new Date(`${iso.slice(0, 10)}T12:00:00Z`), lang, 'UTC');
}

// gültig, abgelaufen und entzogen im selben getönten stil mit symbol (häkchen, x, verbotszeichen).
// entzogen nennt das datum, wenn es bekannt ist
export function StatusBadge({ status, withdrawnAt, compact = false }: { status: SealStatus; withdrawnAt?: string | null; compact?: boolean }) {
  const { t } = useT();
  const day = useDay();
  return (
    <Chip kind={status} className={compact ? '' : '!px-4 !py-1 !text-base'}>
      {status === 'withdrawn' && withdrawnAt ? t('seal.status.withdrawnAt', { date: day(withdrawnAt) }) : t(`seal.status.${status}`)}
    </Chip>
  );
}

// qr-code auf die öffentliche prüfseite
export function CheckQr({ id, alt, size = 220 }: { id: string; alt: string; size?: number }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(checkUrl(pageOrigin(), id), { margin: 2, width: Math.max(220, size * 2) }).then(
      (s) => alive && setSrc(s),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [id, size]);
  return src ? <img src={src} alt={alt} width={size} height={size} className={size >= 200 ? 'mx-auto' : 'shrink-0'} /> : null;
}

// gemeinsames siegel, neutral gestaltet: es verspricht qualität, keine herkunft
export function Seal({ partner, state }: { partner: Partner; state: SealState }) {
  const { t, tl } = useT();
  const day = useDay();
  const id = sealCheckId(partner.id);
  const model = modelOfBrand(useSettings().brand);
  return (
    <section className="seal" aria-label={t('seal.title')}>
      {/* zeichen von bengkelmeister als plakette auf dem schild, wie auf dem zertifikat. der hersteller steht darunter im text */}
      <CertId id={sealNumber(partner.id, partner.seal.issuedAt)} label={t('seal.idLabel')} mark={<AppGlyph />} markLabel="BengkelMeister" className="cert-id-plate" />
      <p className="text-xl font-bold">{t('seal.line1')}</p>
      <p className="text-lg font-bold">{tl(model.manufacturer)}</p>
      <p className="font-semibold">{t('seal.line3')}</p>
      <p className="mt-2 text-lg font-bold">{tl(partner.name)}</p>
      <StatusBadge status={state.status} withdrawnAt={state.withdrawnAt} />
      <LevelMedal level={partner.level} muted={state.status !== 'valid'} label={t('passport.level', { level: partner.level })} />
      <p className="text-lg font-bold">{t('passport.level', { level: partner.level })}</p>
      <dl className="seal-facts">
        <dt>{t('seal.group')}</dt>
        <dd>{tl(model.type)}</dd>
        <dt>{t('seal.until')}</dt>
        <dd>{day(state.validUntil)}</dd>
      </dl>
      <CheckQr id={id} alt={t('seal.qrAlt')} />
      <p className="text-sm">{t('seal.qrHint')}</p>
      {/* unterschrift und stempel wie auf dem zertifikat, nur bei gültigem siegel, sonst sieht ein abgelaufenes oder entzogenes bestätigt aus */}
      {state.status === 'valid' && (
        <div className="mx-auto mt-2 w-full max-w-[20rem] text-left">
          <div className="cert-sign">
            <Signature label={t('cert.signatureOf', { name: EXPERTS[0].name })} />
            <CertStamp year={partner.seal.issuedAt.slice(0, 4)} size={112} />
          </div>
          <div className="cert-sign-line">
            <p className="font-bold">{EXPERTS[0].name}</p>
            <p className="text-sm">{t('cert.masterRole')}</p>
          </div>
        </div>
      )}
    </section>
  );
}
