// audioformat, das der browser aufnehmen kann: android chrome nimmt webm/opus, ios safari mp4/aac
export const AUDIO_TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/aac'] as const;

export function pickAudioType(isSupported: (type: string) => boolean): string | undefined {
  return AUDIO_TYPES.find((type) => isSupported(type));
}

export const canRecordAudio = (): boolean =>
  typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

// höchstens zwei minuten, danach endet die aufnahme von selbst
export const MAX_AUDIO_SECONDS = 120;

export const formatSeconds = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
