import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { Notice } from './ui';
import { useT } from '../state/settings';

interface Detector {
  detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]>;
}
type DetectorClass = new (o: { formats: string[] }) => Detector;

// kamera-scan: barcodedetector, wo der browser ihn hat, sonst jsqr (lokal gebündelt, auch offline).
// onCode gibt true zurück, wenn der code zu einer maschine gehört, dann endet der scan
export function ScanCamera({ onCode, onClose }: { onCode: (text: string) => boolean; onClose: () => void }) {
  const { t } = useT();
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<'denied' | 'missing' | null>(null);
  const [foreign, setForeign] = useState(false);
  const handler = useRef(onCode);
  handler.current = onCode;

  useEffect(() => {
    let alive = true;
    let timer = 0;
    let stream: MediaStream | null = null;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('missing');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      } catch (e) {
        const name = (e as DOMException).name;
        setError(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'missing');
        return;
      }
      const v = video.current;
      if (!alive || !v) return stop();
      v.srcObject = stream;
      await v.play().catch(() => undefined);

      const Native = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
      const detector = Native ? new Native({ formats: ['qr_code'] }) : null;
      const jsQR = detector ? null : (await import('jsqr')).default;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      const tick = async () => {
        if (!alive) return;
        let text: string | null = null;
        if (v.readyState >= 2 && v.videoWidth > 0) {
          if (detector) {
            text = (await detector.detect(v).catch(() => []))[0]?.rawValue ?? null;
          } else if (jsQR && ctx) {
            // kleineres bild reicht und spart akku
            const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
            canvas.width = Math.round(v.videoWidth * scale);
            canvas.height = Math.round(v.videoHeight * scale);
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            text = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
          }
        }
        if (!alive) return;
        if (text) {
          if (handler.current(text)) return;
          setForeign(true);
        }
        timer = window.setTimeout(() => void tick(), 200);
      };
      void tick();
    };
    void start();
    return () => {
      alive = false;
      window.clearTimeout(timer);
      stop();
    };
  }, []);

  return (
    <div className="space-y-2">
      {error ? (
        <Notice tone="warn">{t(error === 'denied' ? 'machine.cameraDenied' : 'machine.cameraMissing')}</Notice>
      ) : (
        <div className="scan-view">
          <video ref={video} muted playsInline aria-label={t('machine.scanning')} />
          <span className="scan-frame" aria-hidden="true" />
          <p className="scan-hint" role="status">
            {t('machine.scanning')}
          </p>
        </div>
      )}
      {foreign && !error && <Notice tone="warn">{t('machine.notMachineCode')}</Notice>}
      <button type="button" className="btn w-full" onClick={onClose}>
        <Icon name="x" />
        {t('machine.stopScan')}
      </button>
    </div>
  );
}
