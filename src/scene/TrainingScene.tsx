import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MutableRefObject, ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import { XR, useXR } from '@react-three/xr';
import type { XRStore } from '@react-three/xr';
import { Box3, Color, Group, Mesh, MeshBasicMaterial, Object3D, Plane, Vector3 } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three/examples/jsm/controls/OrbitControls.js';
import { CAMERA_FOR_PART } from '../data/parts';
import { MAIN_SWITCH } from '../data/training';
import { slerp } from '../lib/instruction';
import { PALETTE } from '../lib/palette';
import { clampTurn, distance, inverse, isInTarget, isMoved, multiply, swingAngle, turned, twistAngle } from '../lib/training';
import type { BodyId, Task, ToolKind, TrainingEvent, TrainingSetup, TrainingState, TrainingStep } from '../lib/training';
import type { PartId, Pose, Quat, Vec3 } from '../lib/types';
import { Controls, MouseDrag, PREFER_DEPTH, VrGrab, XRWrapper, isWithin } from './Grab';
import type { Drag, GrabMotion } from './Grab';
import { DebugProbe } from './debug';
import { ModelMachine } from './ModelMachine';
import type { PartRegistry } from './Machine';
import { CameraRig, Lights, applyPoses } from './Stage';
import { buzzAll, cue } from '../lib/sfx';
import { SceneMark, VrPanel, buttonRects } from './TextPanel';
import { emulationOption } from '../lib/questEmulation';
import type { PanelButtonSpec, PanelContent } from './TextPanel';
import { Guide, Hazard, Highlight, Lasers, Workshop } from './TrainingAids';
import { Locomotion, applyShift } from './Locomotion';
import { UjiWorkshop } from './UjiWorkshop';
import { NO_SHIFT, SNAP_MS, UJI_AIM_ASSIST, UJI_REACH, UJI_STAND, carryRotation, insideRoom, snapPose, toleranceFor } from '../lib/uji';
import type { WorldShift } from '../lib/uji';

// gefahrenstelle je maschine: dort läuft der antrieb, bis der lockout gemacht ist
const HAZARD_PART: Record<string, BodyId> = {
  'vm-200': 'sealing_jaws',
  'bs-1': 'bs_ptfe_belt',
  'ra-6': 'ra_upper_arm',
  'sg-4': 'sg_pull_start',
  'lc-3015': 'lc_gantry',
};

const ACTIVE = '#ff8a00';
const OK = PALETTE.ok;
// abstand des nutzers zum bauteil im headset, in metern
const STAND = 1.1;
// greifhöhe im sitzen über dem boden, in metern
const SEATED_REACH = 0.8;
// grad je pixel beim drehen mit der maus
const DEG_PER_PX = 0.5;

const readPose = (o: Object3D): Pose => ({ position: o.position.toArray() as Vec3, rotation: o.quaternion.toArray() as Quat });
const setPose = (o: Object3D, p: Pose) => {
  o.position.set(...p.position);
  o.quaternion.set(...p.rotation);
};

type Extras = MutableRefObject<Partial<Record<BodyId, Object3D>>>;

interface ExtraProps {
  id: BodyId;
  extras: Extras;
  initial: Pose;
  visible?: boolean;
  onDown: (id: BodyId, e: ThreeEvent<PointerEvent>) => void;
  onPick: (id: BodyId, e: ThreeEvent<MouseEvent>) => void;
  children: ReactNode;
}

// körper, den es nur im training gibt. die lage setzt der ablauf, nicht react
function Extra({ id, extras, initial, visible = true, onDown, onPick, children }: ExtraProps) {
  const ref = useRef<Group>(null);
  const [start] = useState(initial);
  useEffect(() => {
    const reg = extras.current;
    if (visible) reg[id] = ref.current!;
    return () => {
      delete reg[id];
    };
  }, [id, extras, visible]);
  return (
    <group
      ref={ref}
      visible={visible}
      position={start.position}
      quaternion={start.rotation}
      onPointerDown={(e) => {
        e.stopPropagation();
        onDown(id, e);
      }}
      onClick={(e) => {
        e.stopPropagation();
        onPick(id, e);
      }}
    >
      {children}
    </group>
  );
}

const mat = (color: string, on: boolean, highlight: string) => <meshStandardMaterial color={on ? highlight : color} emissive={on ? highlight : '#000000'} emissiveIntensity={on ? 0.45 : 0} roughness={0.6} />;

