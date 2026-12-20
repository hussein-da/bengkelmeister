import { useEffect, useMemo, useRef } from 'react';
import type { MutableRefObject, ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useXR } from '@react-three/xr';
import { Box3, MOUSE, Matrix4, Object3D, Plane, Quaternion, Raycaster, Vector2, Vector3 } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three/examples/jsm/controls/OrbitControls.js';
import { buzz, cue } from '../lib/sfx';

// greifen mit maus, controller und hand, gemeinsam für recorder und training

export type Bodies = () => Record<string, Object3D | undefined>;

// ---- desktop: mit der maus ziehen ----

export interface Drag {
  id: string;
  plane: Plane;
  offset: Vector3;
  // zeigerposition beim greifen
  x: number;
  y: number;
}
export type DragRef = MutableRefObject<Drag | null>;

interface MouseDragProps {
  bodies: Bodies;
  dragRef: DragRef;
  // eigene bewegung, zum beispiel drehen. wahr heißt, der körper folgt nicht der ebene
  drive?: (drag: Drag, dx: number, dy: number) => boolean;
  moved?: (id: string) => void;
  onEnd?: (id: string) => void;
}

export function MouseDrag({ bodies, dragRef, drive, moved, onEnd }: MouseDragProps) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  const ray = useMemo(() => new Raycaster(), []);
  const hit = useMemo(() => new Vector3(), []);
  const ndc = useMemo(() => new Vector2(), []);
  const fns = useRef({ bodies, drive, moved, onEnd });
  fns.current = { bodies, drive, moved, onEnd };

  useEffect(() => {
    const el = gl.domElement;
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      const g = d && fns.current.bodies()[d.id];
      if (!d || !g) return;
      if (fns.current.drive?.(d, e.clientX - d.x, e.clientY - d.y)) return;
      const rect = el.getBoundingClientRect();
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      if (ray.ray.intersectPlane(d.plane, hit)) {
        g.position.copy(hit).add(d.offset);
        fns.current.moved?.(d.id);
      }
    };
    const up = () => {
      const d = dragRef.current;
      if (d && controls) controls.enabled = true;
      dragRef.current = null;
      if (d) fns.current.onEnd?.(d.id);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [gl, camera, controls, dragRef, ray, hit, ndc]);
  return null;
}

// ---- vr: mit controller oder handtracking greifen ----

// bewegung seit dem griff, in den koordinaten der maschine
export interface GrabMotion {
  startPoint: Vector3;
  point: Vector3;
  startQuat: Quaternion;
  quat: Quaternion;
}

// lage eines körpers relativ zur hand beim greifen, gemeinsam mit der live-session des meisters
export const grabOffset = (hand: Matrix4, body: Matrix4): Matrix4 => new Matrix4().copy(hand).invert().multiply(body);

// lage des gegriffenen körpers, wenn sich die hand bewegt hat
export const grabbedPose = (hand: Matrix4, offset: Matrix4, out = new Matrix4()): Matrix4 => out.copy(hand).multiply(offset);

interface VrGrabProps {
  bodies: Bodies;
  wrapper: MutableRefObject<Object3D | null>;
  // reichweite ohne strahltreffer in metern
  reach?: number;
  // tafel im raum. ihre schaltflächen tragen die aktion in userData.press
  blockers?: () => Object3D[];
  // dieser körper geht vor, wenn der strahl ihn knapp hinter einem anderen trifft
  prefer?: () => string | undefined;
  // zielhilfe in metern: verfehlt der strahl alles, zählt der bevorzugte körper, wenn der strahl so nah vorbeigeht (jury-modus /uji)
  aimAssist?: number;
  // falsch heißt, der körper wird nicht bewegt
  onGrab?: (id: string) => boolean;
  onRelease?: (id: string) => void;
  drive?: (id: string, motion: GrabMotion) => boolean;
}

// zähler für die anzeige im headset (?debug=1): kommen tastendrücke an, wird gegriffen
export const vrStats = { presses: 0, grabs: 0 };

// so weit darf ein gesuchter körper hinter einem anderen liegen, in metern. reicht durch die durchsichtige haube
export const PREFER_DEPTH = 0.6;

export function isWithin(object: Object3D | null, body: Object3D | undefined): boolean {
  for (let o = object; o && body; o = o.parent) if (o === body) return true;
  return false;
}

interface Grab {
  // controller 0 oder 1
  index: number;
  id: string;
  offset: Matrix4;
  localPoint: Vector3;
  startPoint: Vector3;
  startQuat: Quaternion;
}

