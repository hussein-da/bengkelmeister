import type { ReactNode } from 'react';
import { RA } from '../data/robot';
import { RA_PART_IDS } from '../lib/types';
import type { PartId } from '../lib/types';
import { PlugShape } from './BandSealer';
import { Box, Cyl } from './Machine';
import type { MachineProps } from './Machine';
import { ContentMachine } from './ContentMachine';

// ra-6: sockel als feste kulisse, alle gelenke und der greifer sind eigene teile.
// nur der netzstecker der steuerung ist nicht im modell und kommt aus grundformen.

// kulisse, solange die datei lädt
function PlaceholderBody() {
  return <Cyl radius={0.13} length={0.2} axis="y" pos={[-0.41, 0.1, -0.09]} color="#2b3138" />;
}

const PLACEHOLDER: Partial<Record<PartId, () => ReactNode>> = { ra_plug: PlugShape };

// steuerschrank neben dem sockel: dort steckt der netzstecker (lockout in schritt 1). nur grundformen, kein echtes gerät
function Controller() {
  return (
    <group>
      <Box size={[0.34, 0.6, 0.3]} pos={[-0.74, 0.3, 0.1]} color="#d5dbe2" />
      {/* türfuge, bedienfeld, not-halt */}
      <Box size={[0.004, 0.5, 0.002]} pos={[-0.74, 0.33, 0.251]} color="#9aa4b0" />
      <Box size={[0.12, 0.08, 0.004]} pos={[-0.8, 0.48, 0.252]} color="#1f2a36" />
      <Cyl radius={0.022} length={0.02} axis="z" pos={[-0.65, 0.48, 0.26]} color="#c0261e" />
      <Box size={[0.06, 0.004, 0.06]} pos={[-0.65, 0.48, 0.251]} color="#f2c200" />
      {/* steckdose für den netzstecker */}
      <Box size={[0.08, 0.07, 0.012]} pos={[-0.62, 0.05, 0.256]} color="#3a4552" />
    </group>
  );
}

export function RoboticArm(props: MachineProps) {
  return (
    <group>
      <ContentMachine data={RA} ids={RA_PART_IDS} placeholders={PLACEHOLDER} body={<PlaceholderBody />} {...props} />
      <Controller />
    </group>
  );
}
