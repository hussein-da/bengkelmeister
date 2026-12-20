import type { ReactNode } from 'react';
import { BS1 } from '../data/bs1';
import { BS_PART_IDS } from '../lib/types';
import type { PartId } from '../lib/types';
import { Box, Cyl } from './Machine';
import type { MachineProps } from './Machine';
import { ContentMachine } from './ContentMachine';

// bs-1: der verkleinerte scan als kulisse, greifbar sind getrennt gescannte teile.
// solange kein scan da ist (BS1.model === null), ein einfacher platzhalter aus grundformen.
// nur gltf ohne draco und meshopt (csp, siehe scripts/prepare-model.mjs)

// tisch und gehäuse ohne eigene id, nur im platzhalter
function PlaceholderBody() {
  return (
    <group>
      <Box size={[1.5, 0.05, 0.8]} pos={[-0.05, 0.775, 0.1]} color="#b9a48a" />
      {[-0.75, 0.65].flatMap((x) => [-0.25, 0.45].map((z) => <Box key={`${x}${z}`} size={[0.05, 0.75, 0.05]} pos={[x, 0.375, z]} color="#6e7b8a" />))}
      <Box size={[0.9, 0.3, 0.36]} pos={[0, 0.95, -0.02]} color="#d5dbe1" />
      <Box size={[0.9, 0.05, 0.12]} pos={[0, 1.2, 0.12]} color="#aab4c0" />
    </group>
  );
}

// grundformen je bauteil, solange es keinen scan des teils gibt
// netzstecker, zugleich als vorlage für andere maschinen
export const PlugShape = () => (
  <group>
    <Box size={[0.05, 0.035, 0.07]} color="#2f3c4a" />
    <Cyl radius={0.006} length={0.03} axis="z" pos={[-0.012, 0, -0.045]} color="#c9a227" />
    <Cyl radius={0.006} length={0.03} axis="z" pos={[0.012, 0, -0.045]} color="#c9a227" />
    <Cyl radius={0.008} length={0.3} axis="x" pos={[0.17, 0, 0.02]} color="#222a33" />
  </group>
);

const PLACEHOLDER: Partial<Record<PartId, () => ReactNode>> = {
  bs_plug: PlugShape,
  bs_cover: () => <Box size={[0.6, 0.14, 0.02]} color="#9fb3c8" />,
  bs_ptfe_belt: () => <Box size={[0.5, 0.07, 0.006]} color="#8b5a2b" />,
  bs_heater: () => <Box size={[0.2, 0.05, 0.05]} color="#c0541a" />,
  bs_cooler: () => <Box size={[0.2, 0.05, 0.05]} color="#2f6fb0" />,
  bs_conveyor: () => (
    <group>
      <Box size={[1.3, 0.03, 0.22]} color="#2b3138" />
      <Cyl radius={0.02} length={0.22} axis="z" pos={[-0.65, 0, 0]} color="#4b5563" />
      <Cyl radius={0.02} length={0.22} axis="z" pos={[0.65, 0, 0]} color="#4b5563" />
    </group>
  ),
  bs_controller: () => (
    <group>
      <Box size={[0.12, 0.1, 0.03]} color="#1f2933" />
      <Box size={[0.08, 0.03, 0.005]} pos={[0, 0.02, 0.017]} color="#d02b20" />
    </group>
  ),
};

export function BandSealer(props: MachineProps) {
  return <ContentMachine data={BS1} ids={BS_PART_IDS} placeholders={PLACEHOLDER} body={<PlaceholderBody />} {...props} />;
}
