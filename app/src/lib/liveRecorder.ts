import type { L10n, Lang } from './types';
import { roundFrame } from './recordingSession';
import type { HandSide, SessionFrame, SessionMarker, SessionRecording, VoiceSegment } from './recordingSession';
import type { PartId } from './types';

export interface RecorderMeta {
  id: string;
  machineId: string;
  errorCode: string;
  createdAt: string;
}

// sammelt während einer live-sitzung bilder, marken und sprache
export class LiveRecorder {
  private frames: SessionFrame[] = [];
  private markers: SessionMarker[] = [];
  private voice: VoiceSegment[] = [];
  private t0 = 0;
  private lastStored = Number.NEGATIVE_INFINITY;
  active = false;

  constructor(private readonly minGapMs = 33) {}

  start(now: number): void {
    this.frames = [];
    this.markers = [];
    this.voice = [];
    this.t0 = now;
    this.lastStored = Number.NEGATIVE_INFINITY;
    this.active = true;
  }

  elapsed(now: number): number {
    return Math.max(0, now - this.t0);
  }

  // speichert ein bild, wenn seit dem letzten genug zeit vergangen ist
  push(frame: Omit<SessionFrame, 't'>, now: number): boolean {
    if (!this.active) return false;
    const t = this.elapsed(now);
    if (t - this.lastStored < this.minGapMs) return false;
    this.lastStored = t;
    this.frames.push(roundFrame({ ...frame, t }));
    return true;
  }

  mark(kind: SessionMarker['kind'], now: number, hand?: HandSide, part?: PartId): void {
    if (!this.active) return;
    this.markers.push({ t: Math.round(this.elapsed(now)), kind, hand, part });
  }

  // gesprochener text, die zeiten sind absolute uhrzeiten
  addVoice(text: L10n, spoken: Lang, startAbs: number, endAbs: number, simulated: boolean): void {
    if (!this.active) return;
    this.voice.push({ t0: Math.round(this.elapsed(startAbs)), t1: Math.round(this.elapsed(endAbs)), text, spoken, simulated });
  }

  get frameCount(): number {
    return this.frames.length;
  }

  stop(now: number, meta: RecorderMeta): SessionRecording | null {
    if (!this.active) return null;
    this.active = false;
    if (this.frames.length === 0) return null;
    return {
      formatVersion: 1,
      id: meta.id,
      machineId: meta.machineId,
      errorCode: meta.errorCode,
      source: 'live',
      createdAt: meta.createdAt,
      durationMs: Math.round(this.elapsed(now)),
      frames: this.frames,
      markers: this.markers,
      voice: this.voice,
    };
  }
}
