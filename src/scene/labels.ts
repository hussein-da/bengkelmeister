import { CanvasTexture, SRGBColorSpace } from 'three';
import { FONT } from '../lib/palette';

export interface LabelStyle {
  width: number;
  height: number;
  fg: string;
  bg: string;
  size: number;
  align?: CanvasTextAlign;
  bold?: boolean;
  radius?: number;
  maxRows?: number;
}

export const LABEL_STYLE: LabelStyle = { width: 512, height: 128, fg: '#101820', bg: '#ffffff', size: 56, align: 'center', bold: true, radius: 24 };

// zeichnet text in eine canvas-fläche, bricht lange zeilen um
export function drawLabel(canvas: HTMLCanvasElement, text: string, style: LabelStyle): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width, height, fg, bg, size, align = 'center', bold = true, radius = 0, maxRows = 3 } = style;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(0, 0, width, height, radius);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;
  let fontSize = size;
  const pad = 24;
  const font = () => `${bold ? '700' : '400'} ${fontSize}px ${FONT}`;
  ctx.font = font();
  // schrift verkleinern, bis zwei zeilen passen
  const lines = (): string[] => {
    const words = text.split(/\s+/);
    const out: string[] = [];
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > width - pad * 2 && line) {
        out.push(line);
        line = w;
      } else line = test;
    }
    out.push(line);
    return out;
  };
  let rows = lines();
  while ((rows.length * fontSize * 1.15 > height - pad || rows.length > maxRows) && fontSize > 14) {
    fontSize -= 2;
    ctx.font = font();
    rows = lines();
  }
  const x = align === 'center' ? width / 2 : align === 'left' ? pad : width - pad;
  const total = rows.length * fontSize * 1.15;
  rows.forEach((row, i) => ctx.fillText(row, x, (height - total) / 2 + fontSize * 0.575 + i * fontSize * 1.15));
}

export function labelTexture(text: string, style: Partial<LabelStyle> = {}): CanvasTexture {
  const full = { ...LABEL_STYLE, ...style };
  const canvas = document.createElement('canvas');
  canvas.width = full.width;
  canvas.height = full.height;
  drawLabel(canvas, text, full);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

export function updateLabel(tex: CanvasTexture, text: string, style: Partial<LabelStyle> = {}): void {
  drawLabel(tex.image as HTMLCanvasElement, text, { ...LABEL_STYLE, ...style });
  tex.needsUpdate = true;
}
