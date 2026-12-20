import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { AppGlyph, AppMark, CertStamp, Signature } from './AppLogo';
import { CertId } from './CertId';
import { Icon } from './Icon';
import { CheckQr, StatusBadge, useDay } from './Seal';
import { Chip, LevelChip } from './ui';
import { LevelMedal } from './LevelMedal';
import type { MachineModel } from '../lib/machines';
import { EXPERTS } from '../data/mock';
import { MODULES, certificateModel } from '../data/modules';
import { plantById } from '../data/plants';
import { listCompletions } from '../db/store';
import { i18n, storedGet } from '../i18n';
import { certNumber } from '../lib/certnumber';
import { DEMO_PLANT_ID } from '../lib/plant';
import { isInServiceLog } from '../lib/proof';
import { ownRepairs } from '../lib/overview';
import { certCheckId, checkUrl, sealState } from '../lib/seal';
import type { SealStatus } from '../lib/seal';
import type { Level } from '../lib/types';
import { pageOrigin } from '../router';
import { demoCertificate, levelIssuedAt } from '../state/certificate';
import { useLearning } from '../state/learning';
import { publishCertificate } from '../state/certRegistry';
import { useT } from '../state/settings';

// alle angaben eines personenzertifikats (iso/iec 17024, eu-standardelemente für micro-credentials)
export interface CertificateFacts {
  level: Level;
  holder: string;
  company: string;
  number: string;
  checkId: string;
  issuedAt: string;
  validUntil: string;
  status: SealStatus;
  modules: string[];
  quizAt?: string;
  examAt?: string;
  // maschinengruppe: bei stufe 3 die maschine der praxisprüfung, sonst die des lernpfads
  model: Pick<MachineModel, 'name' | 'manufacturer'>;
  repairs: { count: number; last?: string };
}

// zertifikat der gewählten stufe für die person auf diesem gerät
export function useCertificate(level: Level, name: string): CertificateFacts {
  const { tl } = useT();
  const { learning } = useLearning();
  const [cert] = useState(demoCertificate);
  const [repairs, setRepairs] = useState<{ count: number; last?: string }>({ count: 0 });
  useEffect(() => {
    void listCompletions().then((c) => {
      const done = ownRepairs(c).filter((x) => isInServiceLog(x.status ?? 'done')).map((x) => x.createdAt).sort();
      setRepairs({ count: done.length, last: done.at(-1) });
    }, () => undefined);
  }, []);
  const issuedAt = levelIssuedAt(cert, level);
  const state = sealState({ issuedAt }, new Date());
  const model = certificateModel(level, learning.examGuideId);
  // die prüfseite soll auch auf dem handy der jury antworten: angaben des zertifikats an den server
  useEffect(() => {
    // der gespeicherte name, nicht die anzeige mit ersatznamen: der ersatz hängt von der sprache ab
    publishCertificate({ checkId: certCheckId(cert.id, level), number: certNumber(cert.id, level, issuedAt), level, name: (storedGet('bm.name') ?? '').trim(), issuedAt, modelId: model.id });
  }, [cert.id, level, issuedAt, name, model.id]);
  const mods = MODULES.filter((m) => m.level === level);
  const passed = mods.map((m) => learning.modules[m.id]?.passedAt).filter((d): d is string => Boolean(d)).sort();
  const plant = plantById(DEMO_PLANT_ID);
  return {
    level,
    holder: name,
    company: plant ? `${tl(plant.name)}, ${plant.region}` : '',
    number: certNumber(cert.id, level, issuedAt),
    checkId: certCheckId(cert.id, level),
    issuedAt,
    validUntil: state.validUntil,
    status: state.status,
    modules: mods.map((m) => tl(m.title)),
    quizAt: passed.at(-1),
    examAt: level === 3 ? learning.examPassedAt : undefined,
    model,
    repairs,
  };
}

// feldbezeichnung zweisprachig: app-sprache und englisch
function useBilingual() {
  const { t, lang } = useT();
  const en = i18n.getFixedT('en');
  return (key: string) => {
    const own = t(key);
    const english = en(key);
    return lang === 'en' || own === english ? own : `${own} / ${english}`;
  };
}

const LEVEL_CATS: Record<Level, string> = { 1: 'A', 2: 'A, B', 3: 'A, B, C' };

