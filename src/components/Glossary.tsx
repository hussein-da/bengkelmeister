import { useT } from '../state/settings';

// begriffe der app kurz erklärt, die schlüssel stehen in glossary.* der sprachdateien (siehe docs/glossar.md)
export const GLOSSARY_TERMS = ['meister', 'level', 'category', 'redline', 'k3', 'riksa', 'nib', 'sni', 'kemnaker', 'seal', 'lockout'] as const;

export function Glossary() {
  const { t } = useT();
  return (
    <dl className="space-y-3">
      {GLOSSARY_TERMS.map((k) => (
        <div key={k}>
          <dt className="font-semibold">{t(`glossary.${k}.name`)}</dt>
          <dd className="text-ink-soft">{t(`glossary.${k}.text`)}</dd>
        </div>
      ))}
    </dl>
  );
}
