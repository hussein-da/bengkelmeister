import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { MutableRefObject } from 'react';
import { SAMPLE_SESSION } from '../data/sample';
import { livePlayback, sessionPlayback, stepPlayback } from '../lib/playback';
import type { Playback } from '../lib/playback';
import type { GhostSource } from '../scene/GhostHands';
import { useDemo } from './demo';

// was gerade abgespielt wird: im call die beispielaufnahme, danach die schritte der anleitung
export function useDemoPlayback(): { playbackRef: MutableRefObject<Playback | null>; ghost: GhostSource; playback: Playback | null; usingLive: boolean } {
  const { state, instruction, now, effectiveMode, meisterPresent, liveBuffer } = useDemo();
  const stepStart = useRef(0);
  const lastKey = useRef('');
  const key = `${state.phase}:${state.step}`;
  if (key !== lastKey.current) {
    lastKey.current = key;
    stepStart.current = now();
  }

  const usingLive = state.phase === 'call' && effectiveMode === 'live' && meisterPresent;

  const playback = useMemo<Playback | null>(() => {
    if (usingLive) return livePlayback(liveBuffer, () => performance.now(), performance.now());
    if (state.phase === 'call') return sessionPlayback(SAMPLE_SESSION, now, state.callAt ?? stepStart.current);
    if (state.phase === 'published' && instruction) return stepPlayback(instruction, state.step, now, stepStart.current);
    return null;
    // der startzeitpunkt ändert sich mit phase und schritt
  }, [key, instruction, state.callAt, now, usingLive, liveBuffer]);

  const playbackRef = useRef<Playback | null>(playback);
  useEffect(() => {
    playbackRef.current = playback;
  }, [playback]);
  playbackRef.current = playback;

  const ghost = useCallback<GhostSource>(() => playbackRef.current?.ghost() ?? null, []);
  return { playbackRef, ghost, playback, usingLive };
}
