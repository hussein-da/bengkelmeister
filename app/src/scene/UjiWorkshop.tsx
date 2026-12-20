import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CanvasTexture, Mesh, SRGBColorSpace } from 'three';
import { i18n } from '../i18n';
import { startAmbience, stopAmbience } from '../lib/sfx';
import { ROOM_R, mergeParts, workshopParts } from './workshopParts';

// mehr werkstatt für den jury-modus /uji, zusätzlich zur werkstatt des trainings (TrainingAids.Workshop):
// maschinen an den wänden, stützen, kranbahn, hängelampen, fensterband, rolltor, schilder auf indonesisch,
// dazu die hallengeräusche. alles steht an den wänden, nichts im laufweg oder vor der maschine.
// alle festen teile (workshopParts.ts) sind zu zwei meshes zusammengefasst (wenige zeichenaufrufe, ruhige bildrate gegen übelkeit)

// ---- schilder: text auf farbfläche, mit einfachem zeichen (iso 7010: grün rettung, blau gebot, gelb warnung, rot verbot) ----

type V3 = [number, number, number];

export type SignKind = 'safety' | 'ppe' | 'rotating' | 'smoking' | 'exit' | 'lockout' | 'banner';

const SIGN_STYLE: Record<SignKind, { bg: string; fg: string; icon?: 'arrow' | 'bang' | 'no' | 'ring' }> = {
  safety: { bg: '#15803d', fg: '#ffffff' },
  ppe: { bg: '#1d4ed8', fg: '#ffffff', icon: 'ring' },
  rotating: { bg: '#facc15', fg: '#111827', icon: 'bang' },
  smoking: { bg: '#ffffff', fg: '#b91c1c', icon: 'no' },
  exit: { bg: '#15803d', fg: '#ffffff', icon: 'arrow' },
  lockout: { bg: '#facc15', fg: '#111827' },
  banner: { bg: '#1f4fd1', fg: '#ffffff' },
};

