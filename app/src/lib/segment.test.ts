import { describe, expect, it } from 'vitest';
import sample from '../data/sample-session.json';
import { BUILTIN_INSTRUCTIONS } from '../data/instructions';
import { LOCKOUT_CONTENT, withLockout } from '../data/lockout';
import { HOME_POSES } from '../data/parts';
import { canOpen } from './access';
import { synthTips } from './hand';
import { parseInstruction, parseInstructionJson, poseAt, serializeInstruction } from './instruction';
import { dimensionsIn } from './knowhow';
import { isCommand, segmentSession, sessionToInstruction } from './segment';
import { parseSession } from './recordingSession';
import { LANGS } from './types';
import type { HandSample, SessionFrame, SessionRecording, VoiceSegment } from './recordingSession';

const meta = {
  id: 'rec-live-test',
  title: { en: 'E-204', id: 'E-204', de: 'E-204' },
  author: 'Meister (Demo)',
  createdAt: '2026-11-15T10:00:00.000Z',
};

const say = (t0: number, t1: number, de: string): VoiceSegment => ({
  t0,
  t1,
  text: { de, en: de, id: de },
  spoken: 'de',
  simulated: true,
});

const hand = (x: number, grab = 0): HandSample => ({ p: [x, 1, 0.3], q: [0, 0, 0, 1], tips: synthTips(grab), grab });

// bewegung wechselt mit stillstand, jede zeile ist ein abschnitt in sekunden
function build(parts: { from: number; to: number; moving: boolean }[], voice: VoiceSegment[] = []): SessionRecording {
  const frames: SessionFrame[] = [];
  let x = 0;
  for (const p of parts) {
    for (let t = p.from; t < p.to; t += 100) {
      if (p.moving) x += 0.03;
      frames.push({ t, right: hand(x) });
    }
  }
  const end = parts[parts.length - 1].to;
  return {
    formatVersion: 1,
    id: 'x',
    machineId: 'vm-200',
    errorCode: 'E-204',
    source: 'live',
    createdAt: 'x',
    durationMs: end,
    frames,
    markers: [],
    voice,
  };
}

describe('segmentierung', () => {
  it('teilt die beispielaufnahme in fünf schritte mit den richtigen bauteilen', () => {
    const segs = segmentSession(parseSession(sample));
    expect(segs.map((s) => s.part)).toEqual(['cabinet', 'guard', 'photo_sensor', 'photo_sensor', 'guard']);
    expect(segs.map((s) => s.reason)).toEqual(['start', 'voice', 'pause', 'voice', 'voice']);
    // schritte folgen aufeinander und überlappen nicht
    for (let i = 1; i < segs.length; i++) expect(segs[i].t0).toBeGreaterThanOrEqual(segs[i - 1].t1 - 1);
  });

  it('nimmt die kommandos „weiter“ nicht in den schritttext auf', () => {
    const rec = parseSession(sample);
    expect(rec.voice.filter(isCommand)).toHaveLength(3);
    for (const s of segmentSession(rec)) expect(s.text?.de ?? '').not.toMatch(/^weiter\.?$/i);
  });

  it('beginnt nach einer pause ohne bewegung einen neuen schritt', () => {
    const rec = build([
      { from: 0, to: 3000, moving: true },
      { from: 3000, to: 5500, moving: false },
      { from: 5500, to: 9000, moving: true },
    ]);
    expect(segmentSession(rec)).toHaveLength(2);
  });

  it('beginnt nach dem sprachkommando „weiter“ einen neuen schritt', () => {
    const rec = build([{ from: 0, to: 9000, moving: true }], [say(0, 2000, 'Erst das.'), say(4000, 4400, 'Weiter'), say(5000, 7000, 'Dann das.')]);
    const segs = segmentSession(rec);
    expect(segs).toHaveLength(2);
    expect(segs[0].text?.de).toBe('Erst das.');
    expect(segs[1].text?.de).toBe('Dann das.');
  });

  it('beginnt nach einer marke „weiter“ einen neuen schritt', () => {
    const rec = build([{ from: 0, to: 9000, moving: true }]);
    rec.markers.push({ t: 4500, kind: 'next' });
    expect(segmentSession(rec)).toHaveLength(2);
  });

  it('verwirft stillstand ohne bewegung und sprache', () => {
    const rec = build([
      { from: 0, to: 3000, moving: true },
      { from: 3000, to: 9000, moving: false },
    ]);
    expect(segmentSession(rec)).toHaveLength(1);
  });

  it('fasst zu kurze schritte zusammen', () => {
    const rec = build([{ from: 0, to: 6000, moving: true }], [say(800, 1000, 'weiter'), say(2000, 2200, 'weiter')]);
    expect(segmentSession(rec, { minStepMs: 1500 }).length).toBeLessThanOrEqual(2);
  });
});