function SwitchKnob({ on, color }: { on: boolean; color: string }) {
  return (
    <>
      <mesh position={[0, 0, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.05, 0.05, 0.04, 18]} />
        {mat('#c0261e', on, color)}
      </mesh>
      <mesh position={[0, 0, 0.06]}>
        <boxGeometry args={[0.035, 0.14, 0.05]} />
        {mat('#c0261e', on, color)}
      </mesh>
    </>
  );
}

function PadlockShape({ on, color }: { on: boolean; color: string }) {
  return (
    <>
      <mesh>
        <boxGeometry args={[0.09, 0.08, 0.035]} />
        {mat('#b3261e', on, color)}
      </mesh>
      <mesh position={[0, 0.04, 0]}>
        <torusGeometry args={[0.03, 0.009, 8, 14, Math.PI]} />
        {mat('#8793a0', on, color)}
      </mesh>
    </>
  );
}

function ToolShape({ kind, on, color }: { kind: ToolKind; on: boolean; color: string }) {
  if (kind === 'cloth')
    return (
      <mesh>
        <boxGeometry args={[0.14, 0.1, 0.03]} />
        {mat('#e8f1fa', on, color)}
      </mesh>
    );
  if (kind === 'meter')
    return (
      <>
        <mesh>
          <boxGeometry args={[0.09, 0.15, 0.04]} />
          {mat('#e0b400', on, color)}
        </mesh>
        <mesh position={[0, 0.035, 0.022]}>
          <boxGeometry args={[0.06, 0.04, 0.005]} />
          {mat('#22303c', false, color)}
        </mesh>
      </>
    );
  return (
    <>
      <mesh position={[0.06, 0, 0]}>
        <boxGeometry args={[0.16, 0.02, 0.02]} />
        {mat('#44505c', on, color)}
      </mesh>
      <mesh position={[-0.02, 0, -0.04]}>
        <boxGeometry args={[0.02, 0.02, 0.1]} />
        {mat('#44505c', on, color)}
      </mesh>
    </>
  );
}

// markierte zielzone: durchsichtiges abbild des körpers in der ziellage
function Ghost({ source, target, done, near = false }: { source: Object3D; target: Pose; done: boolean; near?: boolean }) {
  const material = useMemo(() => new MeshBasicMaterial({ transparent: true, opacity: 0.35, depthWrite: false }), []);
  // grün, sobald das gehaltene teil in der zielzone ist: jetzt loslassen
  material.color = new Color(done || near ? OK : ACTIVE);
  // die zielzone pulsiert leicht, damit sie im raum auffällt
  useFrame(({ clock }) => {
    material.opacity = done ? 0.4 : 0.22 + 0.16 * (0.5 + 0.5 * Math.sin(clock.elapsedTime * 4));
  });
  const copy = useMemo(() => {
    const c = source.clone(true);
    // nur die flächen, ohne kanten und ohne eigene materialien
    const drop: Object3D[] = [];
    c.traverse((o) => {
      if ('isLineSegments2' in o) drop.push(o);
      else if (o instanceof Mesh) o.material = material;
      else if (!(o instanceof Group)) drop.push(o);
      o.raycast = () => undefined;
    });
    drop.forEach((o) => o.removeFromParent());
    return c;
  }, [source, material]);
  useEffect(() => () => material.dispose(), [material]);
  setPose(copy, target);
  return <primitive object={copy} />;
}

// tafel im headset: links vor dem kopf, gut lesbar. dreht man den kopf weit weg, gleitet sie nach.
// so steckt sie nie in der maschine und ist immer zu finden. abstand und winkel in metern und grad
const PANEL_DISTANCE = 0.8;
const PANEL_YAW = (28 * Math.PI) / 180;
const PANEL_DROP = 0.12;
const FOLLOW_AFTER = (40 * Math.PI) / 180;

