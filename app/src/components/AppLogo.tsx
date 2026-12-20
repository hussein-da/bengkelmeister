import { useId } from 'react';

// umschrift des stempels: der stempel ist ein gegenstand der zertifizierungsstelle in deutschland, er bleibt in jeder sprache gleich
export const STAMP_TEXT = 'BENGKELMEISTER · ZERTIFIZIERUNGSSTELLE · ';

// runder stempel von bengkelmeister: doppelter ring, umschrift, in der mitte zeichen und jahr. dunkelblau (token --color-stamp),
// leicht unregelmäßiger farbauftrag über einen svg-filter (körnung und leichte verzerrung). gedreht wird er im css (.cert-stamp)
export function CertStamp({ size = 132, year, text = STAMP_TEXT, className = '' }: { size?: number; year: string; text?: string; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 200 200" width={size} height={size} aria-hidden="true" className={`cert-stamp shrink-0 ${className}`}>
      <defs>
        {/* die umschrift beginnt und endet unten, der trennpunkt sitzt dort */}
        <path id={`${id}-ring`} d="M100 173a73 73 0 1 1 0-146a73 73 0 1 1 0 146" />
        {/* tinte ungleichmäßig: feines rauschen nimmt stellenweise farbe weg, grobes rauschen verbiegt die kanten leicht */}
        <filter id={`${id}-ink`} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="11" result="grain" />
          <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.5 1.4" result="mask" />
          <feComposite in="SourceGraphic" in2="mask" operator="in" result="inked" />
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4" result="warp" />
          <feDisplacementMap in="inked" in2="warp" scale="3" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
      <g filter={`url(#${id}-ink)`} fill="currentColor" stroke="currentColor">
        {/* doppelter außenring, innenring um zeichen und jahr */}
        <circle cx="100" cy="100" r="95" fill="none" strokeWidth="4" />
        <circle cx="100" cy="100" r="88" fill="none" strokeWidth="1.5" />
        <circle cx="100" cy="100" r="58" fill="none" strokeWidth="2" />
        <text fontSize="13.5" fontWeight="800" stroke="none" letterSpacing="0.5">
          <textPath href={`#${id}-ring`} textLength="452" lengthAdjust="spacing">
            {text}
          </textPath>
        </text>
        {/* zeichen aus der kopfzeile, einfarbig wie ein abdruck: das m bleibt papierweiß */}
        <g transform="translate(76 52) scale(1)">
          <path d="M24 3.5 41.8 13.75v20.5L24 44.5 6.2 34.25v-20.5Z" strokeWidth="5" strokeLinejoin="round" />
          <path d="M15 31.5V17l9 10 9-10v14.5" fill="none" className="stroke-surface" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <text x="100" y="134" textAnchor="middle" fontSize="22" fontWeight="800" stroke="none" letterSpacing="2">
          {year}
        </text>
        {/* sterne links und rechts des jahres, wie bei amtlichen stempeln */}
        <text x="58" y="134" textAnchor="middle" fontSize="12" stroke="none">
          ★
        </text>
        <text x="142" y="134" textAnchor="middle" fontSize="12" stroke="none">
          ★
        </text>
      </g>
    </svg>
  );
}

// handschriftliche unterschrift des meisters als svg-pfad (erfundene person, kein abbild einer echten unterschrift).
// dunkelblaue tinte (--color-pen), leicht schräg. die pfade sind als zug geschrieben: initiale, punkt, nachname, schwung
export function Signature({ label, className = '' }: { label: string; className?: string }) {
  return (
    <svg viewBox="0 0 260 92" role="img" aria-label={label} className={`cert-signature ${className}`}>
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        {/* a: zwei schräge striche und ein querstrich, der in den namen hinüberzieht */}
        <path d="M12 70C20 52 28 32 37 13c2-4 5-3 6 2 3 17 6 36 12 55" strokeWidth="2.6" />
        <path d="M21 50c12-5 26-7 44-5" strokeWidth="2" />
        <path d="M63 66.5a1.6 1.6 0 1 0 .1 0" strokeWidth="3" />
        {/* k mit langem schaft und schwung in die kleinbuchstaben */}
        <path d="M86 16c-2 17-5 36-9 56" strokeWidth="2.6" />
        <path d="M104 21C95 33 88 41 82 46c8 3 17 13 23 23" strokeWidth="2.3" />
        {/* rämer als fließende welle */}
        <path
          d="M105 69c3-13 7-19 11-17 3 2 0 10 4 10 6 0 8-12 14-12 6 0 2 16 8 14 6-2 8-14 12-14 4 0 2 14 6 12 4-2 6-12 10-12 4 0 2 14 6 12 6-4 8-10 14-10 6 0 4 10-2 10-4 0-2-6 6-6 8 0 10 6 16 2 4-3 6-8 10-6 4 2 0 10 6 8 6-2 10-10 18-12"
          strokeWidth="2"
        />
        {/* umlaut-punkte über dem ä */}
        <path d="M128 37l3-1.5M136 36l3-1.5" strokeWidth="2.4" />
        {/* unterstrich als schwung */}
        <path d="M36 82c52-7 120-11 214-17" strokeWidth="1.6" />
      </g>
    </svg>
  );
}

// zeichen von bengkelmeister in der kopfzeile: sechskantmutter (bengkel, werkstatt) mit einem m (meister).
// gefüllt in der hauptfarbe, damit es zum design des herstellers passt
export function AppMark({ size = 32, label }: { size?: number; label?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} className="shrink-0">
      <AppGlyph />
    </svg>
  );
}

// dieselben formen ohne eigenes svg, im feld von 48 mal 48, für zeichen in anderen grafiken (siegel-emblem)
export function AppGlyph() {
  return (
    <>
      <path d="M24 3.5 41.8 13.75v20.5L24 44.5 6.2 34.25v-20.5Z" className="fill-brand stroke-brand" strokeWidth="5" strokeLinejoin="round" />
      <path d="M15 31.5V17l9 10 9-10v14.5" fill="none" className="stroke-brand-ink" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}
