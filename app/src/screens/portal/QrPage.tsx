import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { MachineLabel } from '../../components/MachineLabel';
import { BackButton, Notice, PageTitle } from '../../components/ui';
import { BUILTIN_MACHINES } from '../../data/machines';
import { isPublicOrigin, machineLink } from '../../lib/machines';
import type { LinkOptions } from '../../lib/machines';
import { LANGS } from '../../lib/types';
import { navigate, pageOrigin } from '../../router';
import { useMachines } from '../../state/machines';
import { useT } from '../../state/settings';

// druckbare seite mit einem qr-code je seriennummer
// der schlüssel bleibt nur in diesem fenster, er wird nirgends gespeichert
function sessionKey(): string {
  try {
    return sessionStorage.getItem('bm.qrKey') ?? '';
  } catch {
    return '';
  }
}

export function QrPage({ id }: { id: string }) {
  const { t, tl } = useT();
  const [lang, setLang] = useState('id');
  const [tech, setTech] = useState(true);
  const [key, setKey] = useState(sessionKey);
  const link: LinkOptions = { lang: lang || undefined, role: tech ? 'technician' : undefined, key };
  const { model, machines, plantOf, loading } = useMachines();
  const m = model(id);
  if (!m) return loading ? <p>{t('common.loading')}</p> : <Notice tone="warn">{t('portal.unknownModel')}</Notice>;
  const own = machines.filter((x) => x.modelId === id);
  const origin = pageOrigin();
  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap gap-2">
        <BackButton onClick={() => navigate(`/portal/model/${id}`)} />
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>
          <Icon name="printer" />
          {t('portal.print')}
        </button>
      </div>
      <PageTitle hint={t('portal.qrHint')}>{t('portal.qrTitle', { name: tl(m.name) })}</PageTitle>
      <section className="no-print card space-y-3" aria-labelledby="qr-opt-h">
        <h2 id="qr-opt-h" className="font-bold">
          {t('qr.options')}
        </h2>
        <p>{t('qr.address', { origin })}</p>
        {!isPublicOrigin(origin) && <Notice tone="warn">{t('qr.notPublic')}</Notice>}
        {/* befund h2: selbst angelegte maschinen liegen nur in diesem gerät, der code wirkt anderswo nicht */}
        {own.some((x) => !BUILTIN_MACHINES.some((b) => b.serial === x.serial)) && <Notice tone="info">{t('qr.localOnly')}</Notice>}
        <label className="block">
          <span className="mb-1 block font-semibold">{t('qr.lang')}</span>
          <select className="field" value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="">{t('qr.langNone')}</option>
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {l.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-h-12 items-center gap-2">
          <input type="checkbox" className="size-5" checked={tech} onChange={(e) => setTech(e.target.checked)} />
          {t('qr.technician')}
        </label>
        <label className="block">
          <span className="mb-1 block font-semibold">{t('qr.key')}</span>
          <input
            className="field"
            type="password"
            autoComplete="off"
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              try {
                sessionStorage.setItem('bm.qrKey', e.target.value);
              } catch {
                // nur für dieses fenster
              }
            }}
          />
          <span className="mt-1 block text-sm text-ink-soft">{t('qr.keyHint')}</span>
        </label>
        <p className="break-all text-sm text-ink-soft">{machineLink(origin, own[0]?.serial ?? 'SERIAL', { ...link, key: key ? '…' : undefined })}</p>
      </section>
      <ul className="qr-sheet grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {own.map((x) => {
          const plant = plantOf(x.serial);
          return (
            <li key={x.serial} className="space-y-1">
              <MachineLabel serial={x.serial} model={m} link={link} />
              {plant && (
                <p className="text-center text-sm text-ink-soft">
                  {tl(plant.name)}, {plant.region}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