function FollowPanel({ groupRef, distance: dist = PANEL_DISTANCE, children }: { groupRef: MutableRefObject<Group | null>; distance?: number; children: ReactNode }) {
  const camera = useThree((s) => s.camera);
  const tmp = useMemo(() => ({ head: new Vector3(), dir: new Vector3(), goal: new Vector3(), yaw: null as number | null, moving: false }), []);
  useFrame((_, dt) => {
    const g = groupRef.current;
    if (!g) return;
    camera.getWorldPosition(tmp.head);
    camera.getWorldDirection(tmp.dir);
    const headYaw = Math.atan2(-tmp.dir.x, -tmp.dir.z);
    if (tmp.yaw === null) tmp.yaw = headYaw;
    // kleiner unterschied: tafel bleibt stehen, großer: gleitet nach, bis sie wieder vorne ist
    let diff = Math.atan2(Math.sin(headYaw - tmp.yaw), Math.cos(headYaw - tmp.yaw));
    if (Math.abs(diff) > FOLLOW_AFTER) tmp.moving = true;
    if (tmp.moving) {
      const k = Math.min(1, dt * 4);
      tmp.yaw += diff * k;
      diff = Math.atan2(Math.sin(headYaw - tmp.yaw), Math.cos(headYaw - tmp.yaw));
      if (Math.abs(diff) < 0.05) tmp.moving = false;
    }
    const a = tmp.yaw + PANEL_YAW;
    tmp.goal.set(tmp.head.x - Math.sin(a) * dist, tmp.head.y - PANEL_DROP, tmp.head.z - Math.cos(a) * dist);
    // erster frame springt, danach weich
    if (g.userData.placed) g.position.lerp(tmp.goal, Math.min(1, dt * 6));
    else {
      g.position.copy(tmp.goal);
      g.userData.placed = true;
    }
    // genau zum kopf gedreht, auch nach oben geneigt: die tafel steht unter augenhöhe
    g.lookAt(tmp.head);
  });
  return <group ref={groupRef}>{children}</group>;
}

export interface TrainingView {
  plan: TrainingStep[];
  setup: TrainingSetup;
  modelId: string;
  // sitzend: maschine näher und tiefer, zum beispiel für die jury
  seated: boolean;
  // jede erhöhung richtet die maschine vor der person im headset neu aus
  recenter: number;
  // niedrige qualität für die quest
  low: boolean;
  state: TrainingState;
  panel: PanelContent;
  buttons: PanelButtonSpec[];
  dispatch: (e: TrainingEvent) => void;
  // beschriftungen im raum
  labels: { grab: string; drop: string; release: string; running: string; secured: string };
  // eine hand war im gefahrenbereich, solange die maschine lief
  onHazard: () => void;
  // vr-testmodus der jury (/uji): ablegen mit mehr spiel und einrasten, zielhilfe für den strahl, laufen und drehen
  // mit den sticks, die maschine bleibt stehen. paused: nichts greifbar (begrüßung). reset: jede erhöhung stellt alles
  // auf den start (nächste person). ohne angabe wie im normalen training
  uji?: { paused: boolean; reset: number };
}

// lage der maschine nach „neu ausrichten“: vor dem kopf, in blickrichtung
interface Anchor {
  x: number;
  z: number;
  yaw: number;
}

// bauteil, vor dem ein schritt geübt wird. der hauptschalter der vm-200 sitzt am schaltschrank
const partAt = (step: TrainingStep): Vec3 => (step.part === 'cabinet' ? MAIN_SWITCH.position : step.poses[step.part].position);

