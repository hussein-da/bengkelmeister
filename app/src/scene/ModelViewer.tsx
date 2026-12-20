import { Suspense, useRef } from 'react';
import type { ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import { Box3, PerspectiveCamera, Sphere, Vector3 } from 'three';
import type { Group } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three/examples/jsm/controls/OrbitControls.js';
import { ModelMachine } from './ModelMachine';
import type { PartRegistry } from './Machine';
import { Lights } from './Stage';

const VIEW_DIRECTION = new Vector3(0.75, 0.45, 1).normalize();

// stellt die kamera so ein, dass die ganze maschine im bild ist, sobald ihre maße feststehen (die teile laden nacheinander).
// danach gehört die kamera dem nutzer
function Fit({ children }: { children: ReactNode }) {
  const group = useRef<Group>(null);
  const { camera, controls, invalidate } = useThree();
  const last = useRef('');
  const stable = useRef(0);
  const done = useRef(false);
  useFrame(() => {
    const g = group.current;
    if (!g || done.current) return;
    const box = new Box3().setFromObject(g);
    if (box.isEmpty()) return invalidate();
    const key = [...box.min.toArray(), ...box.max.toArray()].map((n) => n.toFixed(3)).join();
    stable.current = key === last.current ? stable.current + 1 : 0;
    last.current = key;
    const sphere = box.getBoundingSphere(new Sphere());
    const fov = ((camera as PerspectiveCamera).fov * Math.PI) / 180;
    const aspect = (camera as PerspectiveCamera).aspect || 1;
    // die ganze kugel um das modell passt ins bild, auch bei langen maschinen wie der bs-1 (vorher 0,82: rechts abgeschnitten)
    const distance = sphere.radius / Math.sin(Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * aspect)) / 2);
    camera.position.copy(sphere.center).addScaledVector(VIEW_DIRECTION, distance);
    camera.near = distance / 100;
    camera.far = distance * 20;
    camera.updateProjectionMatrix();
    camera.lookAt(sphere.center);
    const orbit = controls as OrbitControlsImpl | null;
    if (orbit) {
      orbit.target.copy(sphere.center);
      orbit.minDistance = distance * 0.3;
      orbit.maxDistance = distance * 3;
      orbit.update();
    }
    if (stable.current > 15) done.current = true;
    invalidate();
  });
  return <group ref={group}>{children}</group>;
}

// freie 3D-Ansicht eines Maschinenmodells zum Drehen. Zeichnet nur bei Bedarf neu
export function ModelViewer({ modelId }: { modelId: string }) {
  const registry: PartRegistry = useRef({});
  return (
    <Canvas frameloop="demand" dpr={[1, 1.5]} camera={{ position: [2.4, 1.5, 3.1], fov: 38, near: 0.01, far: 100 }}>
      <Lights />
      <Suspense fallback={null}>
        <Fit>
          <ModelMachine modelId={modelId} registry={registry} marker={false} lockoutSpot={false} />
        </Fit>
      </Suspense>
      <ContactShadows position={[0, 0.002, 0]} scale={8} far={2} blur={2.4} opacity={0.3} resolution={256} color="#0b1324" />
      <OrbitControls makeDefault enablePan={false} />
    </Canvas>
  );
}
