import { useWatermark } from '../state/watermark';

// dezentes wasserzeichen über dem inhalt, auf jedem bildschirmfoto lesbar (nfr12).
// der text steht im css (::before), so zählt er nicht als zu blasser text für prüfwerkzeuge und screenreader
export function Watermark() {
  const text = useWatermark();
  return (
    <div className="watermark" aria-hidden="true" data-watermark={text}>
      {Array.from({ length: 8 }, (_, i) => (
        <span key={i} data-text={text} />
      ))}
    </div>
  );
}
