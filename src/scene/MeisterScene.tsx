import { useEffect, useMemo, useRef } from 'react';
import type { MutableRefObject, ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { XR, useXR } from '@react-three/xr';
import type { XRStore } from '@react-three/xr';
import { Group, MOUSE, Matrix4, Mesh, MeshBasicMaterial, Plane, Quaternion, Raycaster, Vector2, Vector3 } from 'three';
import type { CanvasTexture } from 'three';
import { HOME_POSES } from '../data/parts';
import { HOTSPOTS, hotspotAt, nearestPart } from '../lib/anchors';
import { synthTips } from '../lib/hand';
import { gripPoint, pinchAmount, pointerHand } from '../lib/handInput';
import type { LiveRecorder } from '../lib/liveRecorder';
import type { FingerTips, GhostFrame, HandSample, HandSide, SessionFrame } from '../lib/recordingSession';
import { VM_PART_IDS as PART_IDS } from '../lib/types';
import type { Lang, PartId, Pose, Quat, Vec3 } from '../lib/types';
import { DebugProbe } from './debug';
import { FactoryWorld } from './Factory';
import type { Quality } from './Factory';
import { GhostHands } from './GhostHands';
import { grabOffset, grabbedPose } from './Grab';
import { labelTexture, updateLabel } from './labels';
import type { PartRegistry } from './Machine';

export interface PrompterStep {
  title: string;
  text: string;
}

export interface MeisterSceneProps {
  store: XRStore;
  registry: PartRegistry;
  faulted: boolean;
  lang: Lang;
  t: (key: string) => string;
  recorder: MutableRefObject<LiveRecorder>;
  recording: boolean;
  steps: PrompterStep[];
  stepIndex: number;
  elapsedLabel: string;
  quality: Quality;
  onToggleRecord: () => void;
  onNext: () => void;
  // jedes bild in szenenkoordinaten, für die live-übertragung
  onFrame: MutableRefObject<((frame: GhostFrame) => void) | null>;
  // eingaben des desktop-modus, vom bildschirm gesetzt
  desktop: MutableRefObject<{ grab: boolean; depth: number }>;
}

type Dual = Partial<Record<HandSide, HandSample>>;

const YAW_TO_USER = 0.5;

// stellt eine pose als matrix dar
const compose = (p: Vec3, q: Quat): Matrix4 => new Matrix4().compose(new Vector3(...p), new Quaternion(...q), new Vector3(1, 1, 1));

function decompose(m: Matrix4): { p: Vec3; q: Quat } {
  const p = new Vector3();
  const q = new Quaternion();
  m.decompose(p, q, new Vector3());
  return { p: [p.x, p.y, p.z], q: [q.x, q.y, q.z, q.w] };
}

const TIP_NAMES = ['thumb-tip', 'index-finger-tip', 'middle-finger-tip', 'ring-finger-tip', 'pinky-finger-tip'] as const;

interface XrRead {
  hands: Dual;
  sources: Partial<Record<HandSide, XRInputSource>>;
}

// liest hände oder controller aus dem aktuellen xr-bild, alles in weltkoordinaten
function readXr(frame: XRFrame, refSpace: XRReferenceSpace, session: XRSession): XrRead {
  const hands: Dual = {};
  const sources: XrRead['sources'] = {};
  for (const src of session.inputSources) {
    if (src.handedness !== 'left' && src.handedness !== 'right') continue;
    const side = src.handedness;
    if (src.hand) {
      const wristSpace = src.hand.get('wrist');
      const wrist = wristSpace ? frame.getJointPose?.(wristSpace, refSpace) : undefined;
      if (!wrist) continue;
      const wp = wrist.transform.position;
      const wq = wrist.transform.orientation;
      const wm = compose([wp.x, wp.y, wp.z], [wq.x, wq.y, wq.z, wq.w]);
      const inv = wm.clone().invert();
      const tips = TIP_NAMES.map((name) => {
        const space = src.hand?.get(name);
        const pose = space ? frame.getJointPose?.(space, refSpace) : undefined;
        if (!pose) return [0, 0, -0.08] as Vec3;
        const v = new Vector3(pose.transform.position.x, pose.transform.position.y, pose.transform.position.z).applyMatrix4(inv);
        return [v.x, v.y, v.z] as Vec3;
      }) as FingerTips;
      hands[side] = { p: [wp.x, wp.y, wp.z], q: [wq.x, wq.y, wq.z, wq.w], tips, grab: pinchAmount(tips) };
    } else if (src.targetRaySpace) {
      const pose = frame.getPose(src.targetRaySpace, refSpace);
      if (!pose) continue;
      const p = pose.transform.position;
      const q = pose.transform.orientation;
      const buttons = src.gamepad?.buttons ?? [];
      const grab = Math.max(buttons[0]?.value ?? 0, buttons[1]?.value ?? 0);
      // controller: handgelenk ein stück hinter dem strahlursprung
      const back = new Vector3(0, 0, 0.1).applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w));
      hands[side] = { p: [p.x + back.x, p.y + back.y, p.z + back.z], q: [q.x, q.y, q.z, q.w], tips: synthTips(grab, side), grab };
    }
    sources[side] = src;
  }
  return { hands, sources };
}

