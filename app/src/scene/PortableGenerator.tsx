import type { ReactNode } from 'react';
import { SG } from '../data/sg4';
import { SG_PART_IDS } from '../lib/types';
import type { PartId } from '../lib/types';
import { PlugShape } from './BandSealer';
import { Box } from './Machine';
import type { MachineProps } from './Machine';
import { ContentMachine } from './ContentMachine';

// sg-4000: gehäuse und rahmen als feste kulisse, batterie, kabel, gurt, abdeckung, bedienfeld und seilzugstarter sind eigene teile.
// nur der stecker des verbrauchers ist nicht im modell und kommt aus grundformen.

// kulisse, solange die datei lädt
function PlaceholderBody() {
  return <Box size={[1.6, 0.9, 1]} pos={[0, 0.5, 0]} color="#e0a31a" />;
}

const PLACEHOLDER: Partial<Record<PartId, () => ReactNode>> = { sg_plug: PlugShape };

export function PortableGenerator(props: MachineProps) {
  return <ContentMachine data={SG} ids={SG_PART_IDS} placeholders={PLACEHOLDER} body={<PlaceholderBody />} {...props} />;
}
