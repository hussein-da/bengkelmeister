import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { CylinderGeometry, Group, Mesh, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3, BoxGeometry } from 'three';
import { PALM, handSegments } from '../lib/hand';
import type { GhostFrame, HandSide } from '../lib/recordingSession';

// quelle der geisterhände, wird pro bild gefragt
export type GhostSource = () => GhostFrame | null;

const UP = new Vector3(0, 1, 0);

function Hand({ groupRef, material }: { groupRef: RefObject<Group | null>; material: MeshBasicMaterial }) {
  const geo = useMemo(
    () => ({
      cyl: new CylinderGeometry(1, 1, 1, 8, 1, false),
      palm: new BoxGeometry(PALM.size[0], PALM.size[1], PALM.size[2]),
    }),
    [],
  );
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);
  // erstes kind ist die handfläche, danach folgen zehn fingerstücke
  return (
    <group ref={groupRef} visible={false}>
      <mesh geometry={geo.palm} material={material} position={PALM.center} />
      {Array.from({ length: 10 }, (_, i) => (
        <mesh key={i} geometry={geo.cyl} material={material} />
      ))}
    </group>
  );
}

const a = new Vector3();
const b = new Vector3();
const dir = new Vector3();
const quat = new Quaternion();

// durchscheinende hände und kopf des meisters, bewegen sich nach der quelle
// handScale vergrößert nur die hände um das handgelenk, damit sie auf dem beamer gut zu sehen sind
export function GhostHands({ source, handScale = 1 }: { source: GhostSource; handScale?: number }) {
  const left = useRef<Group>(null);
  const right = useRef<Group>(null);
  const headRef = useRef<Group>(null);
  const material = useMemo(() => new MeshBasicMaterial({ color: '#00a6ff', transparent: true, opacity: 0.8, depthWrite: false }), []);
  const headMaterial = useMemo(() => new MeshBasicMaterial({ color: '#ffd24d', transparent: true, opacity: 0.5, depthWrite: false }), []);
  const headGeo = useMemo(() => ({ ball: new SphereGeometry(0.1, 12, 8), visor: new BoxGeometry(0.2, 0.07, 0.06), ray: new CylinderGeometry(0.004, 0.004, 0.6, 6) }), []);
  useEffect(
    () => () => {
      material.dispose();
      headMaterial.dispose();
      Object.values(headGeo).forEach((g) => g.dispose());
    },
    [material, headMaterial, headGeo],
  );

  useFrame(() => {
    const frame = source();
    const apply = (ref: RefObject<Group | null>, side: HandSide) => {
      const g = ref.current;
      if (!g) return;
      const hand = frame?.[side];
      g.visible = Boolean(hand);
      if (!hand) return;
      g.position.set(...hand.p);
      g.quaternion.set(...hand.q);
      g.scale.setScalar(handScale);
      const pieces = g.children.slice(1) as Mesh[];
      handSegments(hand, side).forEach((seg, i) => {
        const m = pieces[i];
        if (!m) return;
        a.set(...seg.a);
        b.set(...seg.b);
        dir.subVectors(b, a);
        const len = dir.length() || 0.001;
        m.position.copy(a).addScaledVector(dir, 0.5);
        m.quaternion.copy(quat.setFromUnitVectors(UP, dir.normalize()));
        m.scale.set(seg.radius, len, seg.radius);
      });
    };
    apply(left, 'left');
    apply(right, 'right');
    const h = headRef.current;
    if (h) {
      h.visible = Boolean(frame?.head);
      if (frame?.head) {
        h.position.set(...frame.head.position);
        h.quaternion.set(...frame.head.rotation);
      }
    }
  });

  return (
    <group>
      <Hand groupRef={left} material={material} />
      <Hand groupRef={right} material={material} />
      <group ref={headRef} visible={false}>
        <mesh geometry={headGeo.ball} material={headMaterial} />
        <mesh geometry={headGeo.visor} material={headMaterial} position={[0, 0.01, -0.09]} />
        <mesh geometry={headGeo.ray} material={headMaterial} position={[0, 0, -0.4]} rotation={[Math.PI / 2, 0, 0]} />
      </group>
    </group>
  );
}
