import { createContext, useContext, useLayoutEffect, useRef } from 'react';
import type { MutableRefObject, ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import { Edges } from '@react-three/drei';
import { Box3, Group, Vector3 } from 'three';
import { HOME_POSES } from '../data/parts';
import type { PartId } from '../lib/types';

// wenige polygone, keine schatten, keine externen modelle: läuft auch auf mittelklasse-handys
export type PartRegistry = MutableRefObject<Partial<Record<PartId, Group>>>;

const HIGHLIGHT = '#ff8a00';
const SEGMENTS = 18;

interface PartCtx {
  id: PartId;
  highlighted: boolean;
  color: string;
}
const PartContext = createContext<PartCtx>({ id: 'cabinet', highlighted: false, color: HIGHLIGHT });

interface MatProps {
  color: string;
  opacity?: number;
}

// material, das sich beim hervorheben orange aufhellt
export function Mat({ color, opacity = 1 }: MatProps) {
  const { highlighted, color: highlight } = useContext(PartContext);
  const transparent = opacity < 1;
  return (
    <meshStandardMaterial
      color={highlighted ? highlight : color}
      emissive={highlighted ? highlight : '#000000'}
      emissiveIntensity={highlighted ? 0.55 : 0}
      roughness={0.6}
      metalness={0.2}
      transparent={transparent}
      opacity={highlighted && transparent ? Math.min(1, opacity + 0.3) : opacity}
      depthWrite={!transparent}
    />
  );
}

interface PartProps {
  id: PartId;
  registry: PartRegistry;
  highlight?: PartId | null;
  highlightColor?: string;
  selected?: PartId | null;
  onPointerDown?: (id: PartId, e: ThreeEvent<PointerEvent>) => void;
  onSelect?: (id: PartId, e: ThreeEvent<MouseEvent>) => void;
  children: ReactNode;
}

export function Part({ id, registry, highlight, highlightColor = HIGHLIGHT, selected, onPointerDown, onSelect, children }: PartProps) {
  const ref = useRef<Group>(null);
  useLayoutEffect(() => {
    const reg = registry.current;
    const group = ref.current!;
    reg[id] = group;
    return () => {
      // nur den eigenen eintrag entfernen, ein neuer baum kann ihn schon ersetzt haben
      if (reg[id] === group) delete reg[id];
    };
  }, [id, registry]);
  const home = HOME_POSES[id];
  return (
    <PartContext.Provider value={{ id, highlighted: highlight === id || selected === id, color: highlightColor }}>
      <group
        ref={ref}
        name={id}
        position={home.position}
        quaternion={home.rotation}
        onPointerDown={
          onPointerDown
            ? (e) => {
                e.stopPropagation();
                onPointerDown(id, e);
              }
            : undefined
        }
        onClick={
          onSelect
            ? (e) => {
                e.stopPropagation();
                onSelect(id, e);
              }
            : undefined
        }
      >
        {children}
      </group>
    </PartContext.Provider>
  );
}

type Vec = [number, number, number];

export function Box({ size, pos, color, opacity }: { size: Vec; pos?: Vec; color: string; opacity?: number }) {
  return (
    <mesh position={pos}>
      <boxGeometry args={size} />
      <Mat color={color} opacity={opacity} />
    </mesh>
  );
}

// zylinder mit achse entlang z (axis z) oder x
export function Cyl({
  radius,
  length,
  pos,
  color,
  axis = 'y',
}: {
  radius: number;
  length: number;
  pos?: Vec;
  color: string;
  axis?: 'x' | 'y' | 'z';
}) {
  const rotation: Vec = axis === 'z' ? [Math.PI / 2, 0, 0] : axis === 'x' ? [0, 0, Math.PI / 2] : [0, 0, 0];
  return (
    <mesh position={pos} rotation={rotation}>
      <cylinderGeometry args={[radius, radius, length, SEGMENTS]} />
      <Mat color={color} />
    </mesh>
  );
}

// pfeil über dem hervorgehobenen bauteil, folgt dem bauteil
// pfeil über dem markierten bauteil. scale: kleinere maschinen werden näher gezeigt, der pfeil darf sie nicht verdecken
export function Marker({ registry, part, scale = 1 }: { registry: PartRegistry; part: PartId; scale?: number }) {
  const ref = useRef<Group>(null);
  const box = useRef(new Box3());
  const center = useRef(new Vector3());
  useFrame(() => {
    const g = registry.current[part];
    if (!g || !ref.current) return;
    box.current.setFromObject(g);
    box.current.getCenter(center.current);
    ref.current.position.set(center.current.x, box.current.max.y + 0.2 * scale, center.current.z);
  });
  return (
    <group ref={ref} scale={scale}>
      <mesh rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.08, 0.2, 12]} />
        <meshBasicMaterial color={HIGHLIGHT} />
      </mesh>
      <mesh position={[0, 0.17, 0]}>
        <cylinderGeometry args={[0.025, 0.025, 0.16, 8]} />
        <meshBasicMaterial color={HIGHLIGHT} />
      </mesh>
    </group>
  );
}

