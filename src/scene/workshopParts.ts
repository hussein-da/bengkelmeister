import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Euler, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROOM } from '../lib/uji';

// feste teile der jury-werkstatt (UjiWorkshop): maschinen an den wänden, stützen, kranbahn, lampen, fenster, rolltor.
// koordinaten wie TrainingAids.Workshop: mitte des raums, halbe breite R. alles zu wenigen meshes zusammengefasst

export const ROOM_R = ROOM.half;

type V3 = [number, number, number];
export interface Part {
  // box: breite, höhe, tiefe. cyl: radius oben, höhe, radius unten
  shape: 'box' | 'cyl';
  size: V3;
  pos: V3;
  rot?: V3;
  color: string;
  // leuchtet selbst (fenster, lampen, signalsäule), ohne licht und schatten
  glow?: boolean;
}

const box = (size: V3, pos: V3, color: string, rot?: V3, glow?: boolean): Part => ({ shape: 'box', size, pos, color, rot, glow });
const cyl = (r: number, h: number, pos: V3, color: string, rot?: V3, glow?: boolean, r2 = r): Part => ({ shape: 'cyl', size: [r, h, r2], pos, color, rot, glow });

const STEEL = '#3f4a57';
const GREY = '#6b7280';
const DARK = '#1f2937';
const YELLOW = '#f2c200';
const GREEN_ON = '#22c55e';

// signalsäule: grün leuchtet (maschine läuft normal), gelb und rot aus
function andon(x: number, y: number, z: number): Part[] {
  return [
    cyl(0.012, 0.25, [x, y + 0.125, z], GREY),
    cyl(0.045, 0.09, [x, y + 0.3, z], '#7f1d1d'),
    cyl(0.045, 0.09, [x, y + 0.39, z], '#78590b'),
    cyl(0.045, 0.09, [x, y + 0.48, z], GREEN_ON, undefined, true),
    cyl(0.03, 0.03, [x, y + 0.54, z], DARK),
  ];
}

