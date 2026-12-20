import { describe, expect, it } from 'vitest';
import { SAMPLE_INSTRUCTION } from '../data/sample';
import {
  ASSUMED_COST_PER_HOUR_EUR,
  ASSUMED_WAIT_WITHOUT_REMOTE_HOURS,
  costEur,
  downtimeMs,
  initialDemo,
  isFaulted,
  SAMPLE_STEP_COUNT,
  partnerMessages,
  reduceDemo,
  savings,
} from './demo';
import type { DemoCommand, DemoState } from './demo';

const run = (s: DemoState, cmds: DemoCommand[], now = 0, steps = 3) => cmds.reduce((st, c) => reduceDemo(st, c, now, steps), s);

describe('demo-ablauf', () => {
  it('läuft in der reihenfolge des drehbuchs', () => {
    let s = initialDemo();
    const seen = [s.phase];
    for (let i = 0; i < 9; i++) {
      s = reduceDemo(s, { cmd: 'next' }, 1000, 2);
      if (seen[seen.length - 1] !== s.phase) seen.push(s.phase);
    }
    expect(seen).toEqual(['running', 'fault', 'partner', 'call', 'published', 'resolved']);
  });

  it('geht in der veröffentlichten anleitung schrittweise vor dem abschluss', () => {
    let s = run(initialDemo(), [{ cmd: 'next' }, { cmd: 'next' }, { cmd: 'next' }, { cmd: 'next' }], 0, 3);
    expect(s.phase).toBe('published');
    s = reduceDemo(s, { cmd: 'next' }, 0, 3);
    expect(s.step).toBe(1);
    s = run(s, [{ cmd: 'next' }, { cmd: 'next' }], 5, 3);
    expect(s.phase).toBe('resolved');
  });

  it('ignoriert befehle in der falschen phase', () => {
    const s = initialDemo();
    expect(reduceDemo(s, { cmd: 'call' }, 0)).toBe(s);
    expect(reduceDemo(s, { cmd: 'resolve' }, 0)).toBe(s);
  });

  it('setzt zurück und behält sprache und modus', () => {
    const s = run(initialDemo('de'), [{ cmd: 'fault' }, { cmd: 'mode', mode: 'playback' }, { cmd: 'reset' }]);
    expect(s.phase).toBe('running');
    expect(s.lang).toBe('de');
    expect(s.mode).toBe('playback');
    expect(s.faultAt).toBeNull();
  });

  it('wechselt die sprache reihum', () => {
    let s = initialDemo('en');
    s = reduceDemo(s, { cmd: 'cycleLang' }, 0);
    expect(s.lang).toBe('id');
    s = reduceDemo(s, { cmd: 'cycleLang' }, 0);
    s = reduceDemo(s, { cmd: 'cycleLang' }, 0);
    expect(s.lang).toBe('en');
  });

  it('zählt stillstand im zeitraffer und stoppt bei der lösung', () => {
    const s = run(initialDemo(), [{ cmd: 'fault' }], 1000);
    expect(downtimeMs(s, 1000)).toBe(0);
    // eine echte sekunde ist bei der standardgeschwindigkeit eine simulierte minute
    expect(downtimeMs(s, 2000)).toBe(60_000);
    const done = reduceDemo(run(s, [{ cmd: 'next' }, { cmd: 'next' }, { cmd: 'next' }], 3000), { cmd: 'resolve' }, 5000);
    expect(downtimeMs(done, 99_999)).toBe(4000 * 60);
  });

  it('rechnet kosten und einsparung mit den beispielwerten', () => {
    expect(costEur(3_600_000)).toBe(ASSUMED_COST_PER_HOUR_EUR);
    const s = run(initialDemo(), [{ cmd: 'fault' }], 0);
    const sv = savings(s, 60 * 60 * 1000 / 60);
    expect(sv.hours).toBeCloseTo(ASSUMED_WAIT_WITHOUT_REMOTE_HOURS - 1);
    expect(sv.eur).toBeCloseTo(sv.hours * ASSUMED_COST_PER_HOUR_EUR);
  });

  it('setzt den zähler zurück, ohne die phase zu ändern', () => {
    let s = run(initialDemo(), [{ cmd: 'fault' }], 0);
    s = reduceDemo(s, { cmd: 'resetCounter' }, 5000);
    expect(s.phase).toBe('fault');
    expect(downtimeMs(s, 5000)).toBe(0);
  });

  it('meldet die störung nur in den offenen phasen', () => {
    expect(isFaulted(initialDemo())).toBe(false);
    expect(isFaulted(run(initialDemo(), [{ cmd: 'fault' }]))).toBe(true);
  });
});

describe('drei hilfestufen', () => {
  it('führen immer zuerst zum lokalen partner', () => {
    const fault = run(initialDemo(), [{ cmd: 'fault' }], 10);
    // kein weg am partner vorbei
    expect(reduceDemo(fault, { cmd: 'call' }, 20)).toBe(fault);
    const partner = reduceDemo(fault, { cmd: 'partner' }, 20);
    expect(partner).toMatchObject({ phase: 'partner', partnerAt: 20, callAt: null });
    expect(isFaulted(partner)).toBe(true);
    expect(reduceDemo(partner, { cmd: 'call' }, 30)).toMatchObject({ phase: 'call', callAt: 30 });
    expect(reduceDemo(initialDemo(), { cmd: 'partner' }, 0).phase).toBe('running');
  });

  it('zeigen den chat nach und nach, der letzte satz ist die weitergabe', () => {
    const partner = run(initialDemo(), [{ cmd: 'fault' }, { cmd: 'partner' }], 1000);
    expect([1000, 3400, 3500, 7000, 10000].map((t) => partnerMessages(partner, t))).toEqual([1, 1, 2, 3, 4]);
    expect(partnerMessages(initialDemo(), 0)).toBe(0);
    // der zähler läuft im gespräch mit dem partner weiter
    expect(downtimeMs(partner, 2000)).toBe(60_000);
  });

  it('beginnen nach dem zurücksetzen von vorn', () => {
    expect(run(initialDemo(), [{ cmd: 'fault' }, { cmd: 'partner' }, { cmd: 'reset' }], 5)).toMatchObject({ phase: 'running', partnerAt: null });
  });

  it('im wiedergabemodus gilt die schrittzahl der beispielaufnahme', () => {
    expect(SAMPLE_INSTRUCTION.steps).toHaveLength(SAMPLE_STEP_COUNT);
    let s = run(initialDemo(), [{ cmd: 'fault' }, { cmd: 'partner' }, { cmd: 'call' }, { cmd: 'next' }]);
    s = reduceDemo(s, { cmd: 'step', step: 3 }, 0);
    expect(s.step).toBe(3);
  });
});

describe('beats', () => {
  it('ordnet phasen den beats zu und wechselt im call von vier auf fünf', async () => {
    const { beatOf, CALL_BEAT_SWITCH_MS } = await import('./demo');
    let s = initialDemo();
    expect(beatOf(s, 0)).toBe(1);
    s = run(s, [{ cmd: 'fault' }], 0);
    expect(beatOf(s, 0)).toBe(2);
    s = reduceDemo(s, { cmd: 'partner' }, 50);
    expect(beatOf(s, 60)).toBe(3);
    s = reduceDemo(s, { cmd: 'call' }, 100);
    expect(beatOf(s, 200)).toBe(4);
    expect(beatOf(s, 100 + CALL_BEAT_SWITCH_MS + 1)).toBe(5);
    s = reduceDemo(s, { cmd: 'dashboard', on: true }, 0);
    expect(beatOf(s, 0)).toBe(8);
  });
});
