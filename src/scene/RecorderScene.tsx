import { useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { XR, useXR } from '@react-three/xr';
import type { XRStore } from '@react-three/xr';
import { Object3D, Plane, Quaternion, Vector3 } from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import type { OrbitControls as OrbitControlsImpl } from 'three/examples/jsm/controls/OrbitControls.js';
import { HOME_POSES } from '../data/parts';
import { poseAt } from '../lib/instruction';
import type { CameraPose, Instruction, Transform } from '../lib/instruction';
import { PALETTE } from '../lib/palette';
import { VM_PART_IDS as PART_IDS } from '../lib/types';
import type { PartId, Pose } from '../lib/types';
import { Controls, MouseDrag, VrGrab, XRWrapper } from './Grab';
import type { Drag } from './Grab';
import { Machine } from './Machine';
import type { PartRegistry } from './Machine';
import { Lights, applyPoses } from './Stage';

// ---- aufnahme: proben der bauteilposen während eine aufnahme läuft ----

export interface RecState {
  active: boolean;
  t0: number;
  samples: Transform[];
  last: Partial<Record<PartId, Pose>>;
  lastT: Partial<Record<PartId, number>>;
  started: Partial<Record<PartId, boolean>>;
}

export const newRecState = (): RecState => ({
  active: false,
  t0: 0,
  samples: [],
  last: {},
  lastT: {},
  started: {},
});

const SAMPLE_GAP_MS = 50;
const EPS = 1e-4;

export function readPoses(registry: PartRegistry): Partial<Record<PartId, Pose>> {
  const out: Partial<Record<PartId, Pose>> = {};
  for (const id of PART_IDS) {
    const g = registry.current[id];
    if (g) {
      out[id] = {
        position: [g.position.x, g.position.y, g.position.z],
        rotation: [g.quaternion.x, g.quaternion.y, g.quaternion.z, g.quaternion.w],
      };
    }
  }
  return out;
}

const samePose = (a: Pose, b: Pose) =>
  a.position.every((v, i) => Math.abs(v - b.position[i]) < EPS) &&
  a.rotation.every((v, i) => Math.abs(v - b.rotation[i]) < EPS);

export function startRecording(rec: RecState, registry: PartRegistry): void {
  rec.active = true;
  rec.t0 = performance.now();
  rec.samples = [];
  rec.last = readPoses(registry);
  rec.lastT = {};
  rec.started = {};
}

// legt für veränderte bauteile eine probe an, force ignoriert den mindestabstand
export function sampleRecording(rec: RecState, registry: PartRegistry, force = false): void {
  if (!rec.active) return;
  const now = performance.now() - rec.t0;
  const poses = readPoses(registry);
  for (const id of PART_IDS) {
    const pose = poses[id];
    const prev = rec.last[id];
    if (!pose || !prev || samePose(pose, prev)) continue;
    if (!force && now - (rec.lastT[id] ?? -1e9) < SAMPLE_GAP_MS) continue;
    if (!rec.started[id]) {
      // ausgangspose als erstes schlüsselbild, damit die wiedergabe sauber anfängt
      rec.samples.push({ t: 0, part: id, position: prev.position, rotation: prev.rotation });
      rec.started[id] = true;
    }
    rec.samples.push({ t: Math.round(now), part: id, position: pose.position, rotation: pose.rotation });
    rec.last[id] = pose;
    rec.lastT[id] = now;
  }
}

export function stopRecording(rec: RecState, registry: PartRegistry): { samples: Transform[]; durationMs: number } {
  sampleRecording(rec, registry, true);
  rec.active = false;
  const durationMs = Math.round(performance.now() - rec.t0);
  return { samples: rec.samples, durationMs };
}

// ---- schnittstelle zur oberfläche ----

export interface SceneApi {
  rotate: (part: PartId, deg: number) => void;
  applyPoses: (poses: Partial<Record<PartId, Pose>>) => void;
  getCamera: () => CameraPose;
  setCamera: (pose: CameraPose) => void;
}

function Sampler({ rec, registry }: { rec: MutableRefObject<RecState>; registry: PartRegistry }) {
  useFrame(() => sampleRecording(rec.current, registry));
  return null;
}

function Api({ apiRef, registry }: { apiRef: MutableRefObject<SceneApi | null>; registry: PartRegistry }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  useEffect(() => {
    apiRef.current = {
      rotate: (part, deg) => {
        const g = registry.current[part];
        if (!g) return;
        const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (deg * Math.PI) / 180);
        g.quaternion.premultiply(q);
      },
      applyPoses: (poses) => applyPoses(registry, poses),
      getCamera: () => ({
        position: camera.position.toArray() as [number, number, number],
        target: (controls?.target.toArray() ?? [0.5, 1.1, 0.1]) as [number, number, number],
      }),
      setCamera: (pose) => {
        camera.position.set(...pose.position);
        controls?.target.set(...pose.target);
        controls?.update();
      },
    };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef, registry, camera, controls]);
  return null;
}

