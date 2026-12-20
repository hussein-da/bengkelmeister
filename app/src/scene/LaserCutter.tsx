import type { ReactNode } from 'react';
import { LC } from '../data/lc3015';
import { LC_PART_IDS } from '../lib/types';
import type { PartId } from '../lib/types';
import { PlugShape } from './BandSealer';
import { Box } from './Machine';
import type { MachineProps } from './Machine';
import { ContentMachine } from './ContentMachine';

// lc-3015: gehäuse, dach und schneidtisch als feste kulisse, türen, portal, lamelle, schaltschrank und bedienpult sind eigene teile.
// nur der netzstecker ist nicht im modell und kommt aus grundformen.

// kulisse, solange die datei lädt
function PlaceholderBody() {
  return <Box size={[3.3, 1, 1.2]} pos={[0, 0.5, 0]} color="#2a2d31" />;
}

const PLACEHOLDER: Partial<Record<PartId, () => ReactNode>> = { lc_plug: PlugShape };

export function LaserCutter(props: MachineProps) {
  return <ContentMachine data={LC} ids={LC_PART_IDS} placeholders={PLACEHOLDER} body={<PlaceholderBody />} {...props} />;
}
