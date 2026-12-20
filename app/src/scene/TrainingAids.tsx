import { useEffect, useMemo, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  Box3,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Raycaster,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from 'three';
import { buzzAll, cue, startHum, stopHum } from '../lib/sfx';
import { PREFER_DEPTH, isWithin } from './Grab';
import { labelTexture } from './TextPanel';
import type { PanelHandle } from './TextPanel';

// hilfen im vr-training: wo greifen, wohin ablegen, worauf zeigt der strahl, wo ist es gefährlich, und eine werkstatt drumherum

const ORANGE = '#ff8a00';
const TEAL = '#14b8a6';
const WHITE = '#ffffff';
const RED = '#e53935';
const GREEN = '#22c55e';

// ---- hervorheben: das gesuchte teil pulsiert orange, das teil unter dem strahl leuchtet hell ----

const originals = new WeakMap<Mesh, Material | Material[]>();
const clones = new WeakMap<Mesh, Material>();
const baseColor = new WeakMap<Material, Color>();

function meshesOf(o: Object3D | undefined): Mesh[] {
  const out: Mesh[] = [];
  o?.traverse((m) => {
    if (m instanceof Mesh && !Array.isArray(m.material)) out.push(m);
  });
  return out;
}

function tint(m: Mesh, color: Color, amount: number) {
  if (!originals.has(m)) {
    originals.set(m, m.material);
    const c = (m.material as Material).clone();
    clones.set(m, c);
    if ('color' in c) baseColor.set(c, (c as MeshBasicMaterial).color.clone());
    m.material = c;
  }
  const c = clones.get(m)!;
  if (c instanceof MeshStandardMaterial) {
    c.emissive.copy(color);
    c.emissiveIntensity = amount;
  } else if ('color' in c) {
    (c as MeshBasicMaterial).color.copy(baseColor.get(c) ?? WHITE_C).lerp(color, Math.min(1, amount));
  }
}

function untint(m: Mesh) {
  const o = originals.get(m);
  if (!o) return;
  m.material = o;
  clones.get(m)?.dispose();
  originals.delete(m);
  clones.delete(m);
}

const WHITE_C = new Color(WHITE);

export function Highlight({ target, hover, color = ORANGE }: { target: () => Object3D | undefined; hover: MutableRefObject<Object3D | null>; color?: string }) {
  const active = useRef(new Set<Mesh>());
  const c = useMemo(() => new Color(), []);
  const hoverColor = useMemo(() => new Color('#9fe8ff'), []);
  useFrame(({ clock }) => {
    const t = target();
    const h = hover.current && hover.current !== t ? hover.current : null;
    const now = new Set<Mesh>();
    c.set(color);
    // ruhiger puls, gut zu sehen ohne zu flackern
    const pulse = 0.35 + 0.35 * (0.5 + 0.5 * Math.sin(clock.elapsedTime * 5));
    for (const m of meshesOf(t)) {
      tint(m, c, pulse);
      now.add(m);
    }
    for (const m of meshesOf(h ?? undefined)) {
      tint(m, hoverColor, 0.35);
      now.add(m);
    }
    for (const m of active.current) if (!now.has(m)) untint(m);
    active.current = now;
  });
  useEffect(
    () => () => {
      for (const m of active.current) untint(m);
    },
    [],
  );
  return null;
}

// ---- strahl aus jedem controller, punkt am ende. zeigt, was getroffen wird, und meldet es der tafel ----

const beamGeometry = new CylinderGeometry(0.0025, 0.0025, 1, 6, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.5);

export interface LaserTargets {
  bodies: () => Record<string, Object3D | undefined>;
  // gesuchtes teil: geht vor, wenn es knapp hinter einem anderen liegt
  wanted: () => string | undefined;
  panel: () => Object3D | null;
  hover: MutableRefObject<Object3D | null>;
  // zielhilfe in metern wie beim greifen (VrGrab): knapp am gesuchten teil vorbei zählt als treffer
  aimAssist?: number;
}

export function Lasers({ bodies, wanted, panel, hover, aimAssist = 0 }: LaserTargets) {
  const gl = useThree((s) => s.gl);
  const beams = [useRef<Group>(null), useRef<Group>(null)];
  const dots = [useRef<Mesh>(null), useRef<Mesh>(null)];
  const tmp = useMemo(() => ({ ray: new Raycaster(), m: new Matrix4(), p: new Vector3(), box: new Box3() }), []);
  const mats = useMemo(() => [0, 1].map(() => new MeshBasicMaterial({ color: WHITE, transparent: true, opacity: 0.8, depthWrite: false })), []);
  useFrame(() => {
    let panelUv: Vector2 | null = null;
    let hovered: Object3D | null = null;
    const all = Object.entries(bodies()).filter((e): e is [string, Object3D] => Boolean(e[1]));
    const wantedBody = bodies()[wanted() ?? ''];
    const panelObj = panel();
    for (const i of [0, 1]) {
      const beam = beams[i].current;
      const dot = dots[i].current;
      if (!beam || !dot) continue;
      const ctrl = gl.xr.getController(i);
      if (!ctrl.visible || !gl.xr.isPresenting) {
        beam.visible = false;
        dot.visible = false;
        continue;
      }
      ctrl.updateMatrixWorld(true);
      tmp.ray.ray.origin.setFromMatrixPosition(ctrl.matrixWorld);
      tmp.ray.ray.direction.set(0, 0, -1).transformDirection(ctrl.matrixWorld);
      let length = 2.5;
      let color = WHITE;
      const panelHit = panelObj ? tmp.ray.intersectObject(panelObj, true)[0] : undefined;
      const hits = tmp.ray.intersectObjects(
        all.map(([, o]) => o),
        true,
      );
      let hit: { object: Object3D; distance: number } | undefined = hits.find((h) => isWithin(h.object, wantedBody) && h.distance - hits[0].distance < PREFER_DEPTH) ?? hits[0];
      if (!hit && wantedBody && aimAssist > 0 && tmp.ray.ray.intersectBox(tmp.box.setFromObject(wantedBody).expandByScalar(aimAssist), tmp.p)) {
        hit = { object: wantedBody, distance: tmp.p.distanceTo(tmp.ray.ray.origin) };
      }
      if (panelHit && (!hit || panelHit.distance < hit.distance)) {
        length = panelHit.distance;
        color = TEAL;
        panelUv = panelHit.uv ?? null;
      } else if (hit) {
        length = hit.distance;
        let o: Object3D | null = hit.object;
        while (o && !all.some(([, b]) => b === o)) o = o.parent;
        hovered = o;
        color = o && o === wantedBody ? ORANGE : WHITE;
      }
      beam.matrix.copy(ctrl.matrixWorld);
      beam.matrixWorldNeedsUpdate = true;
      beam.visible = true;
      beam.children[0].scale.set(1, 1, length);
      mats[i].color.set(color);
      mats[i].opacity = color === WHITE && !hit && !panelHit ? 0.35 : 0.9;
      dot.visible = Boolean(hit || panelHit);
      dot.position.copy(tmp.ray.ray.origin).addScaledVector(tmp.ray.ray.direction, length - 0.004);
      (dot.material as MeshBasicMaterial).color.set(color);
    }
    (panelObj?.userData.panel as PanelHandle | undefined)?.hover(panelUv);
    hover.current = hovered;
  });
  return (
    <>
      {[0, 1].map((i) => (
        <group key={i}>
          <group ref={beams[i]} matrixAutoUpdate={false} visible={false}>
            <mesh geometry={beamGeometry} material={mats[i]} raycast={() => undefined} renderOrder={30} />
          </group>
          <mesh ref={dots[i]} visible={false} raycast={() => undefined} renderOrder={31}>
            <sphereGeometry args={[0.009, 12, 8]} />
            <meshBasicMaterial color={WHITE} depthTest={false} transparent />
          </mesh>
        </group>
      ))}
    </>
  );
}

// ---- führung: pfeil und „greifen“ über dem teil, „hier ablegen“ über dem ziel, laufende striche dazwischen ----

function useLabel(text: string, background: string, color = WHITE) {
  const texture = useMemo(() => labelTexture(text, background, color), [text, background, color]);
  useEffect(() => () => texture.dispose(), [texture]);
  const aspect = (texture.image as HTMLCanvasElement).width / (texture.image as HTMLCanvasElement).height;
  return { texture, aspect };
}

function Label({ text, background, color, height = 0.075, position }: { text: string; background: string; color?: string; height?: number; position?: [number, number, number] }) {
  const { texture, aspect } = useLabel(text, background, color);
  return (
    <sprite position={position} scale={[height * aspect, height, 1]} renderOrder={40} raycast={() => undefined}>
      <spriteMaterial map={texture} depthTest={false} transparent toneMapped={false} />
    </sprite>
  );
}

function Arrow({ color }: { color: string }) {
  return (
    <group>
      <mesh rotation={[Math.PI, 0, 0]} raycast={() => undefined} renderOrder={39}>
        <coneGeometry args={[0.035, 0.08, 14]} />
        <meshBasicMaterial color={color} depthTest={false} transparent />
      </mesh>
      <mesh position={[0, 0.07, 0]} raycast={() => undefined} renderOrder={39}>
        <cylinderGeometry args={[0.011, 0.011, 0.07, 8]} />
        <meshBasicMaterial color={color} depthTest={false} transparent />
      </mesh>
    </group>
  );
}

export interface GuideProps {
  wrapper: MutableRefObject<Object3D | null>;
  body: () => Object3D | undefined;
  // ziel in den koordinaten der maschine, fehlt bei „auswählen“
  target: [number, number, number] | null;
  grabbed: () => boolean;
  near: boolean;
  done: boolean;
  labels: { grab: string; drop: string; release: string };
  // am bildschirm ist die kamera nah am teil: pfeile und beschriftungen kleiner
  scale?: number;
}

export function Guide({ wrapper, body, target, grabbed, near, done, labels, scale = 1 }: GuideProps) {
  const above = useRef<Group>(null);
  const goal = useRef<Group>(null);
  const dashes = useRef<Group>(null);
  const tmp = useMemo(() => ({ box: new Box3(), c: new Vector3(), a: new Vector3(), b: new Vector3(), inv: new Matrix4() }), []);
  const dashCount = 9;
  useFrame(({ clock }) => {
    const o = body();
    const w = wrapper.current;
    if (!o || !w || !above.current) return;
    w.updateWorldMatrix(true, false);
    tmp.inv.copy(w.matrixWorld).invert();
    tmp.box.setFromObject(o);
    tmp.box.getCenter(tmp.c);
    const top = tmp.box.max.y;
    // in die koordinaten der maschine, dort liegen die hilfen
    tmp.a.copy(tmp.c).applyMatrix4(tmp.inv);
    const topLocal = new Vector3(tmp.c.x, top, tmp.c.z).applyMatrix4(tmp.inv).y;
    const bob = 0.025 * Math.sin(clock.elapsedTime * 4);
    above.current.position.set(tmp.a.x, topLocal + 0.12 + bob, tmp.a.z);
    above.current.visible = !grabbed() && !done;
    if (goal.current && target) goal.current.position.set(target[0], target[1] + 0.14 - bob, target[2]);
    // laufende striche vom teil zum ziel: zeigen die richtung
    if (dashes.current && target) {
      tmp.b.set(...target);
      const phase = (clock.elapsedTime * 0.8) % 1;
      dashes.current.children.forEach((d, i) => {
        const f = (i + phase) / dashCount;
        d.position.lerpVectors(tmp.a, tmp.b, f);
        d.position.y += Math.sin(f * Math.PI) * 0.12;
        d.visible = !done;
      });
    }
  });
  return (
    <>
      <group ref={above} scale={scale}>
        <Arrow color={ORANGE} />
        <Label text={labels.grab} background={ORANGE} position={[0, 0.17, 0]} />
      </group>
      {target && (
        <>
          <group ref={goal} visible={!done} scale={scale}>
            <Arrow color={near ? GREEN : ORANGE} />
            <Label text={near ? labels.release : labels.drop} background={near ? GREEN : '#0b1324'} position={[0, 0.17, 0]} />
          </group>
          <group ref={dashes}>
            {Array.from({ length: dashCount }, (_, i) => (
              <mesh key={i} raycast={() => undefined} renderOrder={38}>
                <sphereGeometry args={[0.012, 10, 6]} />
                <meshBasicMaterial color={near ? GREEN : ORANGE} depthTest={false} transparent opacity={0.85} />
              </mesh>
            ))}
          </group>
        </>
      )}
    </>
  );
}

// ---- laufende maschine und gefahrenbereich: bis zum lockout brummt der antrieb, die rundumleuchte blinkt,
// der boden ist gelb-schwarz markiert. greift eine hand in den bereich, gibt es alarm ----

function stripeTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffd400';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#111111';
  for (let i = -128; i < 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 32, 0);
    ctx.lineTo(i + 160, 128);
    ctx.lineTo(i + 128, 128);
    ctx.fill();
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  return t;
}