// kompakte karte im pass: titel, stufe, modell, status, gültig bis
export function CertificateCard({ facts, onOpen }: { facts: CertificateFacts; onOpen: () => void }) {
  const { t, tl } = useT();
  const day = useDay();
  return (
    <section className="cert-card space-y-3" aria-labelledby="cert-card-h">
      <div className="flex items-start gap-3">
        <AppMark size={40} />
        <div className="min-w-0 flex-1">
          <p className="eyebrow">BengkelMeister</p>
          <h2 id="cert-card-h" className="font-bold leading-tight">
            {t('cert.title', { level: facts.level, name: t(`cert.levelTitles.${facts.level}`) })}
          </h2>
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        <LevelChip level={facts.level}>{t('passport.level', { level: facts.level })}</LevelChip>
        <Chip icon="cube">{tl(facts.model.name)}</Chip>
        <StatusBadge status={facts.status} compact />
      </div>
      <p className="text-sm">
        {t('passport.validUntil', { date: day(facts.validUntil) })} · <span className="font-mono">{facts.number}</span>
      </p>
      <button type="button" className="btn btn-primary w-full" onClick={onOpen}>
        <Icon name="badge" />
        {t('cert.showDocument')}
      </button>
    </section>
  );
}

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'cert-field cert-wide' : 'cert-field'}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

// vollansicht des zertifikats, a4 quer, über druck-css druckbar und als pdf speicherbar
export function CertificateDocument({ facts }: { facts: CertificateFacts }) {
  const { t, tl } = useT();
  const day = useDay();
  const bi = useBilingual();
  const master = EXPERTS[0];
  const outcomes = [1, 2, 3].map((n) => t(`cert.outcomes.${facts.level}.${n}`));
  const link = checkUrl(pageOrigin(), facts.checkId);
  return (
    <article className="cert-doc" aria-labelledby="cert-doc-h">
      <header className="cert-head">
        <CertId id={facts.number} label={t('cert.idLabel')} mark={<AppGlyph />} markLabel="BengkelMeister" className="cert-id-plate" />
        <p className="basis-full text-sm text-ink-soft">
          {bi('cert.f.country')}: {t('cert.countryValue')}
        </p>
      </header>

      <div className="cert-title">
        <p className="cert-kicker">{bi('cert.kicker')}</p>
        <h2 id="cert-doc-h">{t('cert.title', { level: facts.level, name: t(`cert.levelTitles.${facts.level}`) })}</h2>
        <p className="cert-holder">{facts.holder}</p>
        <p className="text-ink-soft">{facts.company}</p>
      </div>
      <LevelMedal level={facts.level} label={t('passport.level', { level: facts.level })} muted={facts.status !== 'valid'} size={120} className="cert-medal" />

      <dl className="cert-grid">
        <Field label={bi('cert.f.scope')} wide>
          {t('cert.scopeValue', { model: tl(facts.model.name), manufacturer: tl(facts.model.manufacturer), cats: LEVEL_CATS[facts.level], level: facts.level })}
          <span className="block text-sm text-ink-soft">
            {bi('cert.f.restrictions')}: {t(`cert.restrictions.${facts.level}`)}
          </span>
        </Field>
        <Field label={bi('cert.f.outcomes')} wide>
          <ul className="list-disc pl-5">
            {outcomes.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </Field>
        <Field label={bi('cert.f.basis')} wide>
          <ul className="list-disc pl-5">
            <li>{t('cert.basisPath', { level: facts.level, modules: facts.modules.join(', ') })}</li>
            {facts.quizAt && <li>{t('cert.basisQuiz', { date: day(facts.quizAt) })}</li>}
            {facts.examAt && <li>{t('cert.basisExam', { date: day(facts.examAt) })}</li>}
            <li>
              {facts.repairs.count > 0 && facts.repairs.last
                ? t('cert.basisRepairs', { count: facts.repairs.count, date: day(facts.repairs.last) })
                : t('cert.basisRepairsNone')}
            </li>
          </ul>
        </Field>
        <Field label={bi('cert.f.issued')}>{day(facts.issuedAt)}</Field>
        <Field label={bi('cert.f.valid')}>{day(facts.validUntil)}</Field>
        <Field label={bi('cert.f.status')}>
          <StatusBadge status={facts.status} compact />
        </Field>
      </dl>

      <footer className="cert-foot">
        {/* unterschrift des meisters auf einer feinen linie, der stempel überlappt sie ein wenig */}
        <div className="cert-confirm">
          <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">{bi('cert.f.confirmed')}</p>
          <div className="cert-sign">
            <Signature label={t('cert.signatureOf', { name: master.name })} />
            <CertStamp year={facts.issuedAt.slice(0, 4)} size={112} />
          </div>
          <div className="cert-sign-line">
            <p className="font-bold">{master.name}</p>
            <p className="text-sm">{t('cert.masterRole')}</p>
            <p className="mt-1 flex items-center gap-1 text-sm">
              <Icon name="check" size={16} />
              {t('cert.digitallyConfirmed', { date: day(facts.issuedAt) })}
            </p>
          </div>
        </div>
        <div className="cert-verify">
          <CheckQr id={facts.checkId} alt={t('passport.qrCaption')} size={104} />
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">{bi('cert.f.verify')}</p>
            <p className="text-sm">{t('cert.verifyHint')}</p>
            <p className="break-all font-mono text-xs">{link}</p>
          </div>
        </div>
      </footer>
    </article>
  );
}
