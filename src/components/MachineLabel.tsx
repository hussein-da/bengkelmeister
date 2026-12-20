import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { machineLink } from '../lib/machines';
import type { LinkOptions, MachineModel } from '../lib/machines';
import { buildYear } from '../lib/scan';
import { pageOrigin } from '../router';
import { useT } from '../state/settings';

// echter, scanbarer qr-code mit dem link auf die maschinenseite
export function MachineQr({ serial, link, size = 120 }: { serial: string; link?: LinkOptions; size?: number }) {
  const { t } = useT();
  const [src, setSrc] = useState('');
  const url = machineLink(pageOrigin(), serial, link);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(url, { margin: 1, width: size * 2, errorCorrectionLevel: 'M' }).then(
      (s) => alive && setSrc(s),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [url, size]);
  return src ? <img src={src} alt={t('portal.qrAlt', { serial })} width={size} height={size} className="shrink-0" /> : <span style={{ width: size, height: size }} className="shrink-0" />;
}

// etikett wie ein typenschild: qr-code links, rechts hersteller, typ, masch.-nr. und baujahr
export function MachineLabel({ serial, model, link }: { serial: string; model: MachineModel; link?: LinkOptions }) {
  const { t, tl } = useT();
  const year = buildYear(serial);
  return (
    <figure className="machine-label">
      <div className="flex items-start gap-3">
        <MachineQr serial={serial} link={link} />
        <dl className="min-w-0 flex-1 text-sm">
          <dt>{t('label.manufacturer')}</dt>
          <dd>{tl(model.manufacturer)}</dd>
          <dt>{t('label.type')}</dt>
          <dd>{tl(model.name)}</dd>
          <dt>{t('label.serial')}</dt>
          <dd className="font-mono">{serial}</dd>
          {year && (
            <>
              <dt>{t('label.year')}</dt>
              <dd>{year}</dd>
            </>
          )}
        </dl>
      </div>
      <figcaption className="mt-2 border-t border-line-strong pt-1 text-center text-sm font-bold">{t('label.cta')}</figcaption>
    </figure>
  );
}
