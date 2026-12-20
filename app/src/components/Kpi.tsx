import type { ReactNode } from 'react';
import { Icon } from './Icon';
import type { IconName } from './Icon';

// Kennzahlen einer Übersicht: zwei Spalten, jede Kachel ist ganz antippbar und führt zur Liste dahinter
// spanLast: bleibt eine einzelne Kachel in der letzten Zeile übrig, füllt sie auf dem Handy die ganze Breite
export function KpiGrid({ children, label, spanLast = false }: { children: ReactNode; label: string; spanLast?: boolean }) {
  return (
    <div role="group" aria-label={label} className={`grid grid-cols-2 gap-3 lg:grid-cols-4 ${spanLast ? '[&>:last-child:nth-child(odd)]:col-span-2 lg:[&>:last-child:nth-child(odd)]:col-span-1' : ''}`}>
      {children}
    </div>
  );
}

// offen: Arbeit wartet (Markenfarbe). attention: ein echtes Problem wie ein abgelaufenes Siegel oder eine überfällige Kontrolle (Rot). ok: erledigt (Grün)
type Tone = 'neutral' | 'open' | 'attention' | 'ok';

// Wert groß, Name klein darüber, darunter ein Satz. Status steht immer als Wort mit Symbol, die Farbe unterstützt nur
export function KpiTile({
  label,
  value,
  hint,
  icon,
  tone = 'neutral',
  area,
  onOpen,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon: IconName;
  tone?: Tone;
  // bereichsfarbe der kachel: ohne angabe blau (reparieren), sonst petrol (lernen), violett (hilfe) oder gold (zertifikat)
  area?: 'learn' | 'help' | 'cert';
  onOpen: () => void;
}) {
  // neutrale hinweise sind kein status und stehen ohne symbol
  const hintIcon: IconName | null = tone === 'attention' ? 'warn' : tone === 'ok' ? 'check' : tone === 'open' ? 'bell' : null;
  const hintColor = tone === 'attention' ? 'text-danger' : tone === 'ok' ? 'text-ok-strong' : tone === 'open' ? 'text-brand' : 'text-ink-soft';
  return (
    <button type="button" className="kpi card card-link !flex flex-col items-start gap-1 text-left" data-area={area} onClick={onOpen}>
      {/* der farbkreis steht über dem titel, nicht daneben: so hat der titel die volle breite und bricht nicht öfter um */}
      <span className="kpi-icon" aria-hidden="true">
        <Icon name={icon} size={16} />
      </span>
      <span className="flex min-h-10 w-full items-center text-sm font-semibold text-ink-soft">
        <span className="min-w-0 flex-1 leading-snug [overflow-wrap:normal] [hyphens:manual]">{label}</span>
      </span>
      <span className="flex w-full items-end justify-between gap-2">
        <span className="kpi-value tabular text-3xl leading-tight font-bold">{value}</span>
        <Icon name="forward" size={18} className="mb-1.5 text-ink-soft" />
      </span>
      {hint && (
        <span className={`flex items-start gap-1 text-sm font-semibold ${hintColor}`}>
          {hintIcon && <Icon name={hintIcon} size={16} className="mt-0.5 shrink-0" />}
          <span className="min-w-0 [overflow-wrap:normal]">{hint}</span>
        </span>
      )}
    </button>
  );
}