function pulse(src: XRInputSource | undefined): void {
  const actuator = src?.gamepad?.hapticActuators?.[0];
  void actuator?.pulse(0.6, 90);
}

const REST: Record<HandSide, Vec3> = { left: [0.1, 1.0, 1.0], right: [0.9, 1.0, 1.0] };

interface Grab {
  part: PartId;
  offset: Matrix4;
}

// kern: liest die eingabe, lässt bauteile folgen, nimmt auf und meldet die bilder
function InputRig({ p, wrapper }: { p: MeisterSceneProps; wrapper: MutableRefObject<Group | null> }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const pointer = useThree((s) => s.pointer);
  const session = useXR((s) => s.session);
  const grabs = useRef<Partial<Record<HandSide, Grab>>>({});
  const touching = useRef<Partial<Record<HandSide, string | null>>>({});
  const lastPart = useRef<Partial<Record<PartId, boolean>>>({});
  const frameRef = useRef<GhostFrame | null>(null);
  const lastSent = useRef(0);
  const ray = useMemo(() => new Raycaster(), []);
  const plane = useMemo(() => new Plane(new Vector3(0, 0, 1), 0), []);
  const hit = useMemo(() => new Vector3(), []);

  // eigene virtuelle hand im desktop-modus sichtbar machen, im headset zeigen die echten hände
  const source = useMemo(
    () => () => {
      const f = frameRef.current;
      return session || !f ? null : { ...f, head: undefined };
    },
    [session],
  );

  useFrame((_state, _delta, xrFrame) => {
    const now = performance.now();
    wrapper.current?.updateWorldMatrix(true, false);
    const toScene = wrapper.current ? wrapper.current.matrixWorld.clone().invert() : new Matrix4();
    let hands: Dual = {};
    let sources: XrRead['sources'] = {};
    let head: Pose;

    if (session && xrFrame) {
      const ref = gl.xr.getReferenceSpace();
      if (ref) {
        const read = readXr(xrFrame, ref, session);
        sources = read.sources;
        // weltkoordinaten in die szene umrechnen
        for (const side of ['left', 'right'] as const) {
          const h = read.hands[side];
          if (!h) continue;
          const m = toScene.clone().multiply(compose(h.p, h.q));
          const d = decompose(m);
          hands[side] = { ...h, p: d.p, q: d.q };
        }
      }
      const cm = toScene.clone().multiply(camera.matrixWorld);
      const d = decompose(cm);
      head = { position: d.p, rotation: d.q };
    } else {
      // desktop: die maus bewegt die rechte hand auf einer ebene vor der maschine
      plane.constant = -p.desktop.current.depth;
      ray.setFromCamera(new Vector2(pointer.x, pointer.y), camera);
      if (ray.ray.intersectPlane(plane, hit)) {
        const grab = p.desktop.current.grab ? 1 : 0;
        const prev = frameRef.current?.right?.grab ?? 0;
        hands.right = pointerHand([hit.x, hit.y, hit.z], [0.8, 1.35, 1.5], prev + (grab - prev) * 0.35);
      }
      hands.left = { p: REST.left, q: [0, 0, 0, 1], tips: synthTips(0, 'left'), grab: 0 };
      const d = decompose(camera.matrixWorld);
      head = { position: d.p, rotation: d.q };
    }

    // greifen: bauteil folgt der hand, marken für die aufnahme
    const reg = p.registry.current;
    for (const side of ['left', 'right'] as const) {
      const h = hands[side];
      const g = grabs.current[side];
      const grabbing = (h?.grab ?? 0) > (g ? 0.4 : 0.6);
      if (h && grabbing && !g) {
        const part = nearestPart(gripPoint(h), 0.35);
        p.recorder.current.mark('grab', now, side, part ?? undefined);
        const group = part ? reg[part] : undefined;
        if (part && group) {
          const partM = new Matrix4().compose(group.position, group.quaternion, new Vector3(1, 1, 1));
          grabs.current[side] = { part, offset: grabOffset(compose(h.p, h.q), partM) };
        } else grabs.current[side] = undefined;
        if (!part) grabs.current[side] = undefined;
        touching.current[side] = 'grabbing';
      } else if (g && (!h || !grabbing)) {
        p.recorder.current.mark('release', now, side, g.part);
        grabs.current[side] = undefined;
        touching.current[side] = null;
      }
      const cur = grabs.current[side];
      if (h && cur) {
        const group = reg[cur.part];
        if (group) {
          const m = grabbedPose(compose(h.p, h.q), cur.offset);
          const d = decompose(m);
          group.position.set(...d.p);
          group.quaternion.set(...d.q);
        }
      }
      // vibration, wenn der controller eine griffstelle berührt
      const spot = h ? hotspotAt(gripPoint(h)) : null;
      const key = spot ? spot.part : null;
      if (key && touching.current[side] !== key && touching.current[side] !== 'grabbing') pulse(sources[side]);
      if (touching.current[side] !== 'grabbing') touching.current[side] = key;
    }

    // bauteile, die von der grundstellung abweichen, kommen mit ins bild
    const parts: Partial<Record<PartId, Pose>> = {};
    for (const id of PART_IDS) {
      const g = reg[id];
      if (!g) continue;
      const home = HOME_POSES[id];
      const moved = g.position.distanceTo(new Vector3(...home.position)) > 1e-3 || Math.abs(g.quaternion.w) < 0.9999;
      if (moved || lastPart.current[id]) {
        parts[id] = { position: [g.position.x, g.position.y, g.position.z], rotation: [g.quaternion.x, g.quaternion.y, g.quaternion.z, g.quaternion.w] };
      }
      lastPart.current[id] = moved;
    }
    const body: Omit<SessionFrame, 't'> = { head, left: hands.left, right: hands.right };
    if (Object.keys(parts).length) body.parts = parts;
    frameRef.current = { t: 0, ...body };
    p.recorder.current.push(body, now);
    if (p.onFrame.current && now - lastSent.current >= 33) {
      lastSent.current = now;
      p.onFrame.current({ t: 0, ...body });
    }
  });

  return session ? null : <GhostHands source={source} handScale={1} />;
}