export function VrGrab({ bodies, wrapper, reach = 0.6, blockers, prefer, aimAssist = 0, onGrab, onRelease, drive }: VrGrabProps) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const session = useXR((s) => s.session);
  const grabs = useRef(new Map<number, Grab>());
  const fns = useRef({ bodies, blockers, prefer, aimAssist, onGrab, onRelease, drive });
  fns.current = { bodies, blockers, prefer, aimAssist, onGrab, onRelease, drive };
  const tmp = useMemo(
    () => ({ ray: new Raycaster(), m: new Matrix4(), inv: new Matrix4(), p: new Vector3(), q: new Quaternion(), s: new Vector3(), box: new Box3(), c: new Vector3(), point: new Vector3() }),
    [],
  );

  useEffect(() => {
    if (!session) return;
    const toMachine = () => {
      wrapper.current?.updateWorldMatrix(true, false);
      return tmp.inv.copy(wrapper.current?.matrixWorld ?? tmp.m.identity()).invert();
    };
    const cleanups: (() => void)[] = [];
    for (const index of [0, 1]) {
      // pinch bei handtracking löst wie der abzug des controllers select aus. greifen geht mit abzug oder griff-taste
      const ctrl = gl.xr.getController(index);
      scene.add(ctrl);
      // schlüssel je controller und taste: abzug und griff halten getrennt
      const down = (key: number, source: XRInputSource | undefined) => {
        vrStats.presses++;
        ctrl.updateMatrixWorld(true);
        tmp.ray.ray.origin.setFromMatrixPosition(ctrl.matrixWorld);
        tmp.ray.ray.direction.set(0, 0, -1).transformDirection(ctrl.matrixWorld);
        const all = Object.entries(fns.current.bodies()).filter((e): e is [string, Object3D] => Boolean(e[1]));
        const byObject = new Map(all.map(([id, o]) => [o, id]));
        const hits = tmp.ray.intersectObjects(all.map(([, o]) => o), true);
        const preferred = fns.current.bodies()[fns.current.prefer?.() ?? ''];
        const hit = hits.find((h) => isWithin(h.object, preferred) && h.distance - hits[0].distance < PREFER_DEPTH) ?? hits[0];
        const blocked = fns.current.blockers ? tmp.ray.intersectObjects(fns.current.blockers(), true)[0] : undefined;
        if (blocked && (!hit || blocked.distance < hit.distance)) {
          // tafel: der knopf unter dem strahl (uv der trefferstelle). knopf getroffen: klick und kurze vibration
          for (let o: Object3D | null = blocked.object; o; o = o.parent) {
            const panel = o.userData.panel as { press: (uv: unknown) => boolean } | undefined;
            const press = o.userData.press as (() => void) | undefined;
            if (panel || press) {
              const ok = panel ? panel.press(blocked.uv) : (press!(), true);
              if (ok) {
                cue('press');
                buzz(source, 'press');
              }
              return;
            }
          }
          return;
        }
        let target: string | undefined;
        if (hit) {
          let o: Object3D | null = hit.object;
          while (o && !byObject.has(o)) o = o.parent;
          if (o) target = byObject.get(o);
          tmp.point.copy(hit.point);
        } else if (preferred && fns.current.aimAssist > 0 && tmp.ray.ray.intersectBox(tmp.box.setFromObject(preferred).expandByScalar(fns.current.aimAssist), tmp.point)) {
          // knapp daneben: das gesuchte teil, gegriffen an der stelle, wo der strahl die erweiterte hülle trifft
          target = byObject.get(preferred);
        } else {
          // kein strahltreffer: nächster körper in greifnähe
          let best = reach;
          for (const [id, o] of all) {
            tmp.box.setFromObject(o).getCenter(tmp.c);
            const d = tmp.c.distanceTo(tmp.ray.ray.origin);
            if (d < best) {
              best = d;
              target = id;
              tmp.point.copy(tmp.c);
            }
          }
        }
        const g = target === undefined ? undefined : fns.current.bodies()[target];
        if (target === undefined || !g) return;
        // ein zweiter griff an denselben körper wird ignoriert
        if ([...grabs.current.values()].some((x) => x.id === target)) return;
        if (fns.current.onGrab && !fns.current.onGrab(target)) return;
        vrStats.grabs++;
        cue('grab');
        buzz(source, 'grab');
        g.updateWorldMatrix(true, false);
        const ctrlInverse = new Matrix4().copy(ctrl.matrixWorld).invert();
        const inv = toMachine();
        grabs.current.set(key, {
          index,
          id: target,
          offset: grabOffset(ctrl.matrixWorld, g.matrixWorld),
          localPoint: tmp.point.clone().applyMatrix4(ctrlInverse),
          startPoint: tmp.point.clone().applyMatrix4(inv),
          startQuat: new Quaternion().setFromRotationMatrix(tmp.m.copy(inv).multiply(ctrl.matrixWorld)),
        });
      };
      const up = (key: number) => {
        const grab = grabs.current.get(key);
        grabs.current.delete(key);
        if (grab) fns.current.onRelease?.(grab.id);
      };
      type Ev = { data?: XRInputSource };
      const onSelectStart = (e: Ev) => down(index * 2, e.data);
      const onSelectEnd = () => up(index * 2);
      const onSqueezeStart = (e: Ev) => down(index * 2 + 1, e.data);
      const onSqueezeEnd = () => up(index * 2 + 1);
      ctrl.addEventListener('selectstart', onSelectStart);
      ctrl.addEventListener('selectend', onSelectEnd);
      ctrl.addEventListener('squeezestart', onSqueezeStart);
      ctrl.addEventListener('squeezeend', onSqueezeEnd);
      cleanups.push(() => {
        ctrl.removeEventListener('selectstart', onSelectStart);
        ctrl.removeEventListener('selectend', onSelectEnd);
        ctrl.removeEventListener('squeezestart', onSqueezeStart);
        ctrl.removeEventListener('squeezeend', onSqueezeEnd);
        scene.remove(ctrl);
      });
    }
    return () => {
      cleanups.forEach((fn) => fn());
      grabs.current.clear();
    };
  }, [session, gl, scene, reach, wrapper, tmp]);

  useFrame(() => {
    if (grabs.current.size === 0) return;
    wrapper.current?.updateWorldMatrix(true, false);
    tmp.inv.copy(wrapper.current?.matrixWorld ?? tmp.m.identity()).invert();
    const all = fns.current.bodies();
    for (const grab of grabs.current.values()) {
      const ctrl = gl.xr.getController(grab.index);
      const g = all[grab.id];
      if (!g) continue;
      ctrl.updateMatrixWorld(true);
      if (fns.current.drive) {
        const point = grab.localPoint.clone().applyMatrix4(ctrl.matrixWorld).applyMatrix4(tmp.inv);
        const quat = new Quaternion().setFromRotationMatrix(tmp.m.copy(tmp.inv).multiply(ctrl.matrixWorld));
        if (fns.current.drive(grab.id, { startPoint: grab.startPoint, point, startQuat: grab.startQuat, quat })) continue;
      }
      // zielpose in weltkoordinaten, danach in die koordinaten der maschine umrechnen
      grabbedPose(ctrl.matrixWorld, grab.offset, tmp.m);
      tmp.m.premultiply(tmp.inv);
      tmp.m.decompose(tmp.p, tmp.q, tmp.s);
      g.position.copy(tmp.p);
      g.quaternion.copy(tmp.q);
    }
  });
  return null;
}

// ---- gemeinsame teile der szene ----

interface XRWrapperProps {
  children: ReactNode;
  wrapper: MutableRefObject<Object3D | null>;
  // lage und größe im headset, am desktop bleibt die maschine im ursprung
  position: [number, number, number];
  scale?: number;
  // drehung um die senkrechte, nach „neu ausrichten“
  rotationY?: number;
}

export function XRWrapper({ children, wrapper, position, scale = 1, rotationY = 0 }: XRWrapperProps) {
  const session = useXR((s) => s.session);
  return (
    <group ref={wrapper} position={session ? position : [0, 0, 0]} rotation={[0, session ? rotationY : 0, 0]} scale={session ? scale : 1}>
      {children}
    </group>
  );
}

export function Controls({ aboveFloor = false }: { aboveFloor?: boolean }) {
  const session = useXR((s) => s.session);
  return (
    <OrbitControls
      makeDefault
      enabled={!session}
      enablePan={false}
      enableDamping
      dampingFactor={0.12}
      minDistance={1}
      maxDistance={9}
      maxPolarAngle={aboveFloor ? Math.PI * 0.49 : Math.PI}
      target={[0.5, 1.1, 0.1]}
      mouseButtons={{ LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE }}
    />
  );
}
