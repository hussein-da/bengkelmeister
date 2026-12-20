import { describe, expect, it } from 'vitest';
import { deviceQuaternion } from './orientation';
import { rotate } from './math';

describe('lage des geräts', () => {
  it('blickt geradeaus, wenn das gerät aufrecht steht', () => {
    const q = deviceQuaternion(0, 90, 0);
    const forward = rotate(q, [0, 0, -1]);
    expect(forward[2]).toBeCloseTo(-1);
    expect(Math.abs(forward[0]) + Math.abs(forward[1])).toBeLessThan(1e-6);
  });

  it('blickt nach unten, wenn das gerät flach liegt', () => {
    const forward = rotate(deviceQuaternion(0, 0, 0), [0, 0, -1]);
    expect(forward[1]).toBeCloseTo(-1);
  });

  it('dreht die blickrichtung mit dem kompasswinkel', () => {
    const forward = rotate(deviceQuaternion(90, 90, 0), [0, 0, -1]);
    expect(forward[0]).toBeCloseTo(-1);
  });
});
