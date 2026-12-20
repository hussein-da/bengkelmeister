import { useEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { XRLayer } from '@react-three/xr';
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, OrthographicCamera, PlaneGeometry, SRGBColorSpace, Scene, Vector2 } from 'three';
import { FONT, PALETTE } from '../lib/palette';

// tafel im headset: text und knöpfe auf einer leinwand, so braucht sie keine schrift aus dem netz.
// im headset als quad-ebene des compositors (WebXR layers, wie die menüs der quest): der text wird nicht noch einmal
// durch die linsenverzerrung umgerechnet und bleibt scharf. ohne layers (oder mit ?layer=0) als normale fläche

function wrapLines(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

// schräger, blasser schriftzug in zwei zeilen
function drawMark(ctx: CanvasRenderingContext2D, text: string, width: number, height: number, size: number, alpha = 0.16) {
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-0.3);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = PALETTE.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${size}px ${FONT}`;
  for (const y of [-height * 0.22, height * 0.22]) ctx.fillText(text, 0, y);
  ctx.restore();
}

export interface PanelContent {
  progress: string;
  // anteil von 0 bis 1
  share: number;
  title: string;
  text: string;
  hint: string;
  tone: 'info' | 'ok' | 'again' | 'danger';
  // know-how-schutz, auch auf bildschirmfotos aus dem headset
  watermark: string;
  // klein oben rechts, zum beispiel die version der app
  corner?: string;
  // größere schrift für wenig text, zum beispiel begrüßung und ergebnis (jury-modus /uji)
  large?: boolean;
}

export interface PanelButtonSpec {
  label: string;
  onPress: () => void;
  primary?: boolean;
  // eigene reihe über die ganze breite, höher und mit größerer schrift
  wide?: boolean;
}

const TONE = { info: PALETTE.learn, ok: PALETTE.ok, again: PALETTE.safety, danger: PALETTE.danger };
const W = 1024;
const H = 768;
const PAD = 48;
const COLS = 3;
const BTN_H = 92;
const WIDE_H = 132;
const GAP = 16;
// pixel je einheit der leinwand: die ebene wird vom compositor noch einmal fein abgetastet
const SCALE = 1.5;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

// knöpfe in reihen zu drei unter dem text, breite knöpfe in einer eigenen reihe
export function buttonRects(buttons: Pick<PanelButtonSpec, 'wide'>[]): { rects: Rect[]; height: number } {
  const w = (W - PAD - (COLS - 1) * GAP) / COLS;
  const rects: Rect[] = [];
  let y = H + GAP;
  let col = 0;
  for (const b of buttons) {
    if (b.wide) {
      if (col) y += BTN_H + GAP;
      rects.push({ x: PAD / 2, y, w: W - PAD, h: WIDE_H });
      y += WIDE_H + GAP;
      col = 0;
      continue;
    }
    rects.push({ x: PAD / 2 + col * (w + GAP), y, w, h: BTN_H });
    col++;
    if (col === COLS) {
      y += BTN_H + GAP;
      col = 0;
    }
  }
  if (col) y += BTN_H + GAP;
  return { rects, height: buttons.length ? y : H };
}

const panelLabelColor = (tone: PanelContent['tone']) => (tone === 'again' ? PALETTE['safety-ink'] : tone === 'danger' ? PALETTE['danger-ink'] : PALETTE.surface);

function drawPanel(ctx: CanvasRenderingContext2D, content: PanelContent, buttons: PanelButtonSpec[], rects: Rect[], height: number, hover: number) {
  const { progress, share, title, text, hint, tone, watermark, corner, large } = content;
  const titleSize = large ? 54 : 46;
  const textSize = large ? 42 : 36;
  // ganze leinwand füllen: leere stellen wären in der ebene schwarz
  ctx.fillStyle = PALETTE.canvas;
  ctx.fillRect(0, 0, W, height);
  ctx.fillStyle = PALETTE.surface;
  ctx.fillRect(0, 0, W, H);
  ctx.lineWidth = 16;
  ctx.strokeStyle = TONE[tone];
  ctx.strokeRect(8, 8, W - 16, H - 16);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  let y = PAD;
  ctx.fillStyle = PALETTE['ink-soft'];
  ctx.font = `32px ${FONT}`;
  ctx.fillText(progress, PAD, y);
  if (corner) {
    ctx.font = `24px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(corner, W - PAD, y + 4);
    ctx.textAlign = 'left';
  }
  y += 48;
  ctx.fillStyle = PALETTE.line;
  ctx.fillRect(PAD, y, W - 2 * PAD, 14);
  ctx.fillStyle = PALETTE.learn;
  ctx.fillRect(PAD, y, (W - 2 * PAD) * share, 14);
  y += 36;
  ctx.fillStyle = PALETTE.ink;
  ctx.font = `bold ${titleSize}px ${FONT}`;
  for (const line of wrapLines(ctx, title, W - 2 * PAD)) {
    ctx.fillText(line, PAD, y);
    y += titleSize + 10;
  }
  y += 8;
  ctx.font = `${textSize}px ${FONT}`;
  for (const line of wrapLines(ctx, text, W - 2 * PAD)) {
    ctx.fillText(line, PAD, y);
    y += textSize + 10;
  }
  if (hint) {
    ctx.font = `bold ${textSize}px ${FONT}`;
    const lines = wrapLines(ctx, hint, W - 2 * PAD - 40);
    const boxH = lines.length * (textSize + 10) + 40;
    const top = H - PAD / 2 - boxH;
    ctx.fillStyle = TONE[tone];
    ctx.fillRect(PAD / 2, top, W - PAD, boxH);
    ctx.fillStyle = panelLabelColor(tone);
    lines.forEach((line, i) => ctx.fillText(line, PAD + 12, top + 22 + i * (textSize + 10)));
  }
  // blass, damit es den text nicht überdeckt
  drawMark(ctx, watermark, W, H, 34, 0.07);
  // knöpfe: der knopf unter dem strahl ist dunkler hinterlegt
  buttons.forEach((b, i) => {
    const r = rects[i];
    const on = i === hover;
    ctx.fillStyle = b.primary ? (on ? PALETTE.ink : PALETTE.learn) : on ? PALETTE['learn-soft'] : PALETTE.surface;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.lineWidth = on ? 10 : 6;
    ctx.strokeStyle = on ? PALETTE.ink : PALETTE.learn;
    ctx.strokeRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
    ctx.fillStyle = b.primary ? PALETTE.surface : PALETTE.learn;
    if (on && !b.primary) ctx.fillStyle = PALETTE.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // lange beschriftungen werden kleiner gesetzt
    let size = b.wide ? 48 : 34;
    do ctx.font = `bold ${size}px ${FONT}`;
    while (ctx.measureText(b.label).width > r.w - 28 && (size -= 2) > 18);
    ctx.fillText(b.label, r.x + r.w / 2, r.y + r.h / 2);
  });
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
}