function Panel({ p }: { p: MeisterSceneProps }) {
  const prompter = useMemo(() => labelTexture('', { width: 1024, height: 512, size: 56, bg: '#0f2b46', fg: '#ffffff', align: 'left', radius: 28 }), []);
  const status = useMemo(() => labelTexture('', { width: 512, height: 128, size: 56, bg: '#222222', fg: '#ffffff', radius: 20 }), []);
  useEffect(
    () => () => {
      prompter.dispose();
      status.dispose();
    },
    [prompter, status],
  );
  const step = p.steps[p.stepIndex];
  useEffect(() => {
    const text = step ? `${p.stepIndex + 1} / ${p.steps.length}   ${step.title}\n${step.text}` : '';
    // zeilenumbrüche werden als leerzeichen gesetzt, die beschriftung bricht selbst um
    updateLabel(prompter as CanvasTexture, text.replace('\n', '  '), { width: 1024, height: 512, size: 70, bg: '#0f2b46', fg: '#ffffff', align: 'left', radius: 28, maxRows: 7 });
  }, [step, p.stepIndex, p.steps.length, prompter]);
  useEffect(() => {
    updateLabel(status as CanvasTexture, p.recording ? `● ${p.t('demo.meister.rec')} ${p.elapsedLabel}` : p.t('demo.meister.idle'), {
      width: 512,
      height: 128,
      size: 52,
      bg: p.recording ? '#b3261e' : '#333333',
      fg: '#ffffff',
      radius: 20,
    });
  }, [p.recording, p.elapsedLabel, p.t, status]);

  const recMat = useMemo(() => new MeshBasicMaterial({ color: '#e0281b' }), []);
  const nextMat = useMemo(() => new MeshBasicMaterial({ color: '#2d6aa8' }), []);
  return (
    <group position={[-0.55, 1.45, 0.55]} rotation={[0, YAW_TO_USER, 0]}>
      <mesh position={[0, 0.55, 0]}>
        <planeGeometry args={[1.3, 0.65]} />
        <meshBasicMaterial map={prompter} toneMapped={false} />
      </mesh>
      <mesh position={[-0.25, 0.14, 0]}>
        <planeGeometry args={[0.5, 0.125]} />
        <meshBasicMaterial map={status} toneMapped={false} />
      </mesh>
      <mesh position={[-0.25, -0.12, 0]} material={recMat} onClick={p.onToggleRecord}>
        {p.recording ? <boxGeometry args={[0.18, 0.18, 0.04]} /> : <sphereGeometry args={[0.1, 16, 12]} />}
      </mesh>
      <mesh position={[0.15, -0.12, 0]} rotation={[0, 0, -Math.PI / 2]} material={nextMat} onClick={p.onNext}>
        <coneGeometry args={[0.11, 0.22, 3]} />
      </mesh>
    </group>
  );
}

