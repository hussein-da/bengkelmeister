import { sampleGhost } from './recordingSession';
import type { GhostFrame, SessionFrame } from './recordingSession';
import type { PartId, Pose } from './types';

// glättet live empfangene bilder: es wird etwas hinter der echtzeit abgespielt, damit schwankende laufzeiten nicht ruckeln
export class LiveBuffer {
  private frames: SessionFrame[] = [];
  private lastArrival = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly delayMs = 100,
    private readonly keepMs = 2000,
  ) {}

  // t ist die ankunftszeit in millisekunden
  push(frame: Omit<SessionFrame, 't'>, arrival: number): void {
    this.lastArrival = arrival;
    this.frames.push({ ...frame, t: arrival });
    const cutoff = arrival - this.keepMs;
    while (this.frames.length > 2 && this.frames[0].t < cutoff) this.frames.shift();
  }

  get(now: number): GhostFrame | null {
    return sampleGhost(this.frames, now - this.delayMs);
  }

  // bauteile, die der meister gerade bewegt hat, aus dem letzten bild
  latestParts(): Partial<Record<PartId, Pose>> {
    return this.frames[this.frames.length - 1]?.parts ?? {};
  }

  // wie lange das letzte bild her ist
  ageMs(now: number): number {
    return now - this.lastArrival;
  }

  clear(): void {
    this.frames = [];
    this.lastArrival = Number.NEGATIVE_INFINITY;
  }

  get size(): number {
    return this.frames.length;
  }
}
