// know-how-schutz (nfr12): wasserzeichen mit rolle, gerät und zeit, keine maße in anleitungen

export interface WatermarkFacts {
  role: string;
  device: string;
  date: string;
  time: string;
}

export const watermarkText = ({ role, device, date, time }: WatermarkFacts): string => `${role} · ${device} · ${date} ${time}`;

// kurze kennung dieses geräts, keine person
export const newDeviceId = (random: () => number = Math.random): string =>
  `BM-${Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(random() * 32)]).join('')}`;

export const isDeviceId = (v: string | null): v is string => v !== null && /^BM-[A-HJ-NP-Z2-9]{4}$/.test(v);

// ---- maße ----

const NUMBER = '\\d+(?:[.,]\\d+)?';
const PATTERNS = [
  // länge mit einheit, auch „5-mm“
  new RegExp(`${NUMBER}[\\s-]?(?:mm|cm|dm|µm|um|m|inch(?:es)?|inci|zoll)(?![\\p{L}\\d])`, 'giu'),
  // durchmesser und gewinde
  new RegExp(`[ø⌀]\\s?${NUMBER}`, 'giu'),
  /(?<![\p{L}\d-])M\d{1,2}(?![\p{L}\d-])/gu,
  // länge mal breite
  new RegExp(`(?<![\\p{L}\\d])${NUMBER}\\s?[x×]\\s?${NUMBER}`, 'giu'),
];

// nimmt maßangaben aus gesprochenem text heraus, der text selbst bleibt
export const withoutDimensions = (text: string): string => PATTERNS.reduce((s, p) => s.replace(p, '…'), text);

// alle maßangaben in einem text
export const dimensionsIn = (text: string): string[] => PATTERNS.flatMap((p) => text.match(p) ?? []);
