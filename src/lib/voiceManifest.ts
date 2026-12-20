import type { Lang } from './types';

// verzeichnis der vorab erzeugten ansagen (scripts/voice.ts schreibt src/data/voice-manifest.json)
export interface VoiceEntry {
  // datei unter public/voice/
  f: string;
  // größe in bytes, für „für offline laden“
  b: number;
  // maschine (modell-id) oder „live“
  g: string;
  l: Lang;
  // fingerabdruck von stimme, modell und gesprochenem text
  v: string;
}

export interface VoiceManifest {
  entries: Record<string, VoiceEntry>;
}
