import { BS1_ID } from '../data/bs1';
import { RA_ID } from '../data/robot';
import { LC_ID } from '../data/lc3015';
import { SG_ID } from '../data/sg4';
import { BandSealer } from './BandSealer';
import { Machine } from './Machine';
import type { MachineProps } from './Machine';
import { LaserCutter } from './LaserCutter';
import { PortableGenerator } from './PortableGenerator';
import { RoboticArm } from './RoboticArm';

// die richtige maschine zum modell einer anleitung: bs-1 und ra-6 aus importierten modellen, sonst die vm-200 aus grundformen
export function ModelMachine({ modelId, ...props }: MachineProps & { modelId: string }) {
  if (modelId === BS1_ID) return <BandSealer {...props} />;
  if (modelId === RA_ID) return <RoboticArm {...props} />;
  if (modelId === SG_ID) return <PortableGenerator {...props} />;
  if (modelId === LC_ID) return <LaserCutter {...props} />;
  return <Machine {...props} />;
}

// kleine maschinen brauchen eine nähere kamera
export const minDistanceFor = (modelId: string): number => (modelId === BS1_ID || modelId === RA_ID || modelId === SG_ID || modelId === LC_ID ? 0.25 : 0.8);
