import { describe, expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import { ROOM } from '../lib/uji';
import { ROOM_R, mergeParts, workshopParts } from './workshopParts';

describe('jury-werkstatt: feste teile', () => {
  const parts = workshopParts();

  it('fasst alles zu zwei meshes zusammen (ruhige bildrate im headset)', () => {
    const solid = mergeParts(parts.filter((p) => !p.glow));
    const glow = mergeParts(parts.filter((p) => p.glow));
    expect(solid).not.toBeNull();
    expect(glow).not.toBeNull();
    // jede ecke hat eine farbe
    expect(solid!.getAttribute('color').count).toBe(solid!.getAttribute('position').count);
    expect(mergeParts([])).toBeNull();
  });

  it('steht nur in der halle und am rand, nicht im laufweg vor der maschine', () => {
    expect(ROOM_R).toBe(ROOM.half);
    const geo = mergeParts(parts)!;
    geo.computeBoundingBox();
    const b = geo.boundingBox!;
    // innerhalb der wände und unter der decke (4,5 m)
    expect(b.min.x).toBeGreaterThanOrEqual(-ROOM_R - 0.01);
    expect(b.max.x).toBeLessThanOrEqual(ROOM_R + 0.01);
    expect(b.min.z).toBeGreaterThanOrEqual(-ROOM_R - 0.01);
    expect(b.max.z).toBeLessThanOrEqual(ROOM_R + 0.01);
    expect(b.max.y).toBeLessThanOrEqual(4.51);
    // die mitte der halle (maschine und standplatz, 7 × 7 m) bleibt bis 2 m höhe frei; darüber hängen nur kranbahn und lampen
    const middle = new Box3(new Vector3(-3.5, 0, -3.5), new Vector3(3.5, 2, 3.5));
    for (const p of parts) {
      const one = mergeParts([p])!;
      one.computeBoundingBox();
      expect(one.boundingBox!.intersectsBox(middle), `${p.shape} bei ${p.pos.join(', ')}`).toBe(false);
    }
  });
});
