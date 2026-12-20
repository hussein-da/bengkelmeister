import { useEffect, useState } from 'react';
import { TOAST_EVENT } from '../lib/toast';
import { Icon } from './Icon';

// zeigt die letzte bestätigung für ein paar sekunden. role=status liest sie vor, ohne den fokus zu verschieben
const SHOW_MS = 3500;

export function ToastHost() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    const onToast = (e: Event) => {
      setMessage((e as CustomEvent<string>).detail);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setMessage(null), SHOW_MS);
    };
    window.addEventListener(TOAST_EVENT, onToast);
    return () => {
      window.removeEventListener(TOAST_EVENT, onToast);
      window.clearTimeout(timer);
    };
  }, []);
  return (
    <div className="toast-host no-print" role="status" aria-live="polite">
      {message && (
        <div className="toast" key={message}>
          <span className="toast-mark" aria-hidden="true">
            <Icon name="check" size={18} />
          </span>
          <span>{message}</span>
        </div>
      )}
    </div>
  );
}