describe('anleitung aus der aufnahme', () => {
  const rec = parseSession(sample);
  const ins = sessionToInstruction(rec, meta);

  it('entsteht ohne geschriebenen text und besteht die prüfung', () => {
    expect(ins.steps).toHaveLength(5);
    expect(ins.source).toBe('recorded');
    expect(ins.translationSimulated).toBe(true);
    expect(parseInstruction(ins)).toBeDefined();
    expect(ins.steps[1].text.id).toContain('tutup pelindung');
  });

  it('übersteht speichern und laden als json mit den handbewegungen', () => {
    const again = parseInstructionJson(serializeInstruction(ins));
    expect(again.steps[0].ghost!.length).toBeGreaterThan(20);
    expect(again.steps[0].ghost![0].t).toBeGreaterThanOrEqual(0);
  });

  it('spielt die bauteilbewegung im richtigen schritt und hält sie danach', () => {
    const open = poseAt(ins, 1, ins.steps[1].durationMs, HOME_POSES).guard;
    expect(open.rotation[0]).toBeLessThan(-0.5);
    // der schritt mit der linse startet mit offener haube
    expect(poseAt(ins, 2, 0, HOME_POSES).guard.rotation[0]).toBeLessThan(-0.5);
    // im letzten schritt wird sie wieder geschlossen
    expect(poseAt(ins, 4, ins.steps[4].durationMs, HOME_POSES).guard.rotation[3]).toBeGreaterThan(0.99);
  });

  it('beginnt immer mit dem lockout, ohne einen zweiten anzuhängen (nfr09)', () => {
    expect(ins.steps[0]).toMatchObject({ part: 'cabinet', lockout: true, title: LOCKOUT_CONTENT.title, safety: LOCKOUT_CONTENT.safety });
    expect(ins.steps.filter((s) => s.lockout)).toHaveLength(1);
    expect(ins.steps[0].ghost!.length).toBeGreaterThan(20);
    // ohne griff am schaltschrank kommt der standardschritt davor
    const other = sessionToInstruction(build([{ from: 0, to: 4000, moving: true }], [say(0, 2000, 'Erst das.')]), meta);
    expect(other.steps[0].lockout).toBe(true);
    expect(other.steps).toHaveLength(2);
    expect(withLockout(parseInstruction(other)).steps).toHaveLength(2);
  });

  it('übernimmt die kategorie der aufgabe und bleibt ein entwurf', () => {
    expect(ins).toMatchObject({ category: 'B', requiredLevel: 2, redLine: false, review: 'draft', source: 'recorded' });
    const e101 = sessionToInstruction({ ...rec, errorCode: 'E-101' }, meta);
    expect(e101.category).toBe(BUILTIN_INSTRUCTIONS.find((i) => i.errorCode === 'E-101')!.category);
    expect(sessionToInstruction({ ...rec, errorCode: 'E-999' }, meta)).toMatchObject({ category: 'C', requiredLevel: 3 });
    expect(canOpen({ level: 2 }, ins).allowed).toBe(true);
    expect(canOpen({ level: 1 }, ins).allowed).toBe(false);
  });

  it('enthält keine maße aus der sprachspur (nfr12)', () => {
    const spoken = sessionToInstruction(build([{ from: 0, to: 4000, moving: true }], [say(0, 2000, 'Schraube M6 mit 5 mm Schlüssel lösen.')]), meta);
    for (const s of spoken.steps) for (const lang of LANGS) expect(dimensionsIn(s.text[lang])).toEqual([]);
    expect(spoken.steps[1].text.de).toContain('Schlüssel lösen');
    for (const s of ins.steps) for (const lang of LANGS) expect(dimensionsIn(s.text[lang])).toEqual([]);
  });

  it('liefert auch ohne erkannte schritte eine anleitung', () => {
    const empty = build([{ from: 0, to: 2000, moving: false }]);
    expect(sessionToInstruction(empty, meta).steps).toHaveLength(2);
  });
});
