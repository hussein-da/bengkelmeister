import { useEffect, useState } from 'react';
import { useFrame } from '@react-three/fiber';

// messwerte des debug-overlays, gefüllt aus der szene und gelesen vom overlay
export const debugStats = { fps: 0, calls: 0, triangles: 0 };

export const debugEnabled = (): boolean => new URLSearchParams(location.search).get('debug') === '1';

// zählt bilder und liest die zeichenstatistik des renderers
export function DebugProbe() {
  useFrame((state) => {
    const now = performance.now();
    const probe = debugProbe;
    probe.frames++;
    if (now - probe.t0 >= 500) {
      debugStats.fps = (probe.frames * 1000) / (now - probe.t0);
      probe.frames = 0;
      probe.t0 = now;
    }
    debugStats.calls = state.gl.info.render.calls;
    debugStats.triangles = state.gl.info.render.triangles;
  });
  return null;
}

const debugProbe = { frames: 0, t0: performance.now() };

export function DebugOverlay() {
  const [, tick] = useState(0);
  const on = debugEnabled();
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [on]);
  if (!on) return null;
  return (
    <div
      className="pointer-events-none fixed left-2 top-2 z-50 rounded bg-black/80 px-2 py-1 font-mono text-xs text-white"
      aria-hidden="true"
    >
      fps {debugStats.fps.toFixed(0)} · calls {debugStats.calls} · tris {debugStats.triangles}
    </div>
  );
}
