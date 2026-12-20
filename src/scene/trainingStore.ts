import { createXRStore } from '@react-three/xr';
import type { XRStore } from '@react-three/xr';
import { emulationOption } from '../lib/questEmulation';
import { xrAssetOptions } from '../lib/xrAssets';

// vr-sitzung des trainings, gemeinsam für /training und den jury-modus /uji

// volle auflösung und kantenglättung, auch auf der quest: mit halber auflösung (frameBufferScaling 'low')
// waren tafel und maschine im headset unscharf. ?quality=low schaltet auf weniger pixel, falls es ruckelt
export const lowQuality = () => new URLSearchParams(location.search).get('quality') === 'low';
// schwache foveation: der rand des bildes wird nur wenig gröber gerechnet, die tafel steht seitlich
const FOVEATION = 0.3;

// 72 bilder je sekunde, falls das headset sie anbietet
const pick72 = (rates: ArrayLike<number>): number | false => (Array.from(rates).includes(72) ? 72 : false);

export function createTrainingStore(): XRStore {
  return createXRStore({
    emulate: emulationOption(),
    ...xrAssetOptions(),
    foveation: lowQuality() ? 1 : FOVEATION,
    frameRate: pick72,
    // standardauflösung des browsers: mit 1,5-fach ruckelte es. scharf bleibt die tafel trotzdem, sie ist eine eigene ebene
    ...(lowQuality() ? { frameBufferScaling: 'low' as const } : {}),
    // eigener strahl mit markierung (TrainingAids), deshalb ohne die zeiger der bibliothek. modelle der controller und hände bleiben
    controller: { rayPointer: false, grabPointer: false, teleportPointer: false },
    hand: { rayPointer: false, grabPointer: false, touchPointer: false, teleportPointer: false },
  });
}
