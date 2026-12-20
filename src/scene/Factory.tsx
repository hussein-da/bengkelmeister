import { useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { Color, InstancedMesh, MeshStandardMaterial, Object3D, SpriteMaterial } from 'three';
import type { Mesh, PointLight } from 'three';
import { RoomLight } from './RoomLight';
import { VM_PART_IDS as PART_IDS } from '../lib/types';
import type { Lang, VmPartId } from '../lib/types';
import { Machine } from './Machine';
import type { PartRegistry } from './Machine';
import { labelTexture, updateLabel } from './labels';

export type Quality = 'high' | 'low';

type Vec = [number, number, number];

// gemeinsame materialien der halle, damit der zeichenaufwand klein bleibt
function useHallMaterials() {
  return useMemo(
    () => ({
      floor: new MeshStandardMaterial({ color: '#a7afb6', roughness: 0.85, metalness: 0.05 }),
      wall: new MeshStandardMaterial({ color: '#dfe4e8', roughness: 0.95 }),
      wallDark: new MeshStandardMaterial({ color: '#7f8b96', roughness: 0.9 }),
      steel: new MeshStandardMaterial({ color: '#8d99a5', roughness: 0.45, metalness: 0.7 }),
      yellow: new MeshStandardMaterial({ color: '#f2c200', roughness: 0.7 }),
      lamp: new MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 1.4 }),
      carton: new MeshStandardMaterial({ color: '#b98f5a', roughness: 0.9 }),
      cartonLight: new MeshStandardMaterial({ color: '#cfa873', roughness: 0.9 }),
      pallet: new MeshStandardMaterial({ color: '#8a6a43', roughness: 0.95 }),
      blue: new MeshStandardMaterial({ color: '#2d6aa8', roughness: 0.6 }),
    }),
    [],
  );
}

function B({ pos, size, mat, rot }: { pos: Vec; size: Vec; mat: MeshStandardMaterial; rot?: Vec }) {
  return (
    <mesh position={pos} rotation={rot} material={mat} receiveShadow>
      <boxGeometry args={size} />
    </mesh>
  );
}

function Hall({ title }: { title: string }) {
  const m = useHallMaterials();
  const sign = useMemo(
    () => labelTexture(title, { width: 1024, height: 160, size: 84, bg: '#1f4e79', fg: '#ffffff', radius: 20 }),
    [title],
  );
  useEffect(() => () => sign.dispose(), [sign]);
  const lampXs = [-4, 0, 4];
  return (
    <group>
      <B pos={[0.5, -0.05, -1]} size={[18, 0.1, 14]} mat={m.floor} />
      <B pos={[0.5, 6.1, -1]} size={[18, 0.2, 14]} mat={m.wall} />
      <B pos={[0.5, 3, -6]} size={[18, 6, 0.2]} mat={m.wall} />
      <B pos={[-8.5, 3, -1]} size={[0.2, 6, 14]} mat={m.wall} />
      <B pos={[9.5, 3, -1]} size={[0.2, 6, 14]} mat={m.wall} />
      {[-6, 2.5, 8].map((x) => (
        <B key={x} pos={[x, 3, -5.8]} size={[0.5, 6, 0.4]} mat={m.wallDark} />
      ))}
      {lampXs.flatMap((x) =>
        [-3, 1.5].map((z) => <B key={`${x}-${z}`} pos={[x, 5.9, z]} size={[1.8, 0.08, 0.5]} mat={m.lamp} />),
      )}
      {/* sicherheitsmarkierung um die maschine */}
      <B pos={[0.55, 0.004, 1.6]} size={[6.2, 0.01, 0.1]} mat={m.yellow} />
      <B pos={[0.55, 0.004, -1.4]} size={[6.2, 0.01, 0.1]} mat={m.yellow} />
      <B pos={[-2.55, 0.004, 0.1]} size={[0.1, 0.01, 3.1]} mat={m.yellow} />
      <B pos={[3.65, 0.004, 0.1]} size={[0.1, 0.01, 3.1]} mat={m.yellow} />
      {/* regal links */}
      <B pos={[-7.2, 1, -4.8]} size={[0.08, 2, 0.08]} mat={m.blue} />
      <B pos={[-5.2, 1, -4.8]} size={[0.08, 2, 0.08]} mat={m.blue} />
      {[0.5, 1.2, 1.9].map((y) => (
        <B key={y} pos={[-6.2, y, -4.8]} size={[2.1, 0.05, 0.6]} mat={m.blue} />
      ))}
      {[-6.8, -6.2, -5.6].map((x) => (
        <B key={x} pos={[x, 0.78, -4.8]} size={[0.45, 0.4, 0.45]} mat={m.carton} />
      ))}
      {[-6.6, -5.8].map((x) => (
        <B key={x} pos={[x, 1.48, -4.8]} size={[0.5, 0.4, 0.45]} mat={m.cartonLight} />
      ))}
      {/* palette mit kartons rechts */}
      <B pos={[5.6, 0.08, -3.4]} size={[1.2, 0.16, 0.8]} mat={m.pallet} />
      {[
        [5.35, 0.38, -3.4],
        [5.85, 0.38, -3.4],
        [5.35, 0.78, -3.4],
        [5.85, 0.78, -3.4],
      ].map((p, i) => (
        <B key={i} pos={p as Vec} size={[0.48, 0.38, 0.7]} mat={i % 2 ? m.carton : m.cartonLight} />
      ))}
      {/* rohre an der rückwand */}
      <mesh position={[0.5, 4.9, -5.7]} rotation={[0, 0, Math.PI / 2]} material={m.steel}>
        <cylinderGeometry args={[0.09, 0.09, 18, 10]} />
      </mesh>
      <mesh position={[0.5, 4.5, -5.7]} rotation={[0, 0, Math.PI / 2]} material={m.steel}>
        <cylinderGeometry args={[0.06, 0.06, 18, 10]} />
      </mesh>
      <mesh position={[0.5, 3.7, -5.88]}>
        <planeGeometry args={[5.2, 0.8125]} />
        <meshBasicMaterial map={sign} toneMapped={false} />
      </mesh>
    </group>
  );
}

