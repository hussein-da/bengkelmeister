import { describe, expect, it } from 'vitest';
import { HOTSPOTS, hotspotAt, nearestPart } from './anchors';
import { gripPoint, pinchAmount, pointerHand } from './handInput';
import { pinchTips, synthTips } from './hand';
import { rotate } from './math';

describe('handeingabe', () => {
  it('erkennt pinch und offene hand', () => {
    expect(pinchAmount(pinchTips(1))).toBeCloseTo(1);
    expect(pinchAmount(synthTips(0))).toBe(0);
  });

  it('zeigt mit der virtuellen hand auf das ziel', () => {
    const h = pointerHand([0.5, 1.1, 0.2], [0.5, 1.4, 1], 0);
    const tipDir = rotate(h.q, [0, 0, -1]);
    const toTarget = [0.5 - h.p[0], 1.1 - h.p[1], 0.2 - h.p[2]];
    const len = Math.hypot(...toTarget);
    expect(tipDir[0] * (toTarget[0] / len) + tipDir[1] * (toTarget[1] / len) + tipDir[2] * (toTarget[2] / len)).toBeGreaterThan(0.99);
    const g = gripPoint(h);
    expect(Math.hypot(g[0] - 0.5, g[1] - 1.1, g[2] - 0.2)).toBeLessThan(0.05);
  });

  it('findet bauteile und griffstellen in der nähe', () => {
    expect(nearestPart([0.58, 1.1, 0.15])).toBe('photo_sensor');
    expect(nearestPart([9, 9, 9])).toBeNull();
    expect(hotspotAt(HOTSPOTS[2].point)?.part).toBe('photo_sensor');
    expect(hotspotAt([5, 5, 5])).toBeNull();
  });
});