export interface HazardProps {
  wrapper: MutableRefObject<Object3D | null>;
  hazard: () => Object3D | undefined;
  running: boolean;
  inVr: boolean;
  onHazard: () => void;
  labels: { running: string; secured: string };
}

export function Hazard({ wrapper, hazard, running, inVr, onHazard, labels }: HazardProps) {
  const gl = useThree((s) => s.gl);
  const [box, setBox] = useState<Box3 | null>(null);
  const dome = useRef<MeshStandardMaterial>(null);
  const flash = useRef<Mesh>(null);
  const flashUntil = useRef(0);
  const cooldown = useRef(0);
  const stripes = useMemo(stripeTexture, []);
  useEffect(() => () => stripes.dispose(), [stripes]);
  const tmp = useMemo(() => ({ world: new Box3(), inv: new Matrix4(), p: new Vector3(), check: new Box3() }), []);

  // lage des gefahrenbereichs in den koordinaten der maschine, sobald das modell geladen ist
  useFrame(() => {
    if (box) return;
    const o = hazard();
    const w = wrapper.current;
    if (!o || !w) return;
    w.updateWorldMatrix(true, true);
    tmp.world.setFromObject(o);
    if (tmp.world.isEmpty()) return;
    setBox(tmp.world.clone().applyMatrix4(tmp.inv.copy(w.matrixWorld).invert()));
  });

  // brummen, solange die maschine läuft und das headset auf ist
  useEffect(() => {
    if (running && inVr) startHum();
    else stopHum();
  }, [running, inVr]);
  useEffect(() => () => stopHum(), []);

  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    if (dome.current) {
      // rundumleuchte: blinkt, solange der antrieb läuft
      dome.current.emissiveIntensity = running ? (Math.sin(now * 9) > 0 ? 2.2 : 0.25) : 0;
      dome.current.color.set(running ? ORANGE : '#6b7280');
    }
    if (flash.current) {
      flash.current.visible = now < flashUntil.current;
      (flash.current.material as MeshBasicMaterial).opacity = 0.25 + 0.2 * Math.sin(now * 20);
    }
    // greift ein controller in den bereich, solange die maschine läuft: alarm
    const w = wrapper.current;
    if (!running || !box || !w || !gl.xr.isPresenting || now < cooldown.current) return;
    tmp.check.copy(box).expandByScalar(0.08).applyMatrix4(w.matrixWorld);
    for (const i of [0, 1]) {
      const ctrl = gl.xr.getController(i);
      if (!ctrl.visible) continue;
      tmp.p.setFromMatrixPosition(ctrl.matrixWorld);
      if (tmp.check.containsPoint(tmp.p)) {
        cooldown.current = now + 2;
        flashUntil.current = now + 1.4;
        cue('alarm');
        buzzAll(gl.xr.getSession(), 'alarm');
        onHazard();
        break;
      }
    }
  });

  if (!box) return null;
  const size = box.getSize(new Vector3());
  const center = box.getCenter(new Vector3());
  const margin = 0.35;
  const floorW = size.x + 2 * margin;
  const floorD = size.z + 2 * margin;
  stripes.repeat.set(floorW / 0.5, floorD / 0.5);
  return (
    <group>
      {/* gelb-schwarze bodenmarkierung: rahmen um den bereich */}
      {(
        [
          [center.x, center.z - floorD / 2, floorW, 0.12],
          [center.x, center.z + floorD / 2, floorW, 0.12],
          [center.x - floorW / 2, center.z, 0.12, floorD],
          [center.x + floorW / 2, center.z, 0.12, floorD],
        ] as const
      ).map(([x, z, w, d], i) => (
        <mesh key={i} position={[x, 0.004, z]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => undefined}>
          <planeGeometry args={[w, d]} />
          <meshBasicMaterial map={stripes} toneMapped={false} opacity={running ? 1 : 0.55} transparent />
        </mesh>
      ))}
      {/* rundumleuchte oben am gefahrenbereich */}
      <group position={[center.x, box.max.y + 0.06, center.z]}>
        <mesh raycast={() => undefined}>
          <cylinderGeometry args={[0.05, 0.06, 0.04, 16]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
        <mesh position={[0, 0.07, 0]} raycast={() => undefined}>
          <sphereGeometry args={[0.05, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial ref={dome} color={ORANGE} emissive={ORANGE} emissiveIntensity={1} transparent opacity={0.9} />
        </mesh>
        <Label text={running ? labels.running : labels.secured} background={running ? RED : GREEN} height={0.06} position={[0, 0.22, 0]} />
      </group>
      {/* roter schein über dem bereich, wenn eine hand hineingreift */}
      <mesh ref={flash} position={[center.x, center.y, center.z]} visible={false} raycast={() => undefined} renderOrder={35}>
        <boxGeometry args={[size.x + 0.16, size.y + 0.16, size.z + 0.16]} />
        <meshBasicMaterial color={RED} transparent opacity={0.35} depthWrite={false} side={DoubleSide} />
      </mesh>
    </group>
  );
}

// ---- werkstatt: betonboden, wände, werkbank, werkzeugwand, regal, lockout-station, feuerlöscher, deckenlicht.
// nur im headset, aus grundformen (keine dateien, offline) ----

function concreteTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9aa0a6';
  ctx.fillRect(0, 0, 256, 256);
  // feine flecken wie beton
  for (let i = 0; i < 2600; i++) {
    const v = 130 + Math.floor(Math.random() * 50);
    ctx.fillStyle = `rgba(${v},${v + 3},${v + 6},0.35)`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
  // fugen alle zwei meter
  ctx.strokeStyle = 'rgba(60,64,70,0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, 256, 256);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  return t;
}

type V3 = [number, number, number];

function Block({ size, pos, color, rot = 0 }: { size: V3; pos: V3; color: string; rot?: number }) {
  return (
    <mesh position={pos} rotation={[0, rot, 0]} raycast={() => undefined}>
      <boxGeometry args={size} />
      <meshLambertMaterial color={color} />
    </mesh>
  );
}

export function Workshop({ center = [0.5, 0.6] as [number, number] }: { center?: [number, number] }) {
  const floor = useMemo(concreteTexture, []);
  useEffect(() => () => floor.dispose(), [floor]);
  const [cx, cz] = center;
  const R = 6;
  floor.repeat.set(R, R);
  const wall = '#d9dde2';
  const band = '#5b6573';
  return (
    <group position={[cx, 0, cz]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} raycast={() => undefined}>
        <planeGeometry args={[2 * R, 2 * R]} />
        <meshLambertMaterial map={floor} />
      </mesh>
      {/* gelbe laufweg-linien */}
      {[-2.6, 2.6].map((x) => (
        <mesh key={x} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.003, 0]} raycast={() => undefined}>
          <planeGeometry args={[0.1, 2 * R - 1]} />
          <meshBasicMaterial color="#f2c200" toneMapped={false} />
        </mesh>
      ))}
      {/* wände mit dunklem sockel, decke */}
      {(
        [
          [0, -R, 0],
          [0, R, Math.PI],
          [-R, 0, Math.PI / 2],
          [R, 0, -Math.PI / 2],
        ] as const
      ).map(([x, z, r], i) => (
        <group key={i} position={[x, 0, z]} rotation={[0, r, 0]}>
          <mesh position={[0, 2.25, 0]} raycast={() => undefined}>
            <planeGeometry args={[2 * R, 4.5]} />
            <meshLambertMaterial color={wall} />
          </mesh>
          <mesh position={[0, 0.6, 0.01]} raycast={() => undefined}>
            <planeGeometry args={[2 * R, 1.2]} />
            <meshLambertMaterial color={band} />
          </mesh>
        </group>
      ))}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 4.5, 0]} raycast={() => undefined}>
        <planeGeometry args={[2 * R, 2 * R]} />
        <meshLambertMaterial color="#8b939c" />
      </mesh>
      {/* deckenleuchten */}
      {[-3, 0, 3].flatMap((x) =>
        [-2.5, 2.5].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 4.45, z]} raycast={() => undefined}>
            <boxGeometry args={[1.6, 0.05, 0.25]} />
            <meshBasicMaterial color="#fffbea" toneMapped={false} />
          </mesh>
        )),
      )}
      {/* werkbank links mit werkzeugwand */}
      <group position={[-R + 0.45, 0, -1.5]} rotation={[0, Math.PI / 2, 0]}>
        <Block size={[2.2, 0.06, 0.8]} pos={[0, 0.92, 0]} color="#8d6e4f" />
        <Block size={[2.1, 0.86, 0.7]} pos={[0, 0.45, 0]} color="#3b4552" />
        <Block size={[2.2, 1.2, 0.03]} pos={[0, 1.65, -0.38]} color="#c9a46a" />
        {/* werkzeuge an der lochwand */}
        {[-0.8, -0.5, -0.2, 0.15, 0.45, 0.8].map((x, i) => (
          <Block key={x} size={[0.05, 0.3 + (i % 3) * 0.08, 0.02]} pos={[x, 1.7, -0.35]} color={i % 2 ? '#c62828' : '#374151'} />
        ))}
        <Block size={[0.35, 0.2, 0.25]} pos={[0.6, 1.05, 0]} color="#c62828" />
      </group>
      {/* regal rechts mit kisten */}
      <group position={[R - 0.4, 0, -1]} rotation={[0, -Math.PI / 2, 0]}>
        {[0.3, 1.0, 1.7].map((y) => (
          <Block key={y} size={[2.4, 0.04, 0.6]} pos={[0, y, 0]} color="#1e40af" />
        ))}
        {[-1.15, 1.15].map((x) => (
          <Block key={x} size={[0.06, 2.1, 0.6]} pos={[x, 1.05, 0]} color="#1e3a8a" />
        ))}
        {[-0.8, -0.2, 0.5].map((x, i) => (
          <Block key={x} size={[0.45, 0.3, 0.45]} pos={[x, 0.47 + (i % 2) * 0.7, 0]} color={i === 1 ? '#6b7280' : '#b45309'} />
        ))}
      </group>
      {/* lockout-station an der rückwand: tafel mit roten schlössern */}
      <group position={[-2, 1.5, -R + 0.03]}>
        <Block size={[0.9, 0.7, 0.03]} pos={[0, 0, 0]} color="#ffd400" />
        {[-0.3, -0.1, 0.1, 0.3].map((x) => (
          <Block key={x} size={[0.08, 0.1, 0.04]} pos={[x, -0.1, 0.03]} color="#c62828" />
        ))}
        <Block size={[0.7, 0.12, 0.035]} pos={[0, 0.2, 0.02]} color="#111827" />
      </group>
      {/* feuerlöscher und erste hilfe */}
      <group position={[R - 0.35, 0, 2.5]}>
        <mesh position={[0, 0.35, 0]} raycast={() => undefined}>
          <cylinderGeometry args={[0.09, 0.09, 0.6, 16]} />
          <meshLambertMaterial color="#c62828" />
        </mesh>
        <Block size={[0.02, 0.35, 0.35]} pos={[0.32, 1.5, 0]} color="#15803d" />
      </group>
      {/* palette mit kartons */}
      <group position={[2.8, 0, 3.2]}>
        <Block size={[1.2, 0.14, 0.8]} pos={[0, 0.07, 0]} color="#a07a4f" />
        <Block size={[0.5, 0.4, 0.4]} pos={[-0.25, 0.34, 0]} color="#c8a165" />
        <Block size={[0.5, 0.5, 0.4]} pos={[0.3, 0.39, 0.05]} color="#b98f55" />
      </group>
      {/* rollwagen */}
      <group position={[-2.4, 0, 2.6]}>
        <Block size={[0.7, 0.04, 0.45]} pos={[0, 0.8, 0]} color="#c62828" />
        <Block size={[0.7, 0.04, 0.45]} pos={[0, 0.35, 0]} color="#c62828" />
        {[-0.32, 0.32].map((x) => (
          <Block key={x} size={[0.03, 0.8, 0.03]} pos={[x, 0.45, 0]} color="#374151" />
        ))}
      </group>
    </group>
  );
}