const PACKAGES = 12;
const BELT_START = 0.55;
const BELT_LENGTH = 1.55;
const BELT_Y = 0.405;
const SLATS = 24;

interface LifeProps {
  registry: PartRegistry;
  faulted: boolean;
  quality: Quality;
  lang: Lang;
}

// bewegte teile: band, pakete, siegelbacken, folienrolle, störung und alarm
function MachineLife({ registry, faulted, quality, lang }: LifeProps) {
  const faultRef = useRef(faulted);
  faultRef.current = faulted;
  const packages = useRef<InstancedMesh>(null);
  const slats = useRef<InstancedMesh>(null);
  const jam = useRef<Mesh>(null);
  const red = useRef<MeshStandardMaterial>(null);
  const green = useRef<MeshStandardMaterial>(null);
  const light = useRef<PointLight>(null);
  const cached = useRef<{ jawA?: Object3D; jawB?: Object3D; spin?: Object3D }>({});
  const life = useRef({ speed: 1, belt: 0, jaw: 0, jam: 0, t: 0 });
  const dummy = useMemo(() => new Object3D(), []);

  const display = useMemo(() => labelTexture('RUN', { width: 256, height: 128, size: 80, bg: '#17653a', fg: '#ffffff', radius: 12 }), []);
  useEffect(() => () => display.dispose(), [display]);
  useEffect(() => {
    updateLabel(display, faulted ? 'E-204' : 'RUN', { width: 256, height: 128, size: 80, bg: faulted ? '#b3261e' : '#17653a', fg: '#ffffff', radius: 12 });
  }, [faulted, display]);

  // farben der pakete einmal setzen
  useEffect(() => {
    const mesh = packages.current;
    if (!mesh) return;
    const palette = ['#e9b949', '#d9663d', '#4b8bbf', '#7bb661'];
    for (let i = 0; i < PACKAGES; i++) mesh.setColorAt(i, new Color(palette[i % palette.length]));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, []);

  // schatten nur in der hohen qualität
  useEffect(() => {
    if (quality !== 'high') return;
    for (const id of PART_IDS) {
      registry.current[id]?.traverse((o) => {
        const mesh = o as Mesh;
        if (mesh.isMesh) {
          const mat = mesh.material as MeshStandardMaterial;
          mesh.castShadow = !mat.transparent;
          mesh.receiveShadow = true;
        }
      });
    }
  }, [quality, registry]);

  void lang;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const s = life.current;
    const stopped = faultRef.current;
    s.t += dt;
    s.speed += ((stopped ? 0 : 1) - s.speed) * Math.min(1, dt * (stopped ? 6 : 1.5));
    s.belt += s.speed * dt * 0.35;
    s.jaw += s.speed * dt * 8;
    s.jam += ((stopped ? 1 : 0) - s.jam) * Math.min(1, dt * (stopped ? 1.2 : 5));

    // siegelbacken fahren zusammen und auseinander
    const g = registry.current;
    const c = cached.current;
    if (!c.jawA && g.sealing_jaws) {
      c.jawA = g.sealing_jaws.getObjectByName('jawA') ?? undefined;
      c.jawB = g.sealing_jaws.getObjectByName('jawB') ?? undefined;
    }
    if (!c.spin && g.foil_roll) c.spin = g.foil_roll.getObjectByName('spin') ?? undefined;
    const close = 0.5 + 0.5 * Math.sin(s.jaw);
    if (c.jawA) c.jawA.position.z = -0.045 * close;
    if (c.jawB) c.jawB.position.z = 0.045 * close;
    if (c.spin) c.spin.rotation.z -= dt * 1.2 * s.speed;

    // pakete wandern über das band und fallen am ende in die kiste
    const pm = packages.current;
    if (pm) {
      const gap = BELT_LENGTH / PACKAGES;
      for (let i = 0; i < PACKAGES; i++) {
        const u = (s.belt + i * gap) % BELT_LENGTH;
        // nahe am rohr fällt das paket auf das band, am ende fällt es in die kiste
        const fall = Math.min(1, Math.max(0, 1 - u / 0.15));
        const drop = Math.min(1, Math.max(0, u - (BELT_LENGTH - 0.12)) / 0.12);
        dummy.position.set(BELT_START + u, BELT_Y + 0.05 + fall * 0.22 - drop * 0.3, 0.1);
        dummy.rotation.set(0, 0, fall * 0.4 - drop * 0.5);
        dummy.scale.set(1, 1 - fall * 0.2, 1);
        dummy.updateMatrix();
        pm.setMatrixAt(i, dummy.matrix);
      }
      pm.instanceMatrix.needsUpdate = true;
    }
    const sl = slats.current;
    if (sl) {
      const pitch = 1.6 / SLATS;
      for (let i = 0; i < SLATS; i++) {
        dummy.position.set(0.52 + ((s.belt * 1 + i * pitch) % 1.6), BELT_Y + 0.016, 0.1);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        sl.setMatrixAt(i, dummy.matrix);
      }
      sl.instanceMatrix.needsUpdate = true;
    }

    // stau am forming-rohr: ein zu langer beutel wächst unter den backen
    const jamMesh = jam.current;
    if (jamMesh) {
      jamMesh.visible = s.jam > 0.02;
      jamMesh.scale.y = Math.max(0.01, s.jam);
      jamMesh.position.y = BELT_Y + 0.17 * s.jam;
      jamMesh.rotation.z = 0.12 * s.jam;
    }

    // alarm: rotes licht pulsiert, grün geht aus
    const pulse = 0.5 + 0.5 * Math.sin(s.t * 7);
    if (red.current) red.current.emissiveIntensity = stopped ? 0.4 + 2.2 * pulse : 0.05;
    if (green.current) green.current.emissiveIntensity = stopped ? 0.05 : 1.2;
    if (light.current) light.current.intensity = stopped ? 14 * pulse : 0;
  });

  return (
    <group>
      {/* ständer und rahmen des bandes */}
      <instancedMesh ref={packages} args={[undefined, undefined, PACKAGES]} frustumCulled={false}>
        <boxGeometry args={[0.26, 0.1, 0.16]} />
        <meshStandardMaterial roughness={0.5} metalness={0.3} />
      </instancedMesh>
      <instancedMesh ref={slats} args={[undefined, undefined, SLATS]} frustumCulled={false}>
        <boxGeometry args={[0.03, 0.012, 0.3]} />
        <meshStandardMaterial color="#59626c" roughness={0.8} />
      </instancedMesh>
      <mesh ref={jam} position={[0.3, BELT_Y, 0.1]} visible={false}>
        <boxGeometry args={[0.22, 0.34, 0.14]} />
        <meshStandardMaterial color="#e9b949" roughness={0.5} metalness={0.3} />
      </mesh>

      {/* kiste am bandende */}
      <group position={[2.3, 0.25, 0.1]}>
        <mesh position={[0, -0.2, 0]}>
          <boxGeometry args={[0.5, 0.04, 0.45]} />
          <meshStandardMaterial color="#2d6aa8" roughness={0.7} />
        </mesh>
        {[
          [0.25, 0, 0, 0.04, 0.4, 0.45],
          [-0.25, 0, 0, 0.04, 0.4, 0.45],
          [0, 0, 0.225, 0.5, 0.4, 0.04],
          [0, 0, -0.225, 0.5, 0.4, 0.04],
        ].map((w, i) => (
          <mesh key={i} position={[w[0], w[1], w[2]]}>
            <boxGeometry args={[w[3], w[4], w[5]]} />
            <meshStandardMaterial color="#2d6aa8" roughness={0.7} />
          </mesh>
        ))}
      </group>

      {/* folie von der rolle zum rohr */}
      <mesh position={[0.3, 1.65, 0.1]}>
        <boxGeometry args={[0.2, 0.42, 0.004]} />
        <meshStandardMaterial color="#dfe6ee" roughness={0.3} metalness={0.5} />
      </mesh>

      {/* signalsäule auf der maschine */}
      <group position={[0.3, 2.62, -0.3]}>
        <mesh position={[0, -0.05, 0]}>
          <cylinderGeometry args={[0.03, 0.03, 0.2, 10]} />
          <meshStandardMaterial color="#59626c" />
        </mesh>
        <mesh position={[0, 0.1, 0]}>
          <cylinderGeometry args={[0.07, 0.07, 0.1, 14]} />
          <meshStandardMaterial ref={green} color="#2bb35a" emissive="#2bb35a" emissiveIntensity={1.2} />
        </mesh>
        <mesh position={[0, 0.2, 0]}>
          <cylinderGeometry args={[0.07, 0.07, 0.1, 14]} />
          <meshStandardMaterial color="#c9a300" emissive="#c9a300" emissiveIntensity={0.05} />
        </mesh>
        <mesh position={[0, 0.3, 0]}>
          <cylinderGeometry args={[0.07, 0.07, 0.1, 14]} />
          <meshStandardMaterial ref={red} color="#e0281b" emissive="#e0281b" emissiveIntensity={0.05} />
        </mesh>
        {quality === 'high' && <pointLight ref={light} position={[0, 0.3, 0.2]} color="#ff2a1a" distance={7} intensity={0} />}
      </group>

      {/* anzeige am schaltschrank */}
      <mesh position={[-1, 1.2, 0.272]}>
        <planeGeometry args={[0.34, 0.17]} />
        <meshBasicMaterial map={display} toneMapped={false} />
      </mesh>
    </group>
  );
}

