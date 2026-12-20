import { describe, expect, it } from 'vitest';
import { formatSeconds, pickAudioType } from './audio';

describe('audionachricht', () => {
  it('wählt das erste format, das der browser kann', () => {
    expect(pickAudioType((t) => t === 'audio/mp4')).toBe('audio/mp4');
    expect(pickAudioType((t) => t.startsWith('audio/webm'))).toBe('audio/webm;codecs=opus');
    expect(pickAudioType(() => false)).toBeUndefined();
  });
  it('zeigt die dauer als minuten und sekunden', () => {
    expect(formatSeconds(0)).toBe('0:00');
    expect(formatSeconds(75.4)).toBe('1:15');
  });
});
