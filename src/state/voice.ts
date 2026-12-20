import { useEffect, useRef, useState } from 'react';
import { speak, stopSpeaking, voiceAvailable } from '../lib/speech';
import type { Playback } from '../lib/playback';
import type { SessionRecording } from '../lib/recordingSession';
import { isCommand } from '../lib/segment';
import type { Lang } from '../lib/types';

// spricht die vorbereitete sprachspur zur passenden zeit mit der browserstimme
export function useVoiceTrack(playback: Playback | null, session: SessionRecording, lang: Lang, enabled: boolean): { voiceMissing: boolean } {
  const [voiceMissing, setVoiceMissing] = useState(false);
  const last = useRef(-1);
  useEffect(() => {
    last.current = -1;
    if (!playback || !enabled) {
      stopSpeaking();
      return;
    }
    const timer = setInterval(() => {
      const t = playback.elapsed();
      if (t < last.current) last.current = -1;
      for (const v of session.voice) {
        if (v.t0 > last.current && v.t0 <= t && !isCommand(v)) {
          if (!voiceAvailable(lang, v.text[lang])) {
            setVoiceMissing(true);
          } else {
            setVoiceMissing(false);
            speak(v.text[lang], lang, () => undefined);
          }
        }
      }
      last.current = t;
    }, 100);
    return () => {
      clearInterval(timer);
      stopSpeaking();
    };
  }, [playback, session, lang, enabled]);
  return { voiceMissing };
}