// erst zeichnen, dann mit der geladenen schrift noch einmal
function useFontReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void Promise.all([document.fonts.load(`36px ${FONT}`), document.fonts.load(`bold 36px ${FONT}`)]).then(
      () => alive && setReady(true),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);
  return ready;
}

function makeTexture(width: number, height: number, maxAniso: number): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * SCALE);
  canvas.height = Math.round(height * SCALE);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = Math.min(8, maxAniso);
  return t;
}

// ?layer=0: tafel als normale fläche statt als quad-ebene, falls ein headset die ebene falsch zeigt
const layerAllowed = () => new URLSearchParams(location.search).get('layer') !== '0';

export interface PanelHandle {
  // strahl trifft die tafel an dieser stelle (uv), null: trifft nicht
  hover: (uv: Vector2 | null) => void;
  // abzug auf der tafel: wahr, wenn ein knopf getroffen wurde
  press: (uv: Vector2 | undefined) => boolean;
}

export function VrPanel({ content, buttons, width }: { content: PanelContent; buttons: PanelButtonSpec[]; width: number }) {
  const maxAniso = useThree((s) => s.gl.capabilities.getMaxAnisotropy());
  const fontReady = useFontReady();
  const { rects, height } = buttonRects(buttons);
  const texture = useMemo(() => makeTexture(W, height, maxAniso), [height, maxAniso]);
  useEffect(() => () => texture.dispose(), [texture]);
  const [hover, setHover] = useState(-1);
  const hoverRef = useRef(-1);
  const fns = useRef({ buttons, rects, height });
  fns.current = { buttons, rects, height };

  const labels = buttons.map((b) => `${b.label}${b.primary ? '*' : ''}${b.wide ? '+' : ''}`).join('|');
  useEffect(() => {
    const ctx = (texture.image as HTMLCanvasElement).getContext('2d');
    if (!ctx) return;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    drawPanel(ctx, content, buttons, rects, height, hover);
    texture.needsUpdate = true;
    // buttons ändern sich als neue objekte bei jedem rendern, die beschriftungen reichen als abhängigkeit
  }, [texture, fontReady, content.progress, content.share, content.title, content.text, content.hint, content.tone, content.watermark, content.corner, content.large, labels, hover, height]);

  const at = (uv: Vector2 | null | undefined): number => {
    if (!uv) return -1;
    const x = uv.x * W;
    const y = (1 - uv.y) * fns.current.height;
    return fns.current.rects.findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  };
  const handle: PanelHandle = {
    hover: (uv) => {
      const i = at(uv);
      if (i !== hoverRef.current) {
        hoverRef.current = i;
        setHover(i);
      }
    },
    press: (uv) => {
      const i = at(uv);
      if (i < 0) return false;
      fns.current.buttons[i]?.onPress();
      return true;
    },
  };

  // die quad-ebene bekommt die leinwand jedes bild als textur auf einer fläche vor einer orthografischen kamera
  const blit = useMemo(() => {
    const scene = new Scene();
    const quad = new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ map: texture, toneMapped: false }));
    scene.add(quad);
    return { scene, camera: new OrthographicCamera(-1, 1, 1, -1, 0, 1), quad };
  }, [texture]);
  useEffect(
    () => () => {
      blit.quad.geometry.dispose();
      (blit.quad.material as MeshBasicMaterial).dispose();
    },
    [blit],
  );

  const h = (width * height) / W;
  const props = { scale: [width, h, 1] as [number, number, number], userData: { panel: handle } };
  if (!layerAllowed())
    return (
      <mesh {...props} renderOrder={20}>
        <planeGeometry />
        <meshBasicMaterial map={texture} toneMapped={false} depthTest={false} depthWrite={false} transparent />
      </mesh>
    );
  return (
    <XRLayer
      key={`${texture.uuid}`}
      {...props}
      pixelWidth={(texture.image as HTMLCanvasElement).width}
      pixelHeight={(texture.image as HTMLCanvasElement).height}
      dpr={1}
      quality="text-optimized"
      customRender={(_target, state) => state.gl.render(blit.scene, blit.camera)}
    />
  );
}

