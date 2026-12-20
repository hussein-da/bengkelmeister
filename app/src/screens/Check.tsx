import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { StatusBadge, useDay } from '../components/Seal';
import { LevelChip, Notice, PageTitle } from '../components/ui';
import { LevelMedal } from '../components/LevelMedal';
import { BUILTIN_MODEL, BUILTIN_MODELS, modelOfBrand } from '../data/machines';
import { EXPERTS } from '../data/mock';
import { certificateModel } from '../data/modules';
import type { MachineModel } from '../lib/machines';
import { partnerById } from '../data/partners';
import { certNumber, sealNumber } from '../lib/certnumber';
import { ROLE_NAV } from '../lib/nav';
import { parseCheckId, sealState } from '../lib/seal';
import type { SealStatus } from '../lib/seal';
import type { Level } from '../lib/types';
import { navigate } from '../router';
import { sealOf, useAcceptances } from '../state/acceptances';
import { existingCertificate, levelIssuedAt } from '../state/certificate';
import { fetchCertificate } from '../state/certRegistry';
import type { CertRecord } from '../lib/certRegistry';
import { currentLearning, useCertifiedLevel } from '../state/learning';
import { useSettings, useT } from '../state/settings';

interface Row {
  label: string;
  value: ReactNode;
}

function Result({ title, status, withdrawnAt, rows, children }: { title: string; status: SealStatus; withdrawnAt?: string | null; rows: Row[]; children?: ReactNode }) {
  const { t } = useT();
  return (
    <section className="card space-y-3" aria-label={t('check.result')}>
      <StatusBadge status={status} withdrawnAt={withdrawnAt} />
      <h2 className="text-xl font-bold">{title}</h2>
      <dl className="seal-facts">
        {rows.map((r) => (
          <div key={r.label} className="contents">
            <dt>{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
      {children}
    </section>
  );
}

// stufe auf der prüfseite: medaille mit der stufe als text darunter
function LevelFigure({ level, label, muted }: { level: number; label: string; muted: boolean }) {
  return (
    <span className="inline-flex flex-col items-center">
      <LevelMedal level={level} label={label} muted={muted} size={88} />
      <span aria-hidden="true">{label}</span>
    </span>
  );
}

// öffentliche prüfseite, ohne rolle erreichbar
export function CheckPage({ id }: { id: string }) {
  const { t, tl } = useT();
  const day = useDay();
  const { role, brand } = useSettings();
  const sealModel = modelOfBrand(brand);
  const { certified } = useCertifiedLevel();
  const acceptances = useAcceptances();
  const target = parseCheckId(id);
  // zertifikat dieses geräts? sonst fragt die seite den server (befund d2: handy der jury)
  const local = existingCertificate();
  const isLocal = target?.kind === 'cert' && local?.id === target.certId && target.level <= certified;
  const remote = useRemoteCert(target?.kind === 'cert' && !isLocal ? id : null);

  let content: ReactNode = <Notice tone="warn">{t('check.unknown')}</Notice>;
  if (acceptances === null) content = <p>{t('common.loading')}</p>;
  else if (target?.kind === 'seal') {
    const partner = partnerById(target.partnerId);
    if (partner) {
      const state = sealOf(partner, acceptances);
      content = (
        <Result
          title={tl(partner.name)}
          status={state.status}
          withdrawnAt={state.withdrawnAt}
          rows={[
            { label: t('seal.idLabel'), value: sealNumber(partner.id, partner.seal.issuedAt) },
            { label: t('check.issuer'), value: `${t('seal.line1')} · ${tl(sealModel.manufacturer)}` },
            { label: t('seal.group'), value: tl(sealModel.type) },
            { label: t('seal.level'), value: <LevelFigure level={partner.level} label={t('passport.level', { level: partner.level })} muted={state.status !== 'valid'} /> },
            { label: t('seal.until'), value: day(state.validUntil) },
          ]}
        >
          <h3 className="font-bold">{t('seal.technicians')}</h3>
          <ul className="space-y-2">
            {partner.technicians.map((x) => (
              <li key={x.id} className="flex items-center gap-3">
                {/* platzhalter statt foto */}
                <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
                  <Icon name="user" size={28} />
                </span>
                <span>
                  <span className="block font-semibold">{tl(x.name)}</span>
                  <LevelChip level={x.level}>{t('passport.level', { level: x.level })}</LevelChip>
                </span>
              </li>
            ))}
          </ul>
        </Result>
      );
    }
  } else if (target?.kind === 'cert') {
    // lokal: angaben dieses geräts. fremdes gerät: der eintrag, den die app beim zeigen des zertifikats gemeldet hat
    const scopeOf = (m: MachineModel) => `${tl(m.name)} (${tl(m.manufacturer)}) · ${tl(m.type)}`;
    const shown =
      isLocal && local
        ? { name: local.name, level: target.level as Level, issuedAt: levelIssuedAt(local, target.level as Level), model: certificateModel(target.level as Level, currentLearning().examGuideId) }
        : remote
          ? { name: remote.name, level: remote.level, issuedAt: remote.issuedAt, model: BUILTIN_MODELS.find((m) => m.id === remote.modelId) ?? BUILTIN_MODEL }
          : null;
    if (remote === undefined) content = <p>{t('common.loading')}</p>;
    else if (shown) {
      const { level } = shown;
      const state = sealState({ issuedAt: shown.issuedAt }, new Date());
      content = (
        <Result
          title={shown.name || t('passport.defaultName')}
          status={state.status}
          rows={[
            { label: t('cert.f.number'), value: isLocal && local ? certNumber(local.id, level, state.issuedAt) : (remote?.number ?? '') },
            { label: t('check.issuer'), value: `BengkelMeister · ${t('cert.countryValue')}` },
            { label: t('passport.certificate'), value: t('cert.title', { level, name: t(`cert.levelTitles.${level}`) }) },
            { label: t('seal.level'), value: <LevelFigure level={level} label={t('passport.level', { level })} muted={state.status !== 'valid'} /> },
            { label: t('cert.f.scope'), value: scopeOf(shown.model) },
            { label: t('check.issued'), value: day(state.issuedAt) },
            { label: t('seal.until'), value: day(state.validUntil) },
            { label: t('cert.f.confirmed'), value: `${EXPERTS[0].name}, ${t('cert.masterRole')}` },
          ]}
        />
      );
    }
  }

  return (
    <div className="space-y-4">
      <PageTitle hint={target === null ? t('check.number', { id }) : undefined}>{target?.kind === 'cert' ? t('check.certTitle') : t('check.title')}</PageTitle>
      {content}
      <p className="text-ink-soft">{t('seal.noReplacement')}</p>
      {role && (
        <button type="button" className="btn w-full" onClick={() => navigate(ROLE_NAV[role].home)}>
          <Icon name="home" />
          {t('check.toApp')}
        </button>
      )}
    </div>
  );
}

// undefined: lädt, null: nicht gefunden oder kein netz. ohne id (lokales zertifikat) sofort null
function useRemoteCert(checkId: string | null): CertRecord | null | undefined {
  const [found, setFound] = useState<{ id: string; cert: CertRecord | null } | null>(null);
  useEffect(() => {
    if (!checkId) return;
    let live = true;
    void fetchCertificate(checkId).then((cert) => live && setFound({ id: checkId, cert }));
    return () => {
      live = false;
    };
  }, [checkId]);
  if (!checkId) return null;
  return found?.id === checkId ? found.cert : undefined;
}
