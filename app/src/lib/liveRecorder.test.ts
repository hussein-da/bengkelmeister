import { describe, expect, it } from 'vitest';
import { synthTips } from './hand';
import { LiveRecorder } from './liveRecorder';
import { sessionToInstruction } from './segment';
import { parseSession } from './recordingSession';

const hand = (x: number, grab = 0) => ({ p: [x, 1, 0.3] as [number, number, number], q: [0, 0, 0, 1] as [number, number, number, number], tips: synthTips(grab), grab });
const meta = { id: 'rec-1', machineId: 'vm-200', errorCode: 'E-204', createdAt: '2026-11-15T10:00:00.000Z' };

describe('live-aufnahme', () => {
  it('speichert bilder nur mit mindestabstand und nur während der aufnahme', () => {
    const r = new LiveRecorder(33);
    expect(r.push({ right: hand(0) }, 1000)).toBe(false);
    r.start(1000);
    expect(r.push({ right: hand(0) }, 1000)).toBe(true);
    expect(r.push({ right: hand(0.1) }, 1010)).toBe(false);
    expect(r.push({ right: hand(0.2) }, 1040)).toBe(true);
    expect(r.frameCount).toBe(2);
  });

  it('rechnet marken und sprache in zeiten ab beginn um', () => {
    const r = new LiveRecorder();
    r.start(5000);
    r.push({ right: hand(0) }, 5100);
    r.mark('grab', 5500, 'right', 'guard');
    r.addVoice({ de: 'Haube öffnen', en: 'x', id: 'x' }, 'de', 5200, 5900, true);
    const rec = r.stop(7000, meta)!;
    expect(rec.markers[0].t).toBe(500);
    expect(rec.voice[0]).toMatchObject({ t0: 200, t1: 900, simulated: true });
    expect(rec.durationMs).toBe(2000);
  });

  it('liefert eine gültige aufnahme, aus der eine anleitung entsteht', () => {
    const r = new LiveRecorder();
    r.start(0);
    for (let i = 0; i < 90; i++) r.push({ right: hand(i * 0.01, i > 20 && i < 60 ? 1 : 0) }, i * 40);
    r.mark('grab', 800, 'right', 'guard');
    r.addVoice({ de: 'Haube anheben', en: 'Lift the hood', id: 'Angkat penutup' }, 'de', 700, 2000, true);
    const rec = parseSession(JSON.parse(JSON.stringify(r.stop(3600, meta))));
    const ins = sessionToInstruction(rec, { id: 'x', title: { en: 'a', id: 'a', de: 'a' }, author: 'a', createdAt: meta.createdAt });
    expect(ins.steps.length).toBeGreaterThan(0);
    expect(ins.steps[1].part).toBe('guard');
  });

  it('gibt ohne bilder nichts zurück und ignoriert ein zweites stoppen', () => {
    const r = new LiveRecorder();
    r.start(0);
    expect(r.stop(1000, meta)).toBeNull();
    expect(r.stop(2000, meta)).toBeNull();
  });
});
