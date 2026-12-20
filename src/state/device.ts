import { useCallback, useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import { deviceQuaternion } from '../lib/orientation';
import type { Quat } from '../lib/types';

type OrientationCtor = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

// fragt auf dem iphone nach dem lagesensor, das muss aus einem tippen heraus passieren
export async function requestOrientationPermission(): Promise<boolean> {
  if (typeof DeviceOrientationEvent === 'undefined') return false;
  const ctor = DeviceOrientationEvent as OrientationCtor;
  if (typeof ctor.requestPermission === 'function') {
    try {
      return (await ctor.requestPermission()) === 'granted';
    } catch {
      return false;
    }
  }
  return true;
}

// lage des geräts als kameradrehung, null solange keine werte ankommen
export function useDeviceOrientation(enabled: boolean): MutableRefObject<Quat | null> {
  const ref = useRef<Quat | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const on = (e: DeviceOrientationEvent) => {
      if (e.alpha === null || e.beta === null || e.gamma === null) return;
      ref.current = deviceQuaternion(e.alpha, e.beta, e.gamma, screen.orientation?.angle ?? 0);
    };
    window.addEventListener('deviceorientation', on);
    return () => window.removeEventListener('deviceorientation', on);
  }, [enabled]);
  return ref;
}

export type CameraState = 'off' | 'starting' | 'on' | 'denied';

// rückkamera als hintergrundbild
export function useCamera() {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [state, setState] = useState<CameraState>('off');

  const start = useCallback(async (): Promise<boolean> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setState('denied');
      return false;
    }
    setState('starting');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      stream.current = s;
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play().catch(() => undefined);
      }
      setState('on');
      return true;
    } catch {
      setState('denied');
      return false;
    }
  }, []);

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setState('off');
  }, []);

  useEffect(() => stop, [stop]);
  return { video, state, start, stop };
}

// ob webxr-ar auf diesem gerät angeboten wird, zum beispiel chrome auf android
export function useArSupport(): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const xr = (navigator as Navigator & { xr?: { isSessionSupported: (m: string) => Promise<boolean> } }).xr;
    xr?.isSessionSupported('immersive-ar').then(setOk, () => setOk(false));
  }, []);
  return ok;
}