function signTexture(kind: SignKind, text: string, aspect: number): CanvasTexture {
  const h = 160;
  const w = Math.round(h * aspect);
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  const s = SIGN_STYLE[kind];
  ctx.fillStyle = s.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = s.fg;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  let left = 30;
  if (s.icon) {
    const cx = 30 + h * 0.32;
    const cy = h / 2;
    const r = h * 0.3;
    ctx.lineWidth = 12;
    ctx.strokeStyle = s.icon === 'no' ? '#b91c1c' : s.fg;
    ctx.fillStyle = s.fg;
    if (s.icon === 'arrow') {
      ctx.beginPath();
      ctx.moveTo(cx - r, cy);
      ctx.lineTo(cx + r * 0.6, cy);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + r, cy);
      ctx.lineTo(cx + r * 0.2, cy - r * 0.6);
      ctx.lineTo(cx + r * 0.2, cy + r * 0.6);
      ctx.fill();
    } else if (s.icon === 'bang') {
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy + r * 0.8);
      ctx.lineTo(cx - r, cy + r * 0.8);
      ctx.closePath();
      ctx.stroke();
      ctx.font = `900 ${Math.round(r * 1.2)}px Inter, Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', cx, cy + r * 0.25);
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      if (s.icon === 'no') {
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.7, cy - r * 0.7);
        ctx.lineTo(cx + r * 0.7, cy + r * 0.7);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(cx, cy - r * 0.1, r * 0.5, Math.PI, 0);
        ctx.fill();
      }
    }
    left = cx + r + 24;
  }
  // text so groß wie möglich, in die restliche fläche
  ctx.fillStyle = s.fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const room = w - left - 30;
  let size = 76;
  do {
    ctx.font = `800 ${size}px Inter, Arial, sans-serif`;
    size -= 2;
  } while (ctx.measureText(text).width > room && size > 20);
  ctx.fillText(text, left + room / 2, h / 2 + 3);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

interface SignSpec {
  kind: SignKind;
  // breite in metern, das seitenverhältnis bestimmt die höhe
  width: number;
  aspect: number;
  pos: V3;
  rotY: number;
}

function signs(R = ROOM_R): SignSpec[] {
  return [
    { kind: 'banner', width: 3.6, aspect: 7, pos: [2, 3.0, -R + 0.05], rotY: 0 },
    { kind: 'safety', width: 2.2, aspect: 4.5, pos: [-2, 2.5, -R + 0.05], rotY: 0 },
    { kind: 'lockout', width: 1.1, aspect: 4.5, pos: [-2, 2.02, -R + 0.05], rotY: 0 },
    { kind: 'rotating', width: 1.8, aspect: 4.5, pos: [2.4, 2.25, -R + 0.05], rotY: 0 },
    { kind: 'ppe', width: 1.8, aspect: 4.5, pos: [R - 0.04, 2.2, 1.6], rotY: -Math.PI / 2 },
    { kind: 'smoking', width: 1.6, aspect: 4.5, pos: [-R + 0.04, 2.2, 1.6], rotY: Math.PI / 2 },
    // von innen gesehen ist rechts auf dem schild -x: der pfeil zeigt zum rolltor
    { kind: 'exit', width: 1.6, aspect: 4.5, pos: [4.95, 2.4, R - 0.05], rotY: Math.PI },
  ];
}

function Sign({ spec, text }: { spec: SignSpec; text: string }) {
  const texture = useMemo(() => signTexture(spec.kind, text, spec.aspect), [spec.kind, spec.aspect, text]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={spec.pos} rotation={[0, spec.rotY, 0]} raycast={() => undefined}>
      <planeGeometry args={[spec.width, spec.width / spec.aspect]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  );
}

export function UjiWorkshop({ center = [0.5, 0.6] as [number, number] }: { center?: [number, number] }) {
  const parts = useMemo(() => workshopParts(), []);
  const solid = useMemo(() => mergeParts(parts.filter((p) => !p.glow)), [parts]);
  const glow = useMemo(() => mergeParts(parts.filter((p) => p.glow)), [parts]);
  useEffect(
    () => () => {
      solid?.dispose();
      glow?.dispose();
    },
    [solid, glow],
  );
  const t = i18n.getFixedT('id');
  const texts: Record<SignKind, string> = {
    banner: t('uji.centre').toUpperCase(),
    safety: t('uji.signs.safety'),
    ppe: t('uji.signs.ppe'),
    rotating: t('uji.signs.rotating'),
    smoking: t('uji.signs.smoking'),
    exit: t('uji.signs.exit'),
    lockout: t('uji.signs.lockout'),
  };

  // hallengeräusche, solange die werkstatt im headset steht
  useEffect(() => {
    startAmbience();
    return () => stopAmbience();
  }, []);

  // futter der drehmaschine dreht sich langsam (klein und weit weg, keine unruhe im blickfeld)
  const chuck = useRef<Mesh>(null);
  useFrame((_, dt) => {
    if (chuck.current) chuck.current.rotation.x += Math.min(dt, 0.1) * 4;
  });

  const [cx, cz] = center;
  return (
    <group position={[cx, 0, cz]}>
      {solid && (
        <mesh geometry={solid} raycast={() => undefined}>
          <meshLambertMaterial vertexColors />
        </mesh>
      )}
      {glow && (
        <mesh geometry={glow} raycast={() => undefined}>
          <meshBasicMaterial vertexColors toneMapped={false} />
        </mesh>
      )}
      <mesh ref={chuck} position={[3.4 - 0.48, 1.27, -ROOM_R + 0.75]} rotation={[0, 0, Math.PI / 2]} raycast={() => undefined}>
        <cylinderGeometry args={[0.13, 0.13, 0.12, 6]} />
        <meshLambertMaterial color="#9ca3af" />
      </mesh>
      {signs().map((s) => (
        <Sign key={s.kind} spec={s} text={texts[s.kind]} />
      ))}
    </group>
  );
}
