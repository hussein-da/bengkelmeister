import type { L10n } from './types';

// warnstufen nach ansi z535 / iso 3864: gefahr (tod oder schwere verletzung), warnung (verletzung), hinweis (sachschaden)
export type SafetyLevel = 'danger' | 'warning' | 'notice';

// sicherheitstexte beginnen mit dem signalwort, zum beispiel „Danger:“ oder „Warnung:“. die stufe ist in allen sprachen gleich
const PREFIX: Record<SafetyLevel, RegExp> = {
  danger: /^(danger|gefahr|bahaya)\s*:\s*/i,
  warning: /^(warning|warnung|achtung|peringatan)\s*:\s*/i,
  notice: /^(notice|hinweis|perhatian)\s*:\s*/i,
};

// ohne signalwort (zum beispiel freier text aus der aufnahme) gilt warnung
export function safetyLevel(text: L10n): SafetyLevel {
  for (const level of ['danger', 'notice', 'warning'] as const) {
    if (PREFIX[level].test(text.en) || PREFIX[level].test(text.de)) return level;
  }
  return 'warning';
}

export const isDanger = (text: L10n): boolean => safetyLevel(text) === 'danger';

// das signalwort steht in der kopfzeile der box, nicht noch einmal im text. der rest beginnt groß („Peringatan: lengan …“ → „Lengan …“)
export const stripSignal = (text: string): string => {
  const rest = Object.values(PREFIX).reduce((out, re) => out.replace(re, ''), text.trim());
  return rest.charAt(0).toLocaleUpperCase() + rest.slice(1);
};
