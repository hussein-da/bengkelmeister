import { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls, useProgress } from '@react-three/drei';
import { Vector3 } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three/examples/jsm/controls/OrbitControls.js';
import { HOME_POSES } from '../data/parts';
import { poseAt } from '../lib/instruction';
import type { CameraPose, Instruction } from '../lib/instruction';
import type { PartId, Pose } from '../lib/types';
import { ModelMachine, minDistanceFor } from './ModelMachine';
import { RoomLight } from './RoomLight';
import type { PartRegistry } from './Machine';

// licht für alle maschinenszenen: raumumgebung für reflexe, dazu weiches grundlicht und ein hauptlicht von vorne oben
export function Lights({ env = true }: { env?: boolean }) {
  return (
    <>
      {env && <RoomLight intensity={0.55} />}
      <ambientLight intensity={env ? 0.6 : 1.1} />
      <hemisphereLight args={['#ffffff', '#8a97a5', env ? 0.45 : 0.6]} />
      <directionalLight position={[3, 5, 4]} intensity={env ? 1.4 : 1.6} />
    </>
  );
}

// weicher schatten unter der maschine: sie steht auf dem boden statt zu schweben. wird nur bei bedarf neu gezeichnet
function GroundShadow() {
  return <ContactShadows position={[0, 0.002, 0]} scale={4} far={1.6} blur={2.4} opacity={0.38} resolution={256} color="#0b1324" />;
}

// setzt die posen aller bauteile direkt auf die three.js-objekte
export function applyPoses(registry: PartRegistry, poses: Partial<Record<PartId, Pose>>): void {
  for (const [id, pose] of Object.entries(poses) as [PartId, Pose][]) {
    const g = registry.current[id];
    if (!g) continue;
    g.position.set(...pose.position);
    g.quaternion.set(...pose.rotation);
  }
}

interface PlayerProps {
  instruction: Instruction;
  stepIndex: number;
  playToken: number;
  registry: PartRegistry;
}

// spielt die aufgezeichneten bewegungen eines schritts ab
function StepPlayer({ instruction, stepIndex, playToken, registry }: PlayerProps) {
  const invalidate = useThree((s) => s.invalidate);
  const start = useRef(0);
  const running = useRef(false);

  useEffect(() => {
    start.current = performance.now();
    running.current = true;
    applyPoses(registry, poseAt(instruction, stepIndex, 0, HOME_POSES));
    invalidate();
  }, [instruction, stepIndex, playToken, registry, invalidate]);

  useFrame((state) => {
    if (!running.current) return;
    const t = performance.now() - start.current;
    const step = instruction.steps[stepIndex];
    applyPoses(registry, poseAt(instruction, stepIndex, t, HOME_POSES));
    if (t < (step?.durationMs ?? 0)) state.invalidate();
    else running.current = false;
  });
  return null;
}

interface RigProps {
  pose: CameraPose;
  token?: number;
}

// kamerafahrt zum bauteil des aktuellen schritts
export function CameraRig({ pose, token = 0 }: RigProps) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  const invalidate = useThree((s) => s.invalidate);
  const flight = useRef<{ t0: number; from: Vector3; fromT: Vector3; to: Vector3; toT: Vector3 } | null>(null);
  const first = useRef(true);

  useEffect(() => {
    if (!controls) return;
    const to = new Vector3(...pose.position);
    const toT = new Vector3(...pose.target);
    if (first.current) {
      first.current = false;
      camera.position.copy(to);
      controls.target.copy(toT);
      controls.update();
      invalidate();
      return;
    }
    // reduzierte bewegung: die kamera springt statt zu fahren
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      camera.position.copy(to);
      controls.target.copy(toT);
      controls.update();
      invalidate();
      return;
    }
    flight.current = {
      t0: performance.now(),
      from: camera.position.clone(),
      fromT: controls.target.clone(),
      to,
      toT,
    };
    invalidate();
    // nutzer greift ein: fahrt abbrechen
    const stop = () => {
      flight.current = null;
    };
    controls.addEventListener('start', stop);
    return () => controls.removeEventListener('start', stop);
  }, [pose, token, controls, camera, invalidate]);

  useFrame((state) => {
    const f = flight.current;
    if (!f || !controls) return;
    const p = Math.min(1, (performance.now() - f.t0) / 1000);
    const k = p * p * (3 - 2 * p);
    camera.position.lerpVectors(f.from, f.to, k);
    controls.target.lerpVectors(f.fromT, f.toT, k);
    controls.update();
    if (p < 1) state.invalidate();
    else flight.current = null;
  });
  return null;
}

interface GuideSceneProps {
  instruction: Instruction;
  stepIndex: number;
  playToken: number;
}

export function GuideScene({ instruction, stepIndex, playToken }: GuideSceneProps) {
  const registry: PartRegistry = useRef({});
  const step = instruction.steps[stepIndex];
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 1.5]}
      camera={{ position: step.camera.position, fov: 45, near: 0.1, far: 50 }}
      gl={{ antialias: true, powerPreference: 'low-power' }}
    >
      <Lights />
      <GroundShadow />
      <ModelMachine modelId={instruction.machineId} registry={registry} highlight={step.part} />
      <StepPlayer instruction={instruction} stepIndex={stepIndex} playToken={playToken} registry={registry} />
      <OrbitControls makeDefault enablePan={false} enableDamping dampingFactor={0.12} minDistance={minDistanceFor(instruction.machineId)} maxDistance={8} />
      <CameraRig pose={step.camera} />
    </Canvas>
  );
}

// ladestand der modelldateien, außerhalb der leinwand. bis alles da ist, zeigt die szene die ersatzform aus grundkörpern:
// der hinweis sagt, dass das echte modell noch kommt (bei langsamem netz bis zu einer halben minute, docs/3d-messung.md)
export function useModelLoading(): boolean {
  const { active, total } = useProgress();
  return active && total > 0;
}
