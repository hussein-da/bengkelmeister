import { useId } from 'react';
import { MEDAL_LIGHT, MEDAL_METAL, MEDAL_RIBBON } from '../lib/medal';

// große medaille in metalloptik für siegel und zertifikate: schleife, geriffelter rand, lorbeerkranz und geprägte stufenzahl.
// muted: grau, wenn das siegel nicht gültig ist
const CX = 90;
const CY = 150;

const TAIL = 'M58 188 34 254l22-8 14 18 22-66Z';

// punkt auf einem kreis um die mitte der medaille, winkel in grad, 0 ist rechts, 90 unten
const at = (r: number, deg: number) => [CX + r * Math.cos((deg * Math.PI) / 180), CY + r * Math.sin((deg * Math.PI) / 180)];

// lorbeer: zwei zweige von unten nach oben, je blattpaar ein blatt außen und eines innen
const LEAVES = [-1, 1].flatMap((side) =>
  Array.from({ length: 9 }, (_, i) => {
    const deg = 90 + side * (20 + i * 15);
    const [x, y] = at(40, deg);
    return [-1, 1].map((out) => ({ x, y, turn: deg + side * 90 - side * out * 32, out }));
  }).flat(),
);
const branch = (side: number) => {
  const [x1, y1] = at(40, 90 + side * 8);
  const [x2, y2] = at(40, 90 + side * 144);
  return `M${x1} ${y1}A40 40 0 0 ${side > 0 ? 1 : 0} ${x2} ${y2}`;
};

export function LevelMedal({ level, label, muted = false, size = 140, className = 'mx-auto my-2 block' }: { level: number; label: string; muted?: boolean; size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  const url = (name: string) => `url(#${id}-${name})`;
  const m = MEDAL_METAL[Math.min(3, Math.max(1, Math.round(level))) - 1];
  // wechsel aus hell und dunkel wie spiegelndes metall
  const shine = [m.light, m.mid, m.dark, m.mid, m.light, m.mid, m.dark];
  const relief = (dx: number, color: string) => (
    <g transform={`translate(${dx} ${dx})`} fill={color} stroke={color}>
      <path d={branch(-1)} fill="none" strokeWidth="1.4" strokeLinecap="round" />
      <path d={branch(1)} fill="none" strokeWidth="1.4" strokeLinecap="round" />
      {LEAVES.map((l, i) => (
        <path key={i} d="M0 0C3-3.8 9-3.8 13 0 9 3.8 3 3.8 0 0Z" transform={`translate(${l.x} ${l.y}) rotate(${l.turn}) scale(${l.out > 0 ? 0.95 : 0.8})`} stroke="none" />
      ))}
      <text x={CX} y={CY + 18} textAnchor="middle" fontSize="52" fontWeight="800" fontFamily="Georgia, 'Times New Roman', serif" stroke="none">
        {level}
      </text>
    </g>
  );
  return (
    <svg viewBox="20 80 140 194" width={size} height={(size * 194) / 140} role="img" aria-label={label} className={className} style={muted ? { filter: 'grayscale(1) opacity(0.55)' } : undefined}>
      <defs>
        <linearGradient id={`${id}-rim`} x1="0" y1="0" x2="1" y2="1">
          {shine.map((c, i) => (
            <stop key={i} offset={i / 6} stopColor={c} />
          ))}
        </linearGradient>
        <linearGradient id={`${id}-back`} x1="1" y1="1" x2="0" y2="0">
          {shine.map((c, i) => (
            <stop key={i} offset={i / 6} stopColor={c} />
          ))}
        </linearGradient>
        <radialGradient id={`${id}-face`} cx="0.36" cy="0.3" r="0.8">
          <stop offset="0" stopColor={m.light} />
          <stop offset="0.55" stopColor={m.mid} />
          <stop offset="1" stopColor={m.dark} />
        </radialGradient>
        {/* stoff: schatten unter der münze, dazu feine webrippen */}
        <linearGradient id={`${id}-fold`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.1" stopColor={MEDAL_LIGHT.shade} stopOpacity="0.5" />
          <stop offset="0.5" stopColor={MEDAL_LIGHT.shade} stopOpacity="0" />
          <stop offset="1" stopColor={MEDAL_LIGHT.shade} stopOpacity="0.15" />
        </linearGradient>
        <pattern id={`${id}-weave`} width="3" height="3" patternUnits="userSpaceOnUse">
          <path d="M0 0H3" stroke={MEDAL_LIGHT.shine} strokeWidth="1" opacity="0.16" />
        </pattern>
        <filter id={`${id}-shadow`} x="-30%" y="-20%" width="160%" height="150%">
          <feDropShadow dx="0" dy="5" stdDeviation="5" floodColor={MEDAL_LIGHT.shade} floodOpacity="0.35" />
        </filter>
      </defs>

      <g filter={url('shadow')}>
        {/* schleife: zwei bänder mit schwalbenschwanz und heller mittelbahn */}
        {[1, -1].map((side) => (
          <g key={side} transform={side < 0 ? 'matrix(-1 0 0 1 180 0)' : undefined}>
            <path d={TAIL} fill={side > 0 ? MEDAL_RIBBON.back : MEDAL_RIBBON.front} />
            <path d="M68 196 48 250l8-3 5 6 20-54Z" fill={MEDAL_LIGHT.shine} opacity="0.7" />
            <path d={TAIL} fill={url('weave')} />
            <path d={TAIL} fill={url('fold')} />
          </g>
        ))}
        {/* münze: rand, geriffelung, fase und fläche */}
        <circle cx={CX} cy={CY} r="60" fill={url('rim')} stroke={m.dark} strokeWidth="1" />
        <circle cx={CX} cy={CY} r="56.5" fill="none" stroke={m.dark} strokeWidth="4" strokeDasharray="1.2 1.76" opacity="0.55" />
        <circle cx={CX} cy={CY} r="53" fill={url('back')} stroke={m.light} strokeWidth="0.8" />
        <circle cx={CX} cy={CY} r="48.5" fill={url('face')} stroke={m.dark} strokeWidth="0.8" />
      </g>

      {/* prägung: schatten unten rechts, lichtkante oben links, darüber das relief */}
      {relief(1.1, m.dark)}
      {relief(-0.9, m.light)}
      {relief(0, m.mid)}
      <text x={CX} y={CY + 18} textAnchor="middle" fontSize="52" fontWeight="800" fontFamily="Georgia, 'Times New Roman', serif" fill={m.ink} opacity="0.75">
        {level}
      </text>

      {/* glanzlichter */}
      <path d={`M${at(56, 195)}A56 56 0 0 1 ${at(56, 265)}`} fill="none" stroke={MEDAL_LIGHT.shine} strokeWidth="3" strokeLinecap="round" opacity="0.8" />
      <path d={`M${at(51, 20)}A51 51 0 0 1 ${at(51, 62)}`} fill="none" stroke={MEDAL_LIGHT.shine} strokeWidth="1.8" strokeLinecap="round" opacity="0.6" />
    </svg>
  );
}