// abspielen einer aufgenommenen bewegung, nur auf ausdrücklichen knopfdruck
function TakePlayer({
  draft,
  stepIndex,
  token,
  registry,
}: {
  draft: MutableRefObject<Instruction>;
  stepIndex: number;
  token: number;
  registry: PartRegistry;
}) {
  const start = useRef(0);
  const running = useRef(false);
  useEffect(() => {
    if (token === 0) return;
    start.current = performance.now();
    running.current = true;
  }, [token]);
  useFrame(() => {
    if (!running.current) return;
    const t = performance.now() - start.current;
    const ins = draft.current;
    applyPoses(registry, poseAt(ins, stepIndex, t, HOME_POSES));
    if (t > (ins.steps[stepIndex]?.durationMs ?? 0)) running.current = false;
  });
  return null;
}

// große schaltflächen im raum für aufnahme und nächsten schritt, bedienbar per strahl oder pinch
function VrPanel({
  recording,
  onToggleRecord,
  onNext,
}: {
  recording: boolean;
  onToggleRecord: () => void;
  onNext: () => void;
}) {
  const session = useXR((s) => s.session);
  if (!session) return null;
  return (
    <group position={[-0.8, 1.2, -1]}>
      <mesh onClick={onToggleRecord}>
        {recording ? <boxGeometry args={[0.2, 0.2, 0.06]} /> : <sphereGeometry args={[0.11, 16, 12]} />}
        <meshStandardMaterial color={PALETTE.ink} emissive={recording ? PALETTE.brand : PALETTE.ink} />
      </mesh>
      <mesh position={[0, -0.3, 0]} rotation={[0, 0, -Math.PI / 2]} onClick={onNext}>
        <coneGeometry args={[0.11, 0.22, 3]} />
        <meshStandardMaterial color={PALETTE.brand} />
      </mesh>
    </group>
  );
}

interface RecorderCanvasProps {
  store: XRStore;
  registry: PartRegistry;
  rec: MutableRefObject<RecState>;
  apiRef: MutableRefObject<SceneApi | null>;
  draft: MutableRefObject<Instruction>;
  stepIndex: number;
  playToken: number;
  highlight: PartId | null;
  recording: boolean;
  onSelectPart: (id: PartId) => void;
  onToggleRecord: () => void;
  onNext: () => void;
}

function RecorderScene(p: Omit<RecorderCanvasProps, 'store'>) {
  const dragRef = useRef<Drag | null>(null);
  const wrapper = useRef<Object3D | null>(null);
  const get = useThree((s) => s.get);
  const session = useXR((s) => s.session);

  // im desktop-modus beginnt ein zug an der maus, die orbit-steuerung pausiert dabei
  const onPartPointerDown = (id: PartId, e: ThreeEvent<PointerEvent>) => {
    p.onSelectPart(id);
    const g = p.registry.current[id];
    if (!g || session) return;
    const normal = e.camera.getWorldDirection(new Vector3()).negate();
    const plane = new Plane().setFromNormalAndCoplanarPoint(normal, e.point);
    dragRef.current = { id, plane, offset: g.position.clone().sub(e.point), x: e.nativeEvent.clientX, y: e.nativeEvent.clientY };
    const controls = get().controls as OrbitControlsImpl | null;
    if (controls) controls.enabled = false;
  };

  return (
    <>
      <Lights />
      {/* im headset steht die maschine verkleinert vor dem nutzer */}
      <XRWrapper wrapper={wrapper} position={[0, 0, -2.4]} scale={0.55}>
        <Machine registry={p.registry} highlight={p.highlight} onPartPointerDown={onPartPointerDown} marker={false} />
      </XRWrapper>
      <Controls />
      <Sampler rec={p.rec} registry={p.registry} />
      <Api apiRef={p.apiRef} registry={p.registry} />
      <TakePlayer draft={p.draft} stepIndex={p.stepIndex} token={p.playToken} registry={p.registry} />
      <MouseDrag bodies={() => p.registry.current} dragRef={dragRef} />
      <VrGrab bodies={() => p.registry.current} wrapper={wrapper} />
      <VrPanel recording={p.recording} onToggleRecord={p.onToggleRecord} onNext={p.onNext} />
    </>
  );
}

export function RecorderCanvas({ store, ...p }: RecorderCanvasProps) {
  return (
    <Canvas
      frameloop="always"
      dpr={[1, 1.5]}
      camera={{ position: [3.4, 2.6, 4.4], fov: 45, near: 0.1, far: 60 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <XR store={store}>
        <RecorderScene {...p} />
      </XR>
    </Canvas>
  );
}
