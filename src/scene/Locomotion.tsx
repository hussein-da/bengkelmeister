import { useEffect, useMemo, useRef } from 'react';
import type { MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useXR } from '@react-three/xr';
import { CanvasTexture, Group, Mesh, MeshBasicMaterial, Quaternion, SRGBColorSpace, Vector3 } from 'three';
import { NO_SHIFT, allowedStep, snapTurn, turnWorld, walkStep, walkWorld } from '../lib/uji';
import type { WorldShift } from '../lib/uji';
import { cue } from '../lib/sfx';

// laufen und drehen mit den sticks (jury-modus /uji): linker stick läuft gemächlich in blickrichtung,
// rechter stick dreht in 30-grad-schritten. bewegt wird die welt (maschine und werkstatt), nicht die person,
// deshalb rechnen greifen, strahl und tafel unverändert in den koordinaten des raums

export const applyShift = (g: Group | null, w: WorldShift) => {
  if (!g) return;
  g.position.set(w.x, 0, w.z);
  g.rotation.set(0, w.yaw, 0);
};

// dunkler rand beim laufen gegen übelkeit: innen klar, außen schwarz
function vignetteTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 46, 128, 128, 90);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

// abstand der dunklen scheibe vor den augen, in metern
const VIGNETTE_AT = 0.25;
const VIGNETTE_MAX = 0.75;
// rand kommt beim losgehen fast sofort (übelkeit entsteht beim anfahren), geht danach weich
const FADE_IN = 16;
const FADE_OUT = 4;
// kurzes abblenden beim drehen: die welt springt nicht sichtbar, abklingen in etwa 0,2 s
const BLINK_MAX = 0.85;
const BLINK_DECAY = 6;

export interface LocomotionProps {
  world: MutableRefObject<Group | null>;
  shift: MutableRefObject<WorldShift>;
  // steht der kopf (weltkoordinaten) bei der aktuellen lage der welt noch in der halle?
  inside?: (head: Vector3) => boolean;
}

export function Locomotion({ world, shift, inside }: LocomotionProps) {
  const session = useXR((s) => s.session);
  const camera = useThree((s) => s.camera);
  const armed = useRef(true);
  const fade = useRef(0);
  const vignette = useRef<Mesh>(null);
  const blink = useRef<Mesh>(null);
  const dark = useRef(0);
  const texture = useMemo(vignetteTexture, []);
  useEffect(() => () => texture.dispose(), [texture]);
  const tmp = useMemo(() => ({ head: new Vector3(), dir: new Vector3(), q: new Quaternion() }), []);

  useFrame((_, dt) => {
    if (!session) return;
    let walk: [number, number] = [0, 0];
    let turn = 0;
    for (const src of session.inputSources) {
      const axes = src.gamepad?.axes;
      if (!axes || axes.length < 2) continue;
      // xr-standard: stick auf achse 2 und 3, manche geräte nur 0 und 1
      const x = axes.length >= 4 ? axes[2] : axes[0];
      const y = axes.length >= 4 ? axes[3] : axes[1];
      if (src.handedness === 'left') walk = [x, y];
      else if (src.handedness === 'right') turn = x;
    }
    camera.getWorldPosition(tmp.head);
    camera.getWorldDirection(tmp.dir);
    const yaw = Math.atan2(-tmp.dir.x, -tmp.dir.z);
    const step = Math.min(dt, 0.1);
    let [dx, dz] = walkStep(walk[0], walk[1], yaw, step);
    let w = shift.current;
    if ((dx || dz) && inside && world.current) {
      // probehalber verschieben und prüfen, ob der kopf in der halle bleibt; an der wand entlang gleiten.
      // inside() rechnet die matrizen selbst nach (nur die kette bis zur maschine, nicht alle teile)
      const g = world.current;
      const ok = (mx: number, mz: number) => {
        applyShift(g, walkWorld(shift.current, mx, mz));
        return inside(tmp.head);
      };
      const okNow = ok(0, 0);
      [dx, dz] = allowedStep(dx, dz, ok, okNow);
      applyShift(g, shift.current);
    }
    if (dx || dz) w = walkWorld(w, dx, dz);
    const t = snapTurn(armed.current, turn);
    armed.current = t.armed;
    if (t.turn) {
      w = turnWorld(w, tmp.head.x, tmp.head.z, t.turn);
      cue('press');
      dark.current = BLINK_MAX;
    }
    if (w !== shift.current) {
      shift.current = w;
      applyShift(world.current, w);
    }
    // rand dunkler, solange man läuft, danach weich wieder klar
    const moving = dx || dz ? 1 : 0;
    fade.current += (moving - fade.current) * Math.min(1, step * (moving ? FADE_IN : FADE_OUT));
    const v = vignette.current;
    if (v) {
      v.visible = fade.current > 0.02;
      (v.material as MeshBasicMaterial).opacity = fade.current * VIGNETTE_MAX;
      camera.getWorldQuaternion(tmp.q);
      v.position.copy(tmp.head).addScaledVector(tmp.dir, VIGNETTE_AT);
      v.quaternion.copy(tmp.q);
    }
    const b = blink.current;
    if (b) {
      b.visible = dark.current > 0.02;
      (b.material as MeshBasicMaterial).opacity = dark.current;
      b.position.copy(tmp.head).addScaledVector(tmp.dir, VIGNETTE_AT * 0.9);
      camera.getWorldQuaternion(b.quaternion);
      dark.current = Math.max(0, dark.current - step * BLINK_DECAY);
    }
  });

  return (
    <>
    <mesh ref={blink} visible={false} raycast={() => undefined} renderOrder={61} frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <meshBasicMaterial color="#000000" transparent depthTest={false} depthWrite={false} toneMapped={false} />
    </mesh>
    <mesh ref={vignette} visible={false} raycast={() => undefined} renderOrder={60} frustumCulled={false}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={texture} transparent depthTest={false} depthWrite={false} toneMapped={false} />
    </mesh>
    </>
  );
}

export { NO_SHIFT };
