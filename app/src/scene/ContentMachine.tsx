import { Suspense, useMemo } from 'react';
import type { ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import type { Object3D } from 'three';
import { withBase } from '../router';
import type { PartId, Vec3 } from '../lib/types';
import { Marker, Part } from './Machine';
import type { MachineProps } from './Machine';

// maschinen aus importierten inhalten (scripts/import-content.mjs): eine feste kulisse und getrennte, bewegliche bauteile.
// teile ohne glb-datei (zum beispiel der netzstecker) zeichnet die szene aus grundformen.
// nur gltf ohne draco und meshopt (csp, siehe scripts/prepare-model.mjs)

export interface ContentMachineData {
  model: { src: string; parts: Partial<Record<PartId, string>> } | null;
  backdrop: { position: Vec3; rotationY: number; scale: number };
  lockout: { plugTarget: Vec3 };
}

const url = (src: string) => withBase(`/${src}`);

function Backdrop({ src, backdrop }: { src: string; backdrop: ContentMachineData['backdrop'] }) {
  const { scene } = useGLTF(url(src), false, false);
  // eigene kopie, damit mehrere szenen dieselbe datei zeigen können
  const copy = useMemo(() => scene.clone(true), [scene]);
  return <primitive object={copy} position={backdrop.position} rotation={[0, backdrop.rotationY, 0]} scale={backdrop.scale} />;
}

function GlbPart({ src }: { src: string }) {
  const { scene } = useGLTF(url(src), false, false);
  const copy = useMemo(() => scene.clone(true) as Object3D, [scene]);
  return <primitive object={copy} />;
}

export function ContentMachine({
  data,
  ids,
  placeholders,
  body,
  registry,
  highlight,
  highlightColor,
  selected,
  marker = true,
  lockoutSpot = true,
  onPartPointerDown,
  onSelect,
}: MachineProps & {
  data: ContentMachineData;
  ids: readonly PartId[];
  placeholders: Partial<Record<PartId, () => ReactNode>>;
  // kulisse, solange die datei lädt oder fehlt
  body: ReactNode;
}) {
  const common = { registry, highlight, highlightColor, selected, onPointerDown: onPartPointerDown, onSelect };
  const model = data.model;
  const plug = data.lockout.plugTarget;
  return (
    <group>
      {model ? (
        <Suspense fallback={body}>
          <Backdrop src={model.src} backdrop={data.backdrop} />
        </Suspense>
      ) : (
        body
      )}
      {/* markierter platz für den gezogenen stecker (lockout) */}
      {lockoutSpot && (
        <mesh position={[plug[0], plug[1] - 0.028, plug[2]]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.05, 0.07, 24]} />
          <meshBasicMaterial color="#c0261e" />
        </mesh>
      )}
      {ids.map((id) => {
        const src = model?.parts[id];
        const Shape = placeholders[id];
        if (!src && !Shape) return null;
        return (
          <Part key={id} id={id} {...common}>
            {src ? (
              <Suspense fallback={Shape ? <Shape /> : null}>
                <GlbPart src={src} />
              </Suspense>
            ) : Shape ? (
              <Shape />
            ) : null}
          </Part>
        );
      })}
      {marker && highlight && <Marker registry={registry} part={highlight} scale={0.45} />}
    </group>
  );
}
