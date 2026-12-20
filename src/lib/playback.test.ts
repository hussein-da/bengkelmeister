import { describe, expect, it } from 'vitest';
import sample from '../data/sample-session.json';
import { sessionToInstruction } from './segment';
import { sessionPlayback, stepPlayback } from './playback';
import { parseSession } from './recordingSession';

const rec = parseSession(sample);
const ins = sessionToInstruction(rec, { id: 'x', title: { en: 'a', id: 'a', de: 'a' }, author: 'a', createdAt: '2026-11-15T00:00:00.000Z' });

describe('abspielen von aufnahme und schritt', () => {
  it('zeigt die hände zur laufzeit der aufnahme', () => {
    let now = 1000;
    const p = sessionPlayback(rec, () => now, 1000);
    expect(p.ghost()!.right).toBeDefined();
    now = 1000 + 14000;
    expect(p.elapsed()).toBe(14000);
    expect(p.poses().guard.rotation[0]).toBeLessThan(-0.5);
  });

  it('beginnt nach dem ende mit einer pause von vorn', () => {
    let now = 0;
    const p = sessionPlayback(rec, () => now, 0);
    now = rec.durationMs + 2000 + 500;
    expect(p.elapsed()).toBe(500);
    now = rec.durationMs + 1000;
    expect(p.ghost()).toBeNull();
  });

  it('bleibt ohne wiederholung am ende stehen', () => {
    let now = 0;
    const p = sessionPlayback(rec, () => now, 0, false);
    now = 99999;
    expect(p.elapsed()).toBe(rec.durationMs);
  });

  it('spielt einen schritt mit den händen des meisters ab und wiederholt ihn', () => {
    let now = 0;
    const p = stepPlayback(ins, 1, () => now, 0);
    expect(p.ghost()).not.toBeNull();
    now = ins.steps[1].durationMs;
    expect(p.poses().guard.rotation[0]).toBeLessThan(-0.5);
    now = ins.steps[1].durationMs + 2000 + 100;
    expect(p.elapsed()).toBe(100);
  });
});