const LABEL_OFFSETS: Record<VmPartId, Vec> = {
  foil_roll: [0.3, 2.75, 0.1],
  conveyor: [1.3, 0.95, 0.1],
  sealing_jaws: [-0.45, 0.75, 0.3],
  guard: [1.2, 1.5, 0.3],
  photo_sensor: [1.15, 1.2, 0.2],
  cabinet: [-1, 1.65, 0.1],
  knife: [-0.45, 0.3, 0.3],
  knife_cover: [0.3, 0.12, 0.6],
  heating_element: [-0.45, 0.95, 0.35],
};

// beschriftungen als blickfeste flächen, text je sprache
function Labels({ lang, t }: { lang: Lang; t: (key: string) => string }) {
  const items = useMemo(
    () =>
      PART_IDS.map((id) => {
        const tex = labelTexture(t(`parts.${id}`), { width: 512, height: 96, size: 46, bg: '#1f4e79', fg: '#ffffff', radius: 18 });
        return { id, tex, mat: new SpriteMaterial({ map: tex, depthTest: false, transparent: true }) };
      }),
    // der text ändert sich nur mit der sprache
    [lang],
  );
  useEffect(
    () => () =>
      items.forEach((i) => {
        i.tex.dispose();
        i.mat.dispose();
      }),
    [items],
  );
  return (
    <group>
      {items.map((i) => (
        <sprite key={i.id} position={LABEL_OFFSETS[i.id]} scale={[0.9, 0.17, 1]} material={i.mat} renderOrder={5} />
      ))}
    </group>
  );
}

export interface FactoryProps {
  registry: PartRegistry;
  faulted: boolean;
  quality: Quality;
  lang: Lang;
  // ohne halle bleibt nur die maschine übrig, zum beispiel im kamerabild
  hall?: boolean;
  labels?: boolean;
  hallTitle: string;
  t: (key: string) => string;
  children?: ReactNode;
}

export function FactoryWorld({ registry, faulted, quality, lang, hall = true, labels = false, hallTitle, t, children }: FactoryProps) {
  return (
    <group>
      <ambientLight intensity={0.35} />
      <hemisphereLight args={['#ffffff', '#8a97a5', 0.7]} />
      <directionalLight
        position={[4, 8, 5]}
        intensity={1.8}
        castShadow={quality === 'high'}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-camera-near={1}
        shadow-camera-far={24}
        shadow-bias={-0.0004}
      />
      {hall && <RoomLight intensity={0.35} />}
      {hall && <Hall title={hallTitle} />}
      <Machine registry={registry} marker={false} />
      <MachineLife registry={registry} faulted={faulted} quality={quality} lang={lang} />
      {labels && <Labels lang={lang} t={t} />}
      {children}
    </group>
  );
}
