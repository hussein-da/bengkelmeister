import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { useT } from '../state/settings';
import { Icon } from './Icon';

// bottom-sheet über das native dialog-element: fokus bleibt im fenster, escape und tipp daneben schließen
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode }) {
  const { t } = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="sheet no-print"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        // tipp auf den abgedunkelten hintergrund
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="sheet-grip" aria-hidden="true" />
      <div className="flex items-center gap-2 px-5 pt-2">
        <h2 id={titleId} className="min-w-0 flex-1 text-lg font-bold">
          {title}
        </h2>
        <button type="button" className="icon-btn -mr-2" aria-label={t('common.close')} onClick={onClose}>
          <Icon name="x" />
        </button>
      </div>
      <div className="space-y-5 px-5 pt-2 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">{children}</div>
    </dialog>
  );
}