// blasses wasserzeichen an der maschine (know-how-schutz, auch auf bildschirmfotos aus dem headset).
// steht direkt vor dem bauteil, nicht zwischen kopf und maschine: dort war es im sitzen ein unscharfer schleier vor den augen
export function SceneMark({ text, position, width = 1.2 }: { text: string; position: [number, number, number]; width?: number }) {
  const maxAniso = useThree((s) => s.gl.capabilities.getMaxAnisotropy());
  const texture = useMemo(() => makeTexture(W, H, maxAniso), [maxAniso]);
  useEffect(() => () => texture.dispose(), [texture]);
  const fontReady = useFontReady();
  useEffect(() => {
    const ctx = (texture.image as HTMLCanvasElement).getContext('2d');
    if (!ctx) return;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawMark(ctx, text, W, H, 38, 0.08);
    texture.needsUpdate = true;
  }, [texture, fontReady, text]);
  return (
    <mesh position={position} raycast={() => undefined} renderOrder={10}>
      <planeGeometry args={[width, (width * H) / W]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

// kurze beschriftung im raum (zum beispiel „greifen“ über dem bauteil), als sprite immer zum kopf gedreht
export function labelTexture(text: string, background: string, color: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const size = 64;
  ctx.font = `bold ${size}px ${FONT}`;
  const w = Math.ceil(ctx.measureText(text).width) + 64;
  canvas.width = w;
  canvas.height = 112;
  ctx.fillStyle = background;
  ctx.beginPath();
  ctx.roundRect(0, 0, w, 112, 28);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.font = `bold ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, 58);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  return t;
}
