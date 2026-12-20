import { useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { CAMERA_OVERVIEW } from '../data/parts';
import { Machine } from './Machine';
import type { PartRegistry } from './Machine';
import { Lights } from './Stage';

// vorschau nach dem simulierten upload, zeigt immer die vm-200
export function ModelPreview() {
  const registry: PartRegistry = useRef({});
  return (
    <Canvas frameloop="demand" dpr={[1, 1.5]} camera={{ position: CAMERA_OVERVIEW.position, fov: 45, near: 0.1, far: 50 }}>
      <Lights />
      <Machine registry={registry} marker={false} />
      <OrbitControls makeDefault enablePan={false} target={CAMERA_OVERVIEW.target} minDistance={1.5} maxDistance={8} />
    </Canvas>
  );
}
