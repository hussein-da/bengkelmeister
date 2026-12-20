// eigene kleine zeichnungen für leerzustände. farben nur über tokens, damit hell, dunkel und herstellerfarbe passen
const ART = {
  // klemmbrett mit haken: alles erledigt
  check: (
    <>
      <rect x="30" y="16" width="36" height="50" rx="5" />
      <rect x="40" y="11" width="16" height="10" rx="3" />
      <path className="art-accent" d="M39 43l7 7 12-14" />
    </>
  ),
  // aufgeschlagene anleitung: noch keine anleitungen
  book: (
    <>
      <path d="M48 24c-7-5-16-6-26-4v40c10-2 19-1 26 4 7-5 16-6 26-4V20c-10-2-19-1-26 4zM48 24v40" />
      <path className="art-accent" d="M56 33h10M56 41h10" />
    </>
  ),
  // ablagekorb: nichts da
  inbox: (
    <>
      <path d="M22 44l8-24h36l8 24v18a4 4 0 0 1-4 4H26a4 4 0 0 1-4-4z" />
      <path className="art-accent" d="M22 44h16l4 8h12l4-8h16" />
    </>
  ),
  // uhr mit zeiger: noch kein verlauf
  history: (
    <>
      <circle cx="48" cy="39" r="26" />
      <path className="art-accent" d="M48 25v14l10 7" />
    </>
  ),
};

export type ArtName = keyof typeof ART;

export const hasArt = (name: string): name is ArtName => name in ART;

export function EmptyArt({ name }: { name: ArtName }) {
  return (
    <svg className="empty-art" viewBox="0 0 96 80" aria-hidden="true" focusable="false">
      <ellipse className="art-ground" cx="48" cy="68" rx="38" ry="7" />
      {ART[name]}
    </svg>
  );
}