// leuchtpunkte an den stellen, an denen der meister greifen soll
function HotspotMarkers() {
  const refs = useRef<Mesh[]>([]);
  useFrame((state) => {
    const k = 0.8 + 0.2 * Math.sin(state.clock.elapsedTime * 4);
    refs.current.forEach((m) => m?.scale.setScalar(k));
  });
  return (
    <>
      {HOTSPOTS.map((h, i) => (
        <mesh
          key={h.part}
          position={h.point}
          ref={(m) => {
            if (m) refs.current[i] = m;
          }}
        >
          <sphereGeometry args={[h.radius * 0.5, 12, 8]} />
          <meshBasicMaterial color="#ffd24d" transparent opacity={0.45} depthWrite={false} />
        </mesh>
      ))}
    </>
  );
}

function World({ p }: { p: MeisterSceneProps }) {
  const session = useXR((s) => s.session);
  const wrapper = useRef<Group | null>(null);
  // der meister steht im headset kurz vor dem sensor
  return (
    <>
      <group ref={wrapper} position={session ? [-0.48, 0, -0.75] : [0, 0, 0]}>
        <FactoryWorld registry={p.registry} faulted={p.faulted} quality={p.quality} lang={p.lang} hall labels={false} hallTitle={p.t('demo.hallSign')} t={p.t}>
          <HotspotMarkers />
          <Panel p={p} />
        </FactoryWorld>
        <InputRig p={p} wrapper={wrapper} />
      </group>
      <Controls />
      <DebugProbe />
    </>
  );
}

function Controls() {
  const session = useXR((s) => s.session);
  return (
    <OrbitControls makeDefault enabled={!session} enablePan={false} target={[0.4, 1.2, 0.3]} minDistance={1} maxDistance={9} mouseButtons={{ RIGHT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY }} />
  );
}

export function MeisterCanvas({ store, ...p }: MeisterSceneProps & { children?: ReactNode }) {
  const props: MeisterSceneProps = { store, ...p };
  return (
    <Canvas
      shadows={p.quality === 'high' ? 'percentage' : false}
      dpr={[1, 1.5]}
      camera={{ position: [1.4, 1.6, 2.4], fov: 55, near: 0.05, far: 80 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <color attach="background" args={['#cfd6dc']} />
      <XR store={store}>
        <World p={props} />
      </XR>
    </Canvas>
  );
}
