import { afterEach, describe, expect, it, vi } from 'vitest';

describe('gemeinsame minuten-uhr (c5)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.resetModules();
  });

  it('alle leser sehen denselben zeitpunkt, er springt einmal je minute', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-09T08:00:00Z') });
    const { snapshot, subscribe } = await import('./clock');
    const a = vi.fn();
    const b = vi.fn();
    const offA = subscribe(a);
    const offB = subscribe(b);
    const first = snapshot();
    vi.advanceTimersByTime(30_000);
    // innerhalb der minute bleibt es derselbe zeitpunkt, auch für einen zweiten leser
    expect(snapshot()).toBe(first);
    vi.advanceTimersByTime(30_000);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(snapshot().toISOString()).toBe('2026-12-09T08:01:00.000Z');
    offA();
    offB();
  });

  it('nach langer pause ohne leser gilt beim lesen die echte zeit', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-09T08:00:00Z') });
    const { snapshot } = await import('./clock');
    snapshot();
    vi.setSystemTime(new Date('2026-12-10T09:30:00Z'));
    expect(snapshot().toISOString()).toBe('2026-12-10T09:30:00.000Z');
  });
});
