import type { ReactNode } from 'react';

// siegel-emblem mit der kennung eines zertifikats oder siegels: eine runde plakette mit dem logo liegt auf dem linken ende des schilds,
// das schild läuft darunter durch. logo und kennung bilden so ein zeichen statt zwei nebeneinander.
// das schild: rahmen mit abgeflachten ecken in der hauptfarbe, drei balken, wortmarke und darunter die id.
// die id ist dieselbe wie auf der prüfseite, sie lässt sich also vergleichen.
// mark: zeichen im feld von 48 mal 48 (AppGlyph), markLabel nennt es für screenreader
export function CertId({ id, label, mark, markLabel, className = '' }: { id: string; label: string; mark: ReactNode; markLabel: string; className?: string }) {
  return (
    <svg viewBox="0 0 504 184" role="img" aria-label={`${markLabel}, ${label}: ${id}`} className={`cert-id ${className}`}>
      {/* schild, das linke ende liegt unter der plakette */}
      <path d="M120 26 H466 L496 56 V128 L466 158 H120 Z" className="fill-surface stroke-brand" strokeWidth="6" strokeLinejoin="round" />
      {/* drei schräge balken laufen von der plakette zur wortmarke */}
      {[0, 22, 44].map((dx) => (
        <path key={dx} d={`M${198 + dx} 48 h15 l-4 36 h-15 Z`} className="fill-brand" />
      ))}
      <text x="264" y="76" fontSize="26" fontWeight="800" fontStyle="italic" letterSpacing="-0.5" className="fill-ink">
        BengkelMeister
      </text>
      <text x="194" y="112" fontSize="14" fontWeight="700" letterSpacing="1.4" className="fill-ink-soft">
        {label.toUpperCase()}
      </text>
      <text x="194" y="140" fontSize="20" fontWeight="700" letterSpacing="0.5" fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" className="fill-ink">
        {id}
      </text>
      {/* plakette: schmaler freiraum trennt sie vom rahmen des schilds, doppelter ring wie beim siegel */}
      <circle cx="92" cy="92" r="91" className="fill-surface" />
      <circle cx="92" cy="92" r="84" className="fill-surface stroke-brand" strokeWidth="6" />
      <circle cx="92" cy="92" r="74" className="fill-brand-soft stroke-brand" strokeWidth="2" />
      <g transform="translate(44 44) scale(2)">{mark}</g>
    </svg>
  );
}