export interface MachineProps {
  registry: PartRegistry;
  highlight?: PartId | null;
  selected?: PartId | null;
  // farbe der markierung, im training grün nach einem gelösten schritt
  highlightColor?: string;
  marker?: boolean;
  // roter ring am ablageplatz des steckers (lockout), nur die anleitung braucht ihn
  lockoutSpot?: boolean;
  onPartPointerDown?: (id: PartId, e: ThreeEvent<PointerEvent>) => void;
  onSelect?: (id: PartId, e: ThreeEvent<MouseEvent>) => void;
}

// fiktive schlauchbeutelmaschine vm-200 aus einfachen grundformen
export function Machine({ registry, highlight, highlightColor, selected, marker = true, onPartPointerDown, onSelect }: MachineProps) {
  const common = { registry, highlight, highlightColor, selected, onPointerDown: onPartPointerDown, onSelect };
  const neutral: PartCtx = { id: 'cabinet', highlighted: false, color: HIGHLIGHT };
  return (
    <group>
      {/* feste teile ohne eigene id */}
      <PartContext.Provider value={neutral}>
        <Box size={[3.9, 0.12, 1.1]} pos={[0.45, 0.06, 0]} color="#6e7b8a" />
        <Box size={[0.9, 2.5, 0.4]} pos={[0.3, 1.37, -0.3]} color="#aab4c0" />
        <Box size={[0.2, 0.1, 0.2]} pos={[0.3, 1.45, -0.05]} color="#8793a0" />
        <Cyl radius={0.08} length={0.83} pos={[0.3, 1.035, 0.1]} color="#d5dbe1" />
        {/* halter des messers */}
        <Box size={[0.34, 0.06, 0.14]} pos={[0.3, 0.41, 0.06]} color="#8793a0" />
      </PartContext.Provider>

      <Part id="foil_roll" {...common}>
        <group name="spin">
          <Cyl radius={0.3} length={0.28} axis="z" color="#e3e7ec" />
          <Cyl radius={0.1} length={0.32} axis="z" color="#3c4a5a" />
          <Box size={[0.46, 0.05, 0.02]} pos={[0, 0.16, 0.15]} color="#2f6fb0" />
        </group>
        <Cyl radius={0.04} length={0.3} axis="z" pos={[0, 0, -0.2]} color="#5b6573" />
      </Part>

      <Part id="conveyor" {...common}>
        <Box size={[1.6, 0.05, 0.34]} color="#2b3138" />
        <Box size={[1.6, 0.08, 0.03]} pos={[0, 0.02, 0.185]} color="#8793a0" />
        <Box size={[1.6, 0.08, 0.03]} pos={[0, 0.02, -0.185]} color="#8793a0" />
        <Box size={[0.05, 0.26, 0.3]} pos={[-0.7, -0.15, 0]} color="#6e7b8a" />
        <Box size={[0.05, 0.26, 0.3]} pos={[0.7, -0.15, 0]} color="#6e7b8a" />
        <Cyl radius={0.045} length={0.34} axis="z" pos={[-0.8, 0, 0]} color="#4b5563" />
        <Cyl radius={0.045} length={0.34} axis="z" pos={[0.8, 0, 0]} color="#4b5563" />
      </Part>

      <Part id="sealing_jaws" {...common}>
        <group name="jawA">
          <Box size={[0.34, 0.14, 0.1]} pos={[0, 0, 0.11]} color="#5b6573" />
          <Box size={[0.34, 0.03, 0.012]} pos={[0, 0, 0.056]} color="#c0541a" />
        </group>
        <group name="jawB">
          <Box size={[0.34, 0.14, 0.1]} pos={[0, 0, -0.11]} color="#5b6573" />
          <Box size={[0.34, 0.03, 0.012]} pos={[0, 0, -0.056]} color="#c0541a" />
        </group>
      </Part>

      <Part id="heating_element" {...common}>
        <Cyl radius={0.03} length={0.44} axis="x" color="#b4562a" />
        <Cyl radius={0.04} length={0.04} axis="x" pos={[-0.22, 0, 0]} color="#3c4a5a" />
      </Part>

      <Part id="knife" {...common}>
        <Box size={[0.28, 0.1, 0.015]} color="#d5dbe1" />
        <Cyl radius={0.018} length={0.03} axis="z" pos={[-0.09, 0.02, 0.015]} color="#3c4a5a" />
        <Cyl radius={0.018} length={0.03} axis="z" pos={[0.09, 0.02, 0.015]} color="#3c4a5a" />
      </Part>

      <Part id="knife_cover" {...common}>
        <Box size={[0.34, 0.18, 0.02]} color="#e0b400" />
        <Box size={[0.1, 0.03, 0.04]} pos={[0, 0.02, 0.03]} color="#2f3c4a" />
      </Part>

      <Part id="photo_sensor" {...common}>
        <Box size={[0.12, 0.12, 0.06]} pos={[0.04, 0, -0.06]} color="#6d7a89" />
        <Box size={[0.1, 0.08, 0.08]} color="#1f4e79" />
        <Cyl radius={0.028} length={0.03} axis="x" pos={[-0.065, 0, 0]} color="#b8e0ff" />
        <Box size={[0.015, 0.3, 0.015]} pos={[0.08, 0.15, 0]} color="#222a33" />
      </Part>

      <Part id="cabinet" {...common}>
        <Box size={[0.6, 1.3, 0.5]} color="#cfd5db" />
        <Box size={[0.5, 1.2, 0.02]} pos={[0, 0, 0.255]} color="#bcc4cc" />
        <Cyl radius={0.05} length={0.04} axis="z" pos={[0.12, 0.25, 0.285]} color="#ffd400" />
        <Cyl radius={0.035} length={0.04} axis="z" pos={[-0.1, 0.25, 0.285]} color="#c0261e" />
      </Part>

      {/* haube zuletzt, weil sie durchsichtig ist */}
      <Part id="guard" {...common}>
        <mesh position={[0, -0.475, 0.275]}>
          <boxGeometry args={[0.85, 0.95, 0.55]} />
          <Mat color="#9fc6e8" opacity={0.22} />
          <Edges color="#2f5d85" />
        </mesh>
        <Box size={[0.85, 0.04, 0.04]} color="#2f3c4a" />
        <Box size={[0.25, 0.04, 0.04]} pos={[0, -0.12, 0.575]} color="#2f3c4a" />
      </Part>

      {marker && highlight && <Marker registry={registry} part={highlight} />}
    </group>
  );
}
