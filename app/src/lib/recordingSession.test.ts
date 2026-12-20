import { describe, expect, it } from 'vitest';
import sample from '../data/sample-session.json';
import { HOME_POSES } from '../data/parts';
import { handSegments, pinchTips, synthTips, tipWorld } from './hand';
import { quatAxisAngle, quatLookDir, rotate } from './math';
import { SessionFormatError, parseSession, parseSessionJson, sampleGhost, samplePartPoses } from './recordingSession';
import type { GhostFrame, HandSample, SessionRecording } from './recordingSession';

const hand = (x: number, grab = 0): HandSample => ({ p: [x, 1, 0], q: [0, 0, 0, 1], tips: synthTips(grab), grab });

describe('aufnahmeformat', () => {
  it('lädt die beispielaufnahme aus dem repo', () => {
    const s = parseSession(sample);
    expect(s.source).toBe('sample');
    expect(s.frames.length).toBeGreaterThan(300);
    expect(s.voice.length).toBeGreaterThan(5);
    expect(s.durationMs).toBe(27500);
  });

  it('übersteht speichern und laden als json', () => {
    const s = parseSession(sample);
    expect(parseSessionJson(JSON.stringify(s))).toEqual(s);
  });

  it('lehnt kaputte aufnahmen ab', () => {
    const base = structuredClone(sample) as unknown as SessionRecording;
    expect(() => parseSession({ ...base, formatVersion: 2 })).toThrow(SessionFormatError);
    expect(() => parseSessionJson('{kaputt')).toThrow(SessionFormatError);
    const noTips = structuredClone(base);
    (noTips.frames[0].right as { tips: unknown }).tips = [[0, 0, 0]];
    expect(() => parseSession(noTips)).toThrow(/tips/);
    const unordered = structuredClone(base);
    unordered.frames[3].t = 0;
    expect(() => parseSession(unordered)).toThrow(/aufsteigen/);
    const badPart = structuredClone(base);
    badPart.markers[0].part = 'rakete' as never;
    expect(() => parseSession(badPart)).toThrow(/bauteil/);
  });
});

describe('abspielen', () => {
  const frames: GhostFrame[] = [
    { t: 0, right: hand(0) },
    { t: 1000, right: hand(1, 1) },
    { t: 3000, left: hand(5) },
  ];

  it('interpoliert hände zwischen zwei bildern', () => {
    const f = sampleGhost(frames, 500)!;
    expect(f.right!.p[0]).toBeCloseTo(0.5);
    expect(f.right!.grab).toBeCloseTo(0.5);
  });

  it('gibt am anfang und ende das erste und letzte bild, weit außerhalb nichts', () => {
    expect(sampleGhost(frames, 0)).toBe(frames[0]);
    expect(sampleGhost(frames, 3100)).toBe(frames[2]);
    expect(sampleGhost(frames, 9000)).toBeNull();
    expect(sampleGhost([], 0)).toBeNull();
  });

  it('nimmt eine hand nur von einem nachbarn, wenn der andere sie nicht hat', () => {
    expect(sampleGhost(frames, 1500)!.right).toBeDefined();
    expect(sampleGhost(frames, 2500)!.left).toBeDefined();
    expect(sampleGhost(frames, 2500)!.right).toBeUndefined();
  });

  it('spielt die bauteilbewegung der beispielaufnahme ab', () => {
    const s = parseSession(sample);
    const before = samplePartPoses(s.frames, 5000, HOME_POSES).guard;
    const open = samplePartPoses(s.frames, 12000, HOME_POSES).guard;
    const closed = samplePartPoses(s.frames, 27000, HOME_POSES).guard;
    expect(before.rotation[3]).toBeCloseTo(1);
    expect(open.rotation[0]).toBeLessThan(-0.5);
    expect(closed.rotation[3]).toBeGreaterThan(0.99);
  });
});

describe('hand und mathe', () => {
  it('dreht vektoren mit quaternionen', () => {
    const q = quatAxisAngle([0, 1, 0], Math.PI / 2);
    const v = rotate(q, [0, 0, -1]);
    expect(v[0]).toBeCloseTo(-1);
    expect(v[2]).toBeCloseTo(0);
  });

  it('richtet die lokale minus-z-achse auf die blickrichtung aus', () => {
    const q = quatLookDir([1, 0, 0]);
    const v = rotate(q, [0, 0, -1]);
    expect(v[0]).toBeCloseTo(1);
    expect(Math.abs(v[1]) + Math.abs(v[2])).toBeLessThan(1e-6);
  });

  it('macht aus der offenen hand eine faust und spiegelt die linke hand', () => {
    const open = synthTips(0);
    const fist = synthTips(1);
    expect(fist[1][2]).toBeGreaterThan(open[1][2]);
    expect(synthTips(0, 'left')[1][0]).toBeCloseTo(-open[1][0]);
  });

  it('lässt daumen und zeigefinger beim pinch zusammenkommen', () => {
    const tips = pinchTips(1);
    const d = Math.hypot(tips[0][0] - tips[1][0], tips[0][1] - tips[1][1], tips[0][2] - tips[1][2]);
    expect(d).toBeLessThan(1e-6);
  });

  it('liefert für jeden finger zwei stücke und die fingerspitze in szenenkoordinaten', () => {
    const h = hand(2);
    expect(handSegments(h, 'right')).toHaveLength(10);
    expect(tipWorld(h, 1)[0]).toBeCloseTo(2 + h.tips[1][0]);
  });
});
