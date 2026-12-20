import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { CertificateCard, useCertificate } from '../components/Certificate';
import { Chip, Disclosure, PageTitle, Section, levelClass } from '../components/ui';
import { listCompletions, listFeedback } from '../db/store';
import { storedGet, storedSet } from '../i18n';
import { isInServiceLog } from '../lib/proof';
import { ownRepairs } from '../lib/overview';
import { LEVELS } from '../lib/types';
import { navigate } from '../router';
import { useCertifiedLevel } from '../state/learning';
import { useSettings, useT } from '../state/settings';

// pass: das zertifikat zuerst (vorzeigen in zwei tipps), darunter stufen und lernpfad
export function PassportScreen() {
  const { t } = useT();
  const [count, setCount] = useState(0);
  const [solutions, setSolutions] = useState(0);
  const [name, setName] = useState(() => storedGet('bm.name') ?? '');
  const { profile, setProfile } = useSettings();
  // die sperre einer kategorie-c-aufgabe führt mit ?k3 hierher, dann steht das feld offen
  const [k3Asked] = useState(() => new URLSearchParams(location.search).has('k3'));
  const k3 = profile.k3LicenceNumber?.trim();

  useEffect(() => {
    void listCompletions().then((c) => setCount(ownRepairs(c).filter((x) => isInServiceLog(x.status ?? 'done')).length), () => undefined);
    void listFeedback().then((f) => setSolutions(f.filter((x) => x.solution && !x.seeded).length), () => undefined);
  }, []);

  // zertifikat nur für bestandene stufen, eine von hand gesetzte stufe ist nur zum testen
  const { level: setLevel, certified: level } = useCertifiedLevel();
  const shownName = name.trim() || t('passport.defaultName');
  const facts = useCertificate(level, shownName);

  return (
    <div className="space-y-6">
      <PageTitle>{t('passport.title')}</PageTitle>

      <div className="space-y-2">
        <CertificateCard facts={facts} onOpen={() => navigate('/passport/certificate')} />
        <Disclosure plain icon="user" summary={`${t('passport.nameLabel')}: ${shownName}`}>
          <label htmlFor="cert-name" className="sr-only">
            {t('passport.nameLabel')}
          </label>
          <input
            id="cert-name"
            className="field"
            value={name}
            autoComplete="name"
            placeholder={t('passport.namePlaceholder')}
            onChange={(e) => {
              setName(e.target.value);
              storedSet('bm.name', e.target.value);
            }}
          />
        </Disclosure>
        <Disclosure plain icon="badge" open={k3Asked || undefined} summary={`${t('passport.k3Label')}: ${k3 || t('passport.k3Missing')}`}>
          <label htmlFor="k3-number" className="sr-only">
            {t('passport.k3Label')}
          </label>
          <input
            id="k3-number"
            className="field"
            value={profile.k3LicenceNumber ?? ''}
            autoComplete="off"
            autoFocus={k3Asked}
            aria-describedby="k3-hint"
            placeholder="K3-2025-0412"
            onChange={(e) => setProfile({ ...profile, k3LicenceNumber: e.target.value })}
          />
          <p id="k3-hint" className="mt-2 text-sm text-ink-soft">
            {t('passport.k3Hint')}
          </p>
        </Disclosure>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="card stat">
          <span className="stat-label">{t('passport.statLevel')}</span>
          <span className="stat-value">{level}</span>
        </div>
        <div className="card stat">
          <span className="stat-label">{t('passport.statRepairs')}</span>
          <span className="stat-value">{count}</span>
        </div>
      </div>
      {setLevel > level && (
        <p>
          <Chip icon="settings" className="!whitespace-normal">
            {t('passport.testLevel', { level: setLevel })}
          </Chip>
        </p>
      )}

      <Section title={t('passport.levelsTitle')}>
        <ol className="list">
          {LEVELS.map((n) => {
            const earned = level >= n;
            return (
              <li key={n} className="row-link !cursor-default" aria-label={`${t('passport.level', { level: n })}: ${earned ? t('passport.earned') : t('passport.locked')}`}>
                {/* jede stufe in ihrer medaillenfarbe (bronze, silber, gold). ob erreicht oder gesperrt, sagt das badge rechts */}
                <span className={`icon-tile level-tile ${levelClass(n)}`}>
                  <Icon name="level" size={22} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold leading-tight">{t('passport.level', { level: n })}</span>
                  <span className="text-sm text-ink-soft">{t(`passport.levelNames.${n}`)}</span>
                </span>
                <Chip kind={earned ? 'checked' : 'blocked'} className="shrink-0">
                  {earned ? t('passport.earned') : t('passport.locked')}
                </Chip>
              </li>
            );
          })}
          <li>
            <button type="button" className="row-link" onClick={() => navigate('/learn')}>
              <span className="icon-tile !bg-learn-soft !text-learn">
                <Icon name="learn" size={22} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold leading-tight">{t('passport.toLearn')}</span>
                <span className="text-sm text-ink-soft">{t('passport.rule')}</span>
              </span>
              <Icon name="forward" size={20} />
            </button>
          </li>
        </ol>
      </Section>

      {/* ohne geteilte lösung bleibt der bereich ganz weg */}
      {solutions > 0 && (
        <section className="card flex items-center gap-3" aria-labelledby="team-h">
          <span className="icon-tile icon-tile-lg !bg-learn !text-learn-ink">
            <Icon name="users" size={28} />
          </span>
          <div>
            <h2 id="team-h" className="font-bold">
              {t('passport.teamBadge')}: {t('passport.teamName')}
            </h2>
            <p className="text-sm text-ink-soft">{t('passport.teamText', { count: solutions })}</p>
          </div>
        </section>
      )}
    </div>
  );
}