function Scene({ plan, setup, modelId, seated, recenter, state, panel, buttons, dispatch, labels, onHazard, uji }: TrainingView) {
  const lock = setup.lockout;
  const registry: PartRegistry = useRef({});
  const extras: Extras = useRef({});
  const wrapper = useRef<Object3D | null>(null);
  const panelRef = useRef<Group>(null);
  const dragRef = useRef<Drag | null>(null);
  // lage und winkel beim greifen
  const grabbed = useRef<{ pose: Pose; angle: number } | null>(null);
  const angle = useRef(0);
  const get = useThree((s) => s.get);
  const session = useXR((s) => s.session);
  // teil unter dem strahl, für die helle markierung
  const hoverRef = useRef<Object3D | null>(null);
  // gehaltenes teil liegt in der zielzone
  const [near, setNear] = useState(false);
  const tolerance = toleranceFor(Boolean(uji));
  const paused = uji?.paused ?? false;
  // jury: losgelassen in der zielzone, das teil fliegt gerade an seinen platz
  const snapping = useRef<{ id: string; from: Pose; to: Pose; t0: number } | null>(null);
  // jury: lage der welt nach laufen und drehen
  const world = useRef<Group>(null);
  const shift = useRef<WorldShift>(NO_SHIFT);

  const step = plan[state.step];
  const task = step.tasks[state.task];
  const finished = state.status === 'finished';
  const bodies = () => ({ ...extras.current, ...registry.current }) as Record<string, Object3D | undefined>;
  const bodyOf = (id: BodyId) => bodies()[id];

  // vorlage der zielzone, erst nach dem aufbau der szene bekannt
  const [ghost, setGhost] = useState<{ source: Object3D; target: Pose } | null>(null);

  // beginn eines schritts: alle bauteile in ihre ausgangslage
  useEffect(() => {
    applyPoses(registry, step.poses);
    const locked = state.step > 0;
    const knob = extras.current.main_switch;
    if (lock.kind === 'switch') {
      const padlock = extras.current.padlock;
      if (knob) setPose(knob, locked ? turned(lock.mainSwitch, 'z', lock.switchOff) : lock.mainSwitch);
      if (padlock) setPose(padlock, locked ? lock.padlockTarget : lock.padlockStart);
    }
  }, [step, state.step]);

  // beginn einer aufgabe und jedes neuen versuchs
  const misses = state.results[state.step].misses;
  useEffect(() => {
    angle.current = 0;
    if (task.kind === 'select') {
      setGhost(null);
      return;
    }
    const o = bodyOf(task.body);
    if (!o) return;
    setGhost({ source: o, target: task.target });
    setPose(o, task.start);
  }, [task, misses]);

  // geschafft oder gezeigt: genau in die ziellage
  useEffect(() => {
    if (state.status !== 'done') return;
    for (const x of step.tasks) {
      const o = x.kind === 'select' ? undefined : bodyOf(x.body);
      if (o && x.kind !== 'select') setPose(o, x.target);
    }
  }, [state.status, step]);

  // nach dem lösen einer teilaufgabe, zum beispiel dem schalter, bleibt der körper im ziel
  useEffect(() => {
    for (const x of step.tasks.slice(0, state.task)) {
      const o = x.kind === 'select' ? undefined : bodyOf(x.body);
      if (o && x.kind !== 'select') setPose(o, x.target);
    }
  }, [step, state.task]);

  // ton und vibration: geschafft (auch eine teilaufgabe wie der schalter), daneben, falsches teil.
  // jedes ereignis genau einmal, auch beim betreten des headsets wird nichts wiederholt
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const feedback = (name: 'ok' | 'miss') => {
    cue(name);
    buzzAll(sessionRef.current, name);
  };
  const wrongParts = state.results[state.step].wrongParts;
  useEffect(() => {
    if (state.status === 'done') feedback('ok');
    else if (state.status === 'retry') feedback('miss');
  }, [state.status, state.step]);
  useEffect(() => {
    if (state.task > 0) feedback('ok');
  }, [state.task]);
  useEffect(() => {
    if (wrongParts > 0) feedback('miss');
  }, [wrongParts]);

  const active = state.status === 'active';
  const turn = (t: Extract<Task, { kind: 'turn' }>, o: Object3D, degrees: number) => {
    angle.current = clampTurn(degrees, t.degrees);
    setPose(o, turned(t.start, t.axis, angle.current));
  };

  // nach einem fehlversuch: das richtige teil wieder greifen gilt als „nochmal“, ohne knopf auf der tafel
  const again = state.status === 'retry';
  const begin = (id: BodyId): boolean => {
    if (paused || snapping.current || (!active && !again)) return false;
    if (id !== task.body) {
      if (active) dispatch({ type: 'wrong' });
      return false;
    }
    if (again) dispatch({ type: 'retry' });
    if (task.kind === 'select') {
      dispatch({ type: 'release', ok: true });
      return false;
    }
    const o = bodyOf(id);
    if (!o) return false;
    grabbed.current = { pose: readPose(o), angle: angle.current };
    return true;
  };

  const release = (id: string) => {
    const o = bodies()[id];
    const from = grabbed.current;
    grabbed.current = null;
    if (!o || !from || task.kind === 'select') return;
    const pose = readPose(o);
    if (!isMoved(from.pose, pose)) return;
    const ok = isInTarget(pose, task.target, tolerance);
    // jury: erst sanft an den platz fliegen, dann zählt der schritt
    if (ok && uji) snapping.current = { id, from: pose, to: task.target, t0: performance.now() };
    else dispatch({ type: 'release', ok });
  };
  useFrame(() => {
    const s = snapping.current;
    if (!s) return;
    const k = (performance.now() - s.t0) / SNAP_MS;
    const o = bodies()[s.id];
    if (o) setPose(o, snapPose(s.from, s.to, k));
    if (k >= 1) {
      snapping.current = null;
      dispatch({ type: 'release', ok: true });
    }
  });

  // ---- desktop ----

  // das gesuchte bauteil steckt manchmal knapp hinter einem anderen, zum beispiel das heizelement in der backe
  const aimed = (id: BodyId, e: ThreeEvent<PointerEvent | MouseEvent>): { id: BodyId; point: Vector3 } => {
    const body = bodyOf(task.body);
    const hit = e.intersections.find((h) => h.distance - e.intersections[0].distance < PREFER_DEPTH && isWithin(h.object, body));
    return hit ? { id: task.body, point: hit.point } : { id, point: e.point };
  };

  const onDown = (over: BodyId, e: ThreeEvent<PointerEvent>) => {
    const { id, point } = aimed(over, e);
    if (session || !(active || again) || id !== task.body || task.kind === 'select') return;
    const o = bodyOf(id);
    if (!o || !begin(id)) return;
    // ebene durch den griff, in der auch das ziel liegt und die zur kamera zeigt
    const normal = e.camera.getWorldDirection(new Vector3()).negate();
    const path = new Vector3(...task.target.position).sub(o.position);
    if (path.lengthSq() > 1e-4) {
      path.normalize();
      const n = normal.clone().addScaledVector(path, -normal.dot(path));
      if (n.lengthSq() > 1e-3) normal.copy(n.normalize());
    }
    dragRef.current = { id, plane: new Plane().setFromNormalAndCoplanarPoint(normal, point), offset: o.position.clone().sub(point), x: e.nativeEvent.clientX, y: e.nativeEvent.clientY };
    const controls = get().controls as OrbitControlsImpl | null;
    if (controls) controls.enabled = false;
  };

  // klick ohne ziehen: auswahl oder ein anderes bauteil
  const onPick = (over: BodyId, e: ThreeEvent<MouseEvent>) => {
    const { id } = aimed(over, e);
    if (session || e.delta > 6 || !active) return;
    if (task.kind === 'select' || id !== task.body) begin(id);
  };

  const driveMouse = (d: Drag, dx: number, dy: number): boolean => {
    const o = bodies()[d.id];
    if (!o || task.kind !== 'turn' || d.id !== task.body || !grabbed.current) return false;
    // nach oben klappt auf, nach rechts dreht im uhrzeigersinn
    const px = task.axis === 'x' ? dy : task.axis === 'y' ? dx : -dx;
    turn(task, o, grabbed.current.angle + px * DEG_PER_PX);
    return true;
  };

  // die maus kann nicht drehen, deshalb dreht sich der körper auf dem weg zum ziel mit
  const followMouse = (id: string) => {
    const o = bodies()[id];
    if (!o || task.kind !== 'move') return;
    const whole = distance(task.start.position, task.target.position) || 1;
    const rest = Math.min(1, distance(o.position.toArray() as Vec3, task.target.position) / whole);
    o.quaternion.set(...slerp(task.start.rotation, task.target.rotation, 1 - rest));
  };

  // ---- headset ----

  const driveVr = (id: string, m: GrabMotion): boolean => {
    const o = bodies()[id];
    // jury: das teil folgt dem griffpunkt am strahl, die lage dreht sich auf dem weg zum ziel von selbst mit
    if (uji && o && task.kind === 'move' && id === task.body && grabbed.current) {
      const from = grabbed.current.pose.position;
      const p: Vec3 = [from[0] + m.point.x - m.startPoint.x, from[1] + m.point.y - m.startPoint.y, from[2] + m.point.z - m.startPoint.z];
      o.position.set(...p);
      o.quaternion.set(...carryRotation(task.start, task.target, p));
      return true;
    }
    if (!o || task.kind !== 'turn' || id !== task.body || !grabbed.current) return false;
    const pivot = task.start.position;
    const from = m.startPoint.toArray() as Vec3;
    const arm = distance(pivot, from);
    // nah am drehpunkt zählt die drehung der hand, weiter weg ihr weg
    const by =
      arm < 0.2
        ? twistAngle(multiply(m.quat.toArray() as Quat, inverse(m.startQuat.toArray() as Quat)), task.axis)
        : swingAngle(pivot, from, m.point.toArray() as Vec3, task.axis);
    turn(task, o, grabbed.current.angle + by);
    return true;
  };

  // im headset steht der nutzer vor dem bauteil des schritts, die maschine hat reale größe.
  // sitzend: näher heran und auf greifhöhe, damit die hände das bauteil im sitzen erreichen.
  // hohe teile kommen herunter, tiefe herauf (der stecker der bs-1 liegt 16 cm über dem boden)
  // jury: die maschine bleibt stehen, man läuft hin. start vor dem bauteil des ersten schritts (bs-1: netzstecker)
  const [fixedAt, setFixedAt] = useState<Vec3>(() => partAt(plan[0]));
  const at = uji ? fixedAt : partAt(step);
  const stand = uji ? UJI_STAND : seated ? 0.55 : STAND;
  const drop = seated && !uji ? at[1] - SEATED_REACH : 0;
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const resetWorld = () => {
    shift.current = NO_SHIFT;
    applyShift(world.current, NO_SHIFT);
  };
  // neu ausrichten: das bauteil des schritts kommt vor den kopf, in blickrichtung
  useEffect(() => {
    if (!recenter) return;
    const cam = get().camera;
    const pos = new Vector3();
    const dir = new Vector3();
    cam.getWorldPosition(pos);
    cam.getWorldDirection(dir);
    const yaw = Math.atan2(-dir.x, -dir.z);
    if (uji) {
      setFixedAt(partAt(step));
      resetWorld();
    }
    setAnchor({ x: pos.x - Math.sin(yaw) * stand, z: pos.z - Math.cos(yaw) * stand, yaw });
  }, [recenter]);
  // jury, nächste person: zurück auf den start vor dem netzstecker
  const resetCount = uji?.reset ?? 0;
  useEffect(() => {
    if (!resetCount) return;
    snapping.current = null;
    grabbed.current = null;
    setAnchor(null);
    setFixedAt(partAt(plan[0]));
    resetWorld();
  }, [resetCount]);
  const rotated = (p: Vec3, yaw: number): [number, number] => [p[0] * Math.cos(yaw) + p[2] * Math.sin(yaw), -p[0] * Math.sin(yaw) + p[2] * Math.cos(yaw)];
  const place: Vec3 = anchor
    ? (() => {
        const [rx, rz] = rotated([at[0], 0, Math.max(0.1, at[2])], anchor.yaw);
        return [anchor.x - rx, -drop, anchor.z - rz];
      })()
    : [-at[0], -drop, -(Math.max(0.1, at[2]) + stand)];

  const color = state.status === 'done' ? OK : ACTIVE;
  const isPart = (id: BodyId): id is PartId => id in step.poses;
  // beim zeigen auf ein bauteil hilft die markierung erst nach einem anderen griff
  const showBody = !finished && (task.kind !== 'select' || state.wrongPart || state.status === 'done');
  const highlight = showBody && isPart(task.body) ? task.body : null;
  const on = (id: BodyId) => showBody && task.body === id;
  const toolStart = step.tool && task.kind === 'move' ? task.start : null;
  const tray = task.kind === 'move' && (task.body === 'padlock' || task.body === 'tool') ? task.start.position : null;

  // beim halten: liegt das teil schon in der zielzone? dann wird alles grün und es tickt einmal
  const nearRef = useRef(false);
  useFrame(() => {
    let now = false;
    if (grabbed.current && task.kind === 'move') {
      const o = bodyOf(task.body);
      if (o) now = isInTarget(readPose(o), task.target, tolerance);
    }
    if (now !== nearRef.current) {
      nearRef.current = now;
      setNear(now);
      if (now) {
        cue('near');
        buzzAll(sessionRef.current, 'near');
      }
    }
  });
  useEffect(() => {
    nearRef.current = false;
    setNear(false);
  }, [state.step, state.task, misses]);

  // nur im emulator (?emulate=1): lage von teil, ziel und knöpfen der tafel in weltkoordinaten,
  // damit ein skript den ablauf mit strahl und abzug durchspielen kann (bildschirmfotos, prüfung ohne headset)
  useEffect(() => {
    if (!emulationOption()) return;
    const w = window as unknown as { __bmTraining?: () => unknown };
    w.__bmTraining = () => {
      const wr = wrapper.current;
      if (!wr) return null;
      wr.updateWorldMatrix(true, true);
      const world = (p: Vec3) => wr.localToWorld(new Vector3(...p)).toArray();
      const o = bodyOf(task.body);
      const panelObj = (() => {
        let found: Object3D | null = null;
        panelRef.current?.traverse((x) => {
          if (!found && x.userData.panel) found = x;
        });
        return found as Object3D | null;
      })();
      const { rects, height } = buttonRects(buttons);
      const press = buttons.map((b, i) => {
        if (!panelObj) return { label: b.label, at: null };
        const r = rects[i];
        panelObj.updateWorldMatrix(true, false);
        const local = new Vector3((r.x + r.w / 2) / 1024 - 0.5, 0.5 - (r.y + r.h / 2) / height, 0);
        return { label: b.label, at: panelObj.localToWorld(local).toArray() };
      });
      const camPos = new Vector3();
      get().camera.getWorldPosition(camPos);
      const axisWorld = task.kind === 'turn' ? new Vector3(task.axis === 'x' ? 1 : 0, task.axis === 'y' ? 1 : 0, task.axis === 'z' ? 1 : 0).transformDirection(wr.matrixWorld).toArray() : null;
      return {
        step: state.step,
        task: state.task,
        status: state.status,
        kind: task.kind,
        body: task.body,
        origin: o ? world(o.position.toArray() as Vec3) : null,
        center: o ? new Box3().setFromObject(o).getCenter(new Vector3()).toArray() : null,
        target: task.kind === 'select' ? null : world(task.target.position),
        pivot: task.kind === 'turn' ? world(task.start.position) : null,
        axis: axisWorld,
        degrees: task.kind === 'turn' ? task.degrees : null,
        head: camPos.toArray(),
        shift: shift.current,
        buttons: press,
      };
    };
    // abzug im emulator: das ereignis geht direkt an den controller (der emulator setzt tasten ohne fenster zurück)
    (window as unknown as { __bmSelect?: (hand: string, type: string) => void }).__bmSelect = (hand, type) => {
      const xr = get().gl.xr;
      const sources = [...(xr.getSession()?.inputSources ?? [])];
      const i = sources.findIndex((x) => x.handedness === hand);
      if (i >= 0) xr.getController(i).dispatchEvent({ type: type as 'selectstart', data: sources[i] } as never);
    };
    return () => {
      delete w.__bmTraining;
    };
  });

  // laufen nur innerhalb der halle: kopf in die koordinaten der maschine (dort steht die werkstatt)
  const insideHall = useCallback((head: Vector3) => {
    const w = wrapper.current;
    if (!w) return true;
    w.updateWorldMatrix(true, false);
    const local = w.worldToLocal(head.clone());
    return insideRoom(local.x, local.z);
  }, []);

  // bis der lockout gemacht ist, läuft die maschine
  const running = state.step === 0 && state.status !== 'done' && !finished;
  const hazardId = HAZARD_PART[modelId];
  const guideTarget = task.kind === 'move' ? task.target.position : null;

  return (
    <>
      <Lights />
      {/* jury: laufen und drehen verschieben diese gruppe, sonst bleibt sie im ursprung */}
      <group ref={world}>
      <XRWrapper wrapper={wrapper} position={place} rotationY={anchor?.yaw ?? 0}>
        {/* im headset eine werkstatt, am bildschirm ein heller boden */}
        {session ? (
          <>
            <Workshop />
            {/* jury: dichtere halle mit maschinen, schildern und hallengeräuschen */}
            {uji && <UjiWorkshop />}
          </>
        ) : (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.45, -0.001, 0.4]}>
            <circleGeometry args={[3.4, 32]} />
            <meshBasicMaterial color="#dfe5ea" />
          </mesh>
        )}
        <ModelMachine
          modelId={modelId}
          registry={registry}
          highlight={highlight}
          highlightColor={color}
          marker={false}
          onPartPointerDown={onDown}
          onSelect={(id, e) => onPick(id, e)}
        />
        {lock.kind === 'switch' && (
          <>
            {/* schild des hauptschalters */}
            <mesh position={[lock.mainSwitch.position[0], lock.mainSwitch.position[1], 0.283]}>
              <boxGeometry args={[0.2, 0.2, 0.02]} />
              <meshStandardMaterial color="#ffd400" />
            </mesh>
            <Extra id="main_switch" extras={extras} initial={lock.mainSwitch} onDown={onDown} onPick={onPick}>
              <SwitchKnob on={on('main_switch')} color={color} />
            </Extra>
            <Extra id="padlock" extras={extras} initial={lock.padlockStart} onDown={onDown} onPick={onPick}>
              <PadlockShape on={on('padlock')} color={color} />
            </Extra>
          </>
        )}
        {step.tool && toolStart && (
          <Extra key={state.step} id="tool" extras={extras} initial={toolStart} onDown={onDown} onPick={onPick}>
            <ToolShape kind={step.tool} on={on('tool')} color={color} />
          </Extra>
        )}
        {tray && (
          <mesh position={[tray[0], tray[1] - 0.12, tray[2]]}>
            <boxGeometry args={[0.28, 0.02, 0.2]} />
            <meshStandardMaterial color="#8793a0" />
          </mesh>
        )}
        {ghost && !finished && task.kind !== 'select' && <Ghost source={ghost.source} target={task.target} done={state.status === 'done'} near={near} />}
        {/* wo greifen, wohin legen: pfeil, beschriftung und laufende punkte zum ziel */}
        {showBody && (
          <Guide
            wrapper={wrapper}
            body={() => bodyOf(task.body)}
            target={guideTarget}
            grabbed={() => grabbed.current !== null}
            near={near}
            done={state.status === 'done'}
            labels={labels}
            scale={session ? 1 : 0.5}
          />
        )}
        {hazardId && <Hazard wrapper={wrapper} hazard={() => bodyOf(hazardId)} running={running} inVr={Boolean(session)} onHazard={onHazard} labels={labels} />}
        {/* wasserzeichen an der maschine, rechts neben dem bauteil: nicht im blick auf das teil und nicht vor dem gesicht (die tafel steht links) */}
        {session && <SceneMark text={panel.watermark} width={0.8} position={[at[0] + 0.55, at[1], Math.max(0.1, at[2]) + 0.05]} />}
      </XRWrapper>
      </group>
      {session && uji && <Locomotion world={world} shift={shift} inside={insideHall} />}
      {/* tafel nur im headset, am desktop steht der text über dem bild. wasserzeichen steht auf der tafel */}
      {/* sitzend steht die maschine näher: die tafel kommt ebenfalls näher und wird kleiner, damit nichts davor liegt */}
      {session && (
        <FollowPanel groupRef={panelRef} distance={seated ? 0.5 : PANEL_DISTANCE}>
          <VrPanel content={panel} buttons={buttons} width={seated ? 0.42 : 0.62} />
        </FollowPanel>
      )}
      {/* das gesuchte teil pulsiert, das teil unter dem strahl leuchtet hell */}
      <Highlight target={() => (showBody ? bodyOf(task.body) : undefined)} hover={hoverRef} />
      {session && <Lasers bodies={bodies} wanted={() => task.body} panel={() => panelRef.current} hover={hoverRef} aimAssist={uji && !paused ? UJI_AIM_ASSIST : 0} />}
      <Controls aboveFloor />
      {!session && <CameraRig pose={CAMERA_FOR_PART[step.part]} />}
      <MouseDrag bodies={bodies} dragRef={dragRef} drive={driveMouse} moved={followMouse} onEnd={release} />
      <VrGrab
        bodies={bodies}
        wrapper={wrapper}
        reach={uji ? UJI_REACH : 0.25}
        aimAssist={uji ? UJI_AIM_ASSIST : 0}
        prefer={() => task.body} blockers={() => (panelRef.current ? [panelRef.current] : [])} onGrab={(id) => begin(id as BodyId)} onRelease={release} drive={driveVr} />
    </>
  );
}

// kleine szene ohne schatten, ziel sind 72 bilder je sekunde auf der quest
export function TrainingCanvas({ store, ...view }: TrainingView & { store: XRStore }) {
  // auf der quest: pixeldichte 1 und ohne kantenglättung, das spart rechenzeit für 72 bilder je sekunde
  return (
    <Canvas
      frameloop="always"
      dpr={view.low ? 1 : [1, 1.5]}
      camera={{ position: [0.7, 1.7, 3.6], fov: 45, near: 0.05, far: 40 }}
      gl={{ antialias: !view.low, powerPreference: 'high-performance' }}
    >
      <XR store={store}>
        {/* ?debug=1: bildrate, draw calls und dreiecke (oben links am bildschirm) */}
        <DebugProbe />
        <Scene {...view} />
      </XR>
    </Canvas>
  );
}
