import { describe, expect, it } from 'vitest';
import { synthTips } from './hand';
import { LiveBuffer } from './liveBuffer';

const hand = (x: number) => ({ p: [x, 1, 0] as [number, number, number], q: [0, 0, 0, 1] as [number, number, number, number], tips: synthTips(0), grab: 0 });

describe('live-puffer', () => {
  it('spielt leicht verzögert ab und interpoliert', () => {
    const buf = new LiveBuffer(100);
    buf.push({ right: hand(0) }, 1000);
    buf.push({ right: hand(1) }, 1100);
    buf.push({ right: hand(2) }, 1200);
    // bei 1250 wird der stand von 1150 gezeigt
    expect(buf.get(1250)!.right!.p[0]).toBeCloseTo(1.5);
  });

  it('gibt nichts zurück, wenn lange nichts ankommt', () => {
    const buf = new LiveBuffer(100);
    buf.push({ right: hand(0) }, 1000);
    expect(buf.get(5000)).toBeNull();
  });

  it('wirft alte bilder weg', () => {
    const buf = new LiveBuffer(100, 500);
    for (let t = 0; t < 3000; t += 100) buf.push({ right: hand(t) }, t);
    expect(buf.size).toBeLessThan(10);
  });
});

describe('live-puffer: bauteile und alter', () => {
  it('liefert die bauteile des letzten bildes und das alter', () => {
    const buf = new LiveBuffer(100);
    buf.push({ right: hand(0), parts: { guard: { position: [0, 1, 0], rotation: [0, 0, 0, 1] } } }, 1000);
    expect(buf.latestParts().guard?.position[1]).toBe(1);
    buf.push({ right: hand(0) }, 1100);
    expect(buf.latestParts()).toEqual({});
    expect(buf.ageMs(1600)).toBe(500);
  });
});