export function workshopParts(R = ROOM_R): Part[] {
  const p: Part[] = [];
  const back = -R;
  const front = R;

  // fensterband oben an der rückwand und den seiten: tageslicht
  for (let x = -5; x <= 5; x += 2) p.push(box([1.7, 0.7, 0.02], [x, 3.75, back + 0.03], '#dbeafe', undefined, true));
  for (const z of [-3, 1, 4]) {
    p.push(box([0.02, 0.7, 1.7], [-R + 0.03, 3.75, z], '#dbeafe', undefined, true));
    p.push(box([0.02, 0.7, 1.7], [R - 0.03, 3.75, z], '#dbeafe', undefined, true));
  }

  // stahlstützen an den wänden mit gelb-schwarzem anfahrschutz
  for (const [x, z] of [
    [-4, back + 0.18],
    [0, back + 0.18],
    [4, back + 0.18],
    [-4, front - 0.18],
    [4, front - 0.18],
  ] as const) {
    p.push(box([0.3, 4.5, 0.3], [x, 2.25, z], STEEL));
    p.push(box([0.36, 0.5, 0.36], [x, 0.25, z], YELLOW));
    p.push(box([0.37, 0.1, 0.37], [x, 0.2, z], DARK));
    p.push(box([0.37, 0.1, 0.37], [x, 0.4, z], DARK));
  }

  // kranbahn unter der decke: zwei schienen, eine brücke, katze mit haken (hängt hinten links, nicht über dem kopf)
  for (const z of [-4.6, 4.6]) p.push(box([2 * R, 0.25, 0.22], [0, 4.15, z], YELLOW));
  p.push(box([0.35, 0.3, 9.2], [-3.2, 3.95, 0], '#d4a106'));
  p.push(box([0.5, 0.3, 0.5], [-3.2, 3.65, -4.2], DARK));
  p.push(cyl(0.012, 1.2, [-3.12, 2.9, -4.2], GREY));
  p.push(cyl(0.012, 1.2, [-3.28, 2.9, -4.2], GREY));
  p.push(box([0.2, 0.18, 0.12], [-3.2, 2.25, -4.2], '#c62828'));
  p.push(cyl(0.045, 0.04, [-3.2, 2.08, -4.2], DARK, [Math.PI / 2, 0, 0], false, 0.045));

  // hängelampen: schirm dunkel, leuchtfläche hell
  for (const x of [-2.5, 2.5]) {
    for (const z of [-2.2, 2.2]) {
      p.push(cyl(0.008, 0.9, [x, 4.05, z], DARK));
      p.push(cyl(0.08, 0.22, [x, 3.5, z], '#374151', undefined, false, 0.32));
      p.push(cyl(0.3, 0.01, [x, 3.385, z], '#fff7d6', undefined, true));
    }
  }

  // kabelpritschen an den seitenwänden
  for (const x of [-R + 0.25, R - 0.25]) p.push(box([0.3, 0.06, 2 * R - 0.6], [x, 3.1, 0], GREY));

  // drehmaschine an der rückwand rechts, mit signalsäule
  {
    const z = back + 0.75;
    const x = 3.4;
    p.push(box([0.35, 0.8, 0.55], [x - 0.95, 0.4, z], STEEL));
    p.push(box([0.35, 0.8, 0.55], [x + 0.95, 0.4, z], STEEL));
    p.push(box([2.3, 0.22, 0.5], [x, 0.91, z], '#4b5563'));
    p.push(box([0.55, 0.5, 0.55], [x - 0.85, 1.27, z], '#2f6f4f'));
    p.push(box([0.3, 0.3, 0.35], [x + 0.85, 1.17, z], '#2f6f4f'));
    p.push(box([0.35, 0.2, 0.4], [x - 0.1, 1.12, z + 0.02], '#2f6f4f'));
    p.push(box([1.9, 0.03, 0.02], [x, 0.98, z + 0.27], '#9ca3af'));
    p.push(box([1.6, 0.9, 0.02], [x, 1.55, z - 0.3], '#2f6f4f'));
    p.push(...andon(x + 1.1, 1.0, z - 0.2));
  }

  // säulenbohrmaschine an der rechten wand, hinten
  {
    const x = R - 0.6;
    const z = -4.3;
    p.push(box([0.6, 0.08, 0.5], [x, 0.04, z], DARK));
    p.push(cyl(0.06, 1.7, [x + 0.12, 0.89, z], '#4b5563'));
    p.push(box([0.45, 0.05, 0.4], [x - 0.05, 0.8, z], '#4b5563'));
    p.push(box([0.32, 0.35, 0.55], [x + 0.05, 1.8, z], '#2f6f4f'));
    p.push(cyl(0.035, 0.25, [x - 0.08, 1.5, z], '#9ca3af'));
    p.push(...andon(x + 0.15, 2.0, z + 0.15));
  }

  // kompressor an der linken wand: liegender kessel, motor, schutzgitter
  {
    const x = -R + 0.55;
    const z = 1.6;
    p.push(cyl(0.3, 1.3, [x, 0.42, z], '#b91c1c', [Math.PI / 2, 0, 0]));
    p.push(box([0.4, 0.3, 0.45], [x, 0.87, z - 0.25], DARK));
    p.push(box([0.3, 0.32, 0.3], [x, 0.88, z + 0.35], '#374151'));
    for (const dz of [-0.45, 0.45]) p.push(box([0.5, 0.12, 0.08], [x, 0.06, z + dz], DARK));
  }

  // ölfässer an der linken wand, vorn
  for (const [dx, dz, color] of [
    [0, 0, '#1d4ed8'],
    [0, 0.65, '#1d4ed8'],
    [0.62, 0.3, '#b91c1c'],
  ] as const) {
    p.push(cyl(0.29, 0.88, [-R + 0.45 + dx, 0.44, 3.9 + dz], color));
    p.push(cyl(0.295, 0.03, [-R + 0.45 + dx, 0.3, 3.9 + dz], '#111827'));
    p.push(cyl(0.295, 0.03, [-R + 0.45 + dx, 0.6, 3.9 + dz], '#111827'));
  }

  // werkzeugwagen neben der werkbank, schraubstock auf der werkbank
  p.push(box([0.6, 0.85, 0.45], [-R + 0.5, 0.45, 0.1], '#c62828'));
  for (const y of [0.25, 0.45, 0.65]) p.push(box([0.56, 0.02, 0.02], [-R + 0.5, y, 0.33], '#e5e7eb'));
  p.push(box([0.18, 0.14, 0.12], [-R + 0.4, 1.02, -2.2], '#1e3a8a'));

  // rolltor in der vorderwand mit lamellen und gelb-schwarzen pollern
  {
    const x = 1.5;
    const z = front - 0.03;
    p.push(box([3.6, 3.3, 0.04], [x, 1.65, z], '#9ca3af'));
    for (let y = 0.25; y < 3.3; y += 0.25) p.push(box([3.6, 0.025, 0.05], [x, y, z - 0.01], '#6b7280'));
    p.push(box([3.9, 0.35, 0.3], [x, 3.45, z - 0.12], DARK));
    for (const dx of [-1.95, 1.95]) {
      p.push(cyl(0.08, 1.0, [x + dx, 0.5, z - 0.3], YELLOW));
      p.push(cyl(0.082, 0.12, [x + dx, 0.6, z - 0.3], DARK));
      p.push(cyl(0.082, 0.12, [x + dx, 0.85, z - 0.3], DARK));
    }
  }

  // wanduhr an der rückwand: zifferblatt, zwei zeiger (zehn nach zehn)
  p.push(cyl(0.25, 0.04, [-4.6, 2.9, back + 0.04], '#f9fafb', [Math.PI / 2, 0, 0]));
  p.push(cyl(0.265, 0.03, [-4.6, 2.9, back + 0.03], DARK, [Math.PI / 2, 0, 0]));
  p.push(box([0.02, 0.15, 0.01], [-4.64, 2.95, back + 0.07], DARK, [0, 0, 0.9]));
  p.push(box([0.015, 0.2, 0.01], [-4.53, 2.96, back + 0.07], DARK, [0, 0, -1.0]));

  return p;
}

// teile zu einem mesh mit eckfarben zusammenfassen (ein zeichenaufruf je material)
export function mergeParts(parts: Part[]): BufferGeometry | null {
  if (!parts.length) return null;
  const m = new Matrix4();
  const q = new Quaternion();
  const c = new Color();
  const geos = parts.map((part) => {
    const g = part.shape === 'box' ? new BoxGeometry(...part.size) : new CylinderGeometry(part.size[0], part.size[2], part.size[1], 20);
    m.compose(new Vector3(...part.pos), q.setFromEuler(new Euler(...(part.rot ?? [0, 0, 0]))), new Vector3(1, 1, 1));
    g.applyMatrix4(m);
    // set() rechnet hex aus srgb in den linearen arbeitsfarbraum um
    c.set(part.color);
    const n = g.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    return g;
  });
  const merged = mergeGeometries(geos);
  for (const g of geos) g.dispose();
  return merged;
}

