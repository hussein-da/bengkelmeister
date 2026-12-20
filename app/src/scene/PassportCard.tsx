import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CanvasTexture, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';
import QRCode from 'qrcode';

export interface PassportTexts {
  title: string;
  level: string;
  name: string;
  simulated: string;
  machine: string;
}

const W = 1024;
const H = 640;

// zeichnet die vorderseite der karte: titel, stufe, name und einen qr-code, nur zur demo
async function draw(canvas: HTMLCanvasElement, texts: PassportTexts, payload: string): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#0f2b46');
  grad.addColorStop(1, '#1f5f99');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(0, 0, W, H, 48);
  ctx.fill();
  ctx.fillStyle = '#ffd24d';
  ctx.fillRect(0, 0, W, 28);
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'top';
  ctx.font = '700 64px system-ui, sans-serif';
  ctx.fillText(texts.title, 56, 70, 560);
  ctx.font = '700 120px system-ui, sans-serif';
  ctx.fillText(texts.level, 56, 170, 560);
  ctx.font = '500 52px system-ui, sans-serif';
  ctx.fillText(texts.name, 56, 330, 560);
  ctx.font = '500 38px system-ui, sans-serif';
  ctx.fillText(texts.machine, 56, 410, 560);
  ctx.fillStyle = '#ffd24d';
  ctx.font = '700 40px system-ui, sans-serif';
  ctx.fillText(texts.simulated, 56, 520, 560);
  const qr = document.createElement('canvas');
  await QRCode.toCanvas(qr, payload, { width: 340, margin: 1 });
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(630, 120, 340, 340, 16);
  ctx.fill();
  ctx.drawImage(qr, 630, 120, 340, 340);
}

// drehende kompetenzkarte mit qr-code als 3d-objekt
export function PassportCard({ texts, payload, position, scale = 1 }: { texts: PassportTexts; payload: string; position: [number, number, number]; scale?: number }) {
  const mesh = useRef<Mesh>(null);
  const canvas = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    return c;
  }, []);
  const tex = useMemo(() => {
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    return t;
  }, [canvas]);
  const materials = useMemo(() => {
    const side = new MeshStandardMaterial({ color: '#0f2b46', roughness: 0.5 });
    const face = new MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.1 });
    return [side, side, side, side, face, face];
  }, [tex]);

  useEffect(() => {
    let alive = true;
    void draw(canvas, texts, payload).then(() => {
      if (alive) tex.needsUpdate = true;
    });
    return () => {
      alive = false;
    };
  }, [canvas, tex, texts, payload]);
  useEffect(() => () => tex.dispose(), [tex]);

  useFrame((_, delta) => {
    if (mesh.current) mesh.current.rotation.y += Math.min(delta, 0.05) * 0.9;
  });

  return (
    <mesh ref={mesh} position={position} scale={scale} material={materials}>
      <boxGeometry args={[0.9, 0.5625, 0.02]} />
    </mesh>
  );
}
