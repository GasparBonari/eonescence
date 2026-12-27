import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Euler,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three';
import { ACTIVITY_CODES, BODY_CODES, CARRY_CODES, CARRY_CODE_STEP, HERBS, SICK_CODE, type Person } from '../sim';
import { useFrames } from './frameSource';
import { useAppStore } from '../state/store';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';
import { SNAPSHOT_STRIDE } from '../worker/protocol';
import { GRIPS, LOG } from './carrying';
import { GRIP_FRAMES, partMaterials, useCharacter, type Character, type Clip } from './characters';
import { useKit, type Kit } from './kit';
import { CLOTHING, ELDER_HAIR, HAIR, HERB_COLOURS, SKIN, WHEAT, WOOD } from './palette';
import { interpolatedPosition } from './positions';

/** Pointer travel in pixels above which a release counts as a drag, not a click. */
const DRAG_THRESHOLD_PX = 5;

const HIDDEN = new Matrix4().makeScale(0, 0, 0);

const figure = new Matrix4();
const part = new Matrix4();
const place = new Matrix4();
const rotation = new Quaternion();
const euler = new Euler();
const position = new Vector3();
const skin = new Color();
const SICKLY = new Color('#a9c98a');
/** Sack colours by what is in it: grain, then each herb in HERBS order. */
const SACK_COLOURS = [new Color(WHEAT), ...HERBS.map((h) => new Color(HERB_COLOURS[h]))];
/** Stockier and a little taller than the model, so villagers read at the usual zoom. */
const BUILD = new Vector3(1.3, 1.2, 1.3);
const NO_VILLAGERS: never[] = [];

/** Seconds per loop of the idle and work animations. */
const IDLE_SECONDS = 3;
const SWING_SECONDS = 1.3;
/** The sitting pose sits on a chair: resting villagers get a log stool this tall (model units, before BUILD). */
const STOOL_HEIGHT = 0.3;
/** An invisible box per villager takes clicks and hover. */
const HIT_BOX = new Matrix4().compose(new Vector3(0, 0.55, 0), new Quaternion(), new Vector3(0.5, 1.1, 0.5));

/** The same over a grave: its stone and mound (Graveyard.tsx). */
const GRAVE_BOX = new Matrix4().compose(new Vector3(0, 0.25, 0), new Quaternion(), new Vector3(0.46, 0.5, 0.95));
/** And over a body in a neighbour's arms (carrying.ts). */
const CARRIED_BOX = new Matrix4().compose(
  new Vector3(0.05, 0.75, 0.28),
  new Quaternion(),
  new Vector3(0.95, 0.35, 0.36),
);
/** The death pose falls forward from where it stood: this far ahead (model units) is the middle of the body. */
const BODY_MIDDLE = 0.5;

/** Two frames and how far to mix from the first to the second. */
const pose = { a: 0, b: 0, t: 0 };

/** A looping clip `cycles` of the way through (any real number). */
function loopPose(clip: Clip, cycles: number): void {
  const f = (cycles - Math.floor(cycles)) * clip.frames;
  const k = Math.floor(f);
  pose.a = clip.start + (k % clip.frames);
  pose.b = clip.start + ((k + 1) % clip.frames);
  pose.t = f - k;
}

/** A one-way clip at `share` (0–1) of the way through. */
function oncePose(clip: Clip, share: number): void {
  const f = Math.min(Math.max(share, 0), 1) * (clip.frames - 1);
  const k = Math.min(Math.floor(f), clip.frames - 1);
  pose.a = clip.start + k;
  pose.b = clip.start + Math.min(k + 1, clip.frames - 1);
  pose.t = f - k;
}

/** The frame nearest to the current pose. */
const nearest = () => (pose.t < 0.5 ? pose.a : pose.b);

/** What the arms hold for each load; a sack hangs on the back. */
const gripOf = (carrying: number) =>
  GRIPS.indexOf(
    carrying === CARRY_CODES.wood || carrying === CARRY_CODES.firewood
      ? 'log'
      : carrying === CARRY_CODES.body
        ? 'body'
        : 'none',
  );

/** Walking at WALK_SPEED_PER_SECOND (1.8) gives about 9 radians of stride per second, as before. */
const STRIDE_PER_UNIT = 5;
/** A jump larger than this between frames (a resumed save, a new world) isn't walking. */
const MAX_STEP_DISTANCE = 2;
/** Per-second ease rates: turning, changing pose, and falling when a villager dies. */
const TURN_RATE = 10;
const POSE_RATE = 8;
const FALL_RATE = 4;

/** Display-only motion per villager: never read by the simulation. */
interface Motion {
  heading: Float32Array;
  targetHeading: Float32Array;
  phase: Float32Array;
  lastX: Float32Array;
  lastZ: Float32Array;
  walk: Float32Array;
  rest: Float32Array;
  eat: Float32Array;
  work: Float32Array;
  dead: Float32Array;
  /** How far a neighbour has lifted the body, 0–1. */
  lift: Float32Array;
  /** How far the arms are in the hold of `grip`, 0–1, and which hold it is (an index into GRIPS). */
  hold: Float32Array;
  grip: Uint8Array;
  /** 1 until the first frame, which takes the current pose without easing. */
  fresh: Uint8Array;
}

function createMotion(count: number): Motion {
  const f = () => new Float32Array(count);
  return {
    heading: f(),
    targetHeading: f(),
    phase: f(),
    lastX: f(),
    lastZ: f(),
    walk: f(),
    rest: f(),
    eat: f(),
    work: f(),
    dead: f(),
    lift: f(),
    hold: f(),
    grip: new Uint8Array(count),
    fresh: new Uint8Array(count).fill(1),
  };
}

/** Resizes motion for a changed villager count, keeping everyone's current pose. */
function resizeMotion(old: Motion | null, count: number): Motion {
  const next = createMotion(count);
  if (!old) return next;
  for (const key of Object.keys(next) as (keyof Motion)[]) {
    const from = old[key];
    (next[key] as Float32Array | Uint8Array).set(from.subarray(0, Math.min(from.length, count)));
  }
  return next;
}

function ease(from: number | undefined, to: number, t: number): number {
  const a = from ?? 0;
  return a + (to - a) * t;
}

/** Every villager drawn by one character model: one instanced mesh per part, sharing matrices and frames. */
interface Rig {
  character: Character;
  meshes: InstancedMesh[];
  matrices: InstancedBufferAttribute;
  frames: InstancedBufferAttribute;
}

/** Which model draws a villager: alternating, so both appear in every world. */
const modelOf = (id: number) => id % 2;

function createRig(character: Character, ids: number[], villagers: readonly Person[]): Rig {
  const count = ids.length;
  const matrices = new InstancedBufferAttribute(new Float32Array(Math.max(count, 1) * 16), 16).setUsage(
    DynamicDrawUsage,
  );
  const frames = new InstancedBufferAttribute(new Float32Array(Math.max(count, 1) * 3), 3).setUsage(DynamicDrawUsage);
  const c = new Color();
  const meshes = character.parts.map((p) => {
    // Own geometry per rig, so the main world and branch B keep separate frames.
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', p.geometry.getAttribute('position'));
    const colour = p.geometry.getAttribute('color');
    if (colour) geometry.setAttribute('color', colour);
    geometry.setIndex(p.geometry.index);
    geometry.setAttribute('vatFrame', frames);
    geometry.boundingSphere = p.geometry.boundingSphere;
    const { surface, depth } = partMaterials(p);
    const mesh = new InstancedMesh(geometry, surface, count);
    mesh.customDepthMaterial = depth;
    mesh.instanceMatrix = matrices;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    if (p.name !== 'fixed') {
      ids.forEach((id, slot) => {
        const v = villagers[id];
        const value =
          p.name === 'shirt'
            ? (CLOTHING[v?.clothing ?? 0] ?? '#888888')
            : p.name === 'hair'
              ? v?.elder
                ? ELDER_HAIR
                : (HAIR[v?.hair ?? 0] ?? '#3b2a1e')
              : (SKIN[(id * 7) % SKIN.length] ?? '#f1c7a0');
        mesh.setColorAt(slot, c.set(value));
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    return mesh;
  });
  return { character, meshes, matrices, frames };
}

function paint(mesh: InstancedMesh, index: number, colour: Color): void {
  mesh.setColorAt(index, colour);
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

/** The ill look pale and greenish; everyone else their own colour. */
function paintSkin(rig: Rig, slot: number, id: number, sick: boolean): void {
  const at = rig.character.parts.findIndex((p) => p.name === 'skin');
  const mesh = rig.meshes[at];
  if (!mesh) return;
  skin.set(SKIN[(id * 7) % SKIN.length] ?? '#f1c7a0');
  if (sick) skin.lerp(SICKLY, 0.7);
  paint(mesh, slot, skin);
}

/** Sends this frame's matrices and animation frames to the GPU. */
function uploadRig(rig: Rig): void {
  rig.matrices.needsUpdate = true;
  rig.frames.needsUpdate = true;
}

/** Matrices that lay a log along the shoulder and a sack on the back, from the models' sizes. */
function carryMatrices(log: Kit, sack: Kit) {
  return {
    log: new Matrix4().compose(
      LOG.at,
      new Quaternion().setFromEuler(new Euler(LOG.dip, Math.PI / 2, 0, 'XYZ')),
      new Vector3(LOG.length / log.size.x, LOG.thickness / log.size.y, LOG.thickness / log.size.z),
    ),
    sack: new Matrix4().compose(
      new Vector3(0, 0.5, -0.22),
      new Quaternion(),
      new Vector3(0.3 / sack.size.x, 0.34 / sack.size.y, 0.24 / sack.size.z),
    ),
    herbs: new Matrix4().compose(
      new Vector3(0, 0.5, -0.2),
      new Quaternion(),
      new Vector3(0.22 / sack.size.x, 0.24 / sack.size.y, 0.18 / sack.size.z),
    ),
    // A short log stood on end under the seat.
    stool: new Matrix4()
      .makeTranslation(0, STOOL_HEIGHT / 2, -0.06)
      .multiply(new Matrix4().makeRotationZ(Math.PI / 2))
      .multiply(new Matrix4().makeScale(STOOL_HEIGHT / log.size.x, 0.3 / log.size.y, 0.3 / log.size.z))
      .multiply(new Matrix4().makeTranslation(0, -log.size.y / 2, 0)),
  };
}

/** How much nearer someone must be to count as standing in front (m). */
const IN_FRONT = 0.05;

/**
 * The villager under the pointer: the nearest, and of those standing in one spot always the same one. Rounding
 * and their swaying would decide it otherwise, and a click could take another than the one whose name is shown.
 */
function pointedAt(event: ThreeEvent<PointerEvent | MouseEvent>): number | null {
  let id: number | null = null;
  for (const hit of event.intersections) {
    if (hit.object !== event.object || hit.instanceId === undefined || hit.distance > event.distance + IN_FRONT)
      continue;
    if (id === null || hit.instanceId < id) id = hit.instanceId;
  }
  return id;
}

/**
 * Villagers as animated low-poly people (two CC0 character models). Each
 * model is a few instanced meshes; poses come from the activity in each
 * snapshot and play baked animation frames (see characters.ts).
 */
export function Villagers() {
  const frames = useFrames();
  const world = useAppStore((s) => s.world);
  const villagers = world?.villagers ?? NO_VILLAGERS;
  const reducedMotion = usePrefersReducedMotion();
  const man = useCharacter('villager-man');
  const woman = useCharacter('villager-woman');
  const logKit = useKit('log');
  const sackKit = useKit('sack');
  const hits = useRef<InstancedMesh>(null);
  const logs = useRef<InstancedMesh[]>([]);
  const sacks = useRef<InstancedMesh[]>([]);
  const stools = useRef<InstancedMesh[]>([]);
  // Per-frame scratch state lives in refs: the frame loop mutates it.
  const motion = useRef<Motion | null>(null);
  const point = useRef({ x: 0, z: 0 });
  /** What is painted now, for these meshes: who looks ill, and what each sack holds (SACK_COLOURS; 255: not painted yet). */
  const painted = useRef<{ rigs: unknown; sick: Uint8Array; sack: Uint8Array } | null>(null);

  const rigs = useMemo(() => {
    const ids: number[][] = [[], []];
    const slots = new Int32Array(villagers.length);
    villagers.forEach((_, id) => {
      const list = ids[modelOf(id)] ?? [];
      slots[id] = list.length;
      list.push(id);
    });
    return {
      models: [createRig(woman, ids[0] ?? [], villagers), createRig(man, ids[1] ?? [], villagers)],
      slots,
    };
  }, [villagers, man, woman]);
  useEffect(
    () => () => {
      for (const rig of rigs.models) for (const mesh of rig.meshes) mesh.geometry.dispose();
    },
    [rigs],
  );
  const carry = useMemo(() => carryMatrices(logKit, sackKit), [logKit, sackKit]);

  useLayoutEffect(() => {
    // Hidden until the first frame places them.
    for (const mesh of [...logs.current, ...sacks.current, ...stools.current]) {
      for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, HIDDEN);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }, [villagers]);

  useFrame(({ clock }, delta) => {
    const { prev, curr } = frames;
    if (!curr) return;
    const paused = useAppStore.getState().paused;
    const time = clock.elapsedTime;
    if (motion.current?.heading.length !== villagers.length)
      motion.current = resizeMotion(motion.current, villagers.length);
    const m = motion.current;
    if (painted.current?.rigs !== rigs)
      painted.current = {
        rigs,
        sick: new Uint8Array(villagers.length),
        sack: new Uint8Array(villagers.length).fill(255),
      };
    const look = painted.current;
    const animate = !reducedMotion && !paused;
    // Ease factors for this frame; reduced motion snaps straight to the target pose.
    const turn = reducedMotion ? 1 : 1 - Math.exp(-delta * TURN_RATE);
    const blend = reducedMotion ? 1 : 1 - Math.exp(-delta * POSE_RATE);
    const fall = reducedMotion ? 1 : 1 - Math.exp(-delta * FALL_RATE);

    for (let id = 0; id < villagers.length; id++) {
      const rig = rigs.models[modelOf(id)];
      const slot = rigs.slots[id] ?? 0;
      if (!rig) continue;
      const { clips } = rig.character;
      const { x, z } = interpolatedPosition(id, point.current, frames);
      const raw = curr[id * SNAPSHOT_STRIDE + 2] ?? 0;
      const sick = raw >= SICK_CODE;
      const code = raw % SICK_CODE;
      if (look.sick[id] !== (sick ? 1 : 0)) {
        look.sick[id] = sick ? 1 : 0;
        paintSkin(rig, slot, id, sick);
      }
      const activity = code % CARRY_CODE_STEP;
      const dead = activity === ACTIVITY_CODES.dead;
      // The dead carry nothing: there it says what has become of the body.
      const carrying = dead ? 0 : Math.floor(code / CARRY_CODE_STEP);
      const body = dead ? Math.floor(code / CARRY_CODE_STEP) : BODY_CODES.lying;
      let target = m.targetHeading[id] ?? 0;
      if (prev) {
        const dx = (curr[id * SNAPSHOT_STRIDE] ?? 0) - (prev[id * SNAPSHOT_STRIDE] ?? 0);
        const dz = (curr[id * SNAPSHOT_STRIDE + 1] ?? 0) - (prev[id * SNAPSHOT_STRIDE + 1] ?? 0);
        if (dx * dx + dz * dz > 1e-6) target = m.targetHeading[id] = Math.atan2(dx, dz);
      }
      // In its grave it lies with its head to the stone.
      if (body === BODY_CODES.atGrave) target = m.targetHeading[id] = Math.PI;

      const walking = activity === ACTIVITY_CODES.walking;
      const resting = activity === ACTIVITY_CODES.resting;
      const eating = activity === ACTIVITY_CODES.eating;
      const working = activity === ACTIVITY_CODES.working;
      // Inside a tent or cottage: not drawn (and not hoverable) until it comes out.
      const inside = activity === ACTIVITY_CODES.inside;
      const fresh = m.fresh[id] === 1;
      m.fresh[id] = 0;

      // Turn along the shortest way round instead of snapping at each snapshot.
      let heading = m.heading[id] ?? 0;
      let diff = target - heading;
      diff -= Math.round(diff / (2 * Math.PI)) * 2 * Math.PI;
      heading = fresh ? target : heading + diff * turn;
      m.heading[id] = heading;

      // Steps follow ground covered, so feet match the pace at every speed and stop when paused.
      const moved = Math.hypot(x - (m.lastX[id] ?? x), z - (m.lastZ[id] ?? z));
      m.lastX[id] = x;
      m.lastZ[id] = z;
      if (walking && moved < MAX_STEP_DISTANCE) m.phase[id] = (m.phase[id] ?? 0) + moved * STRIDE_PER_UNIT;
      m.walk[id] = ease(m.walk[id], walking ? 1 : 0, fresh ? 1 : blend);
      m.rest[id] = ease(m.rest[id], resting ? 1 : 0, fresh ? 1 : blend);
      m.eat[id] = ease(m.eat[id], eating ? 1 : 0, fresh ? 1 : blend);
      m.work[id] = ease(m.work[id], working ? 1 : 0, fresh ? 1 : blend);
      m.dead[id] = ease(m.dead[id], dead ? 1 : 0, fresh ? 1 : fall);
      m.lift[id] = ease(m.lift[id], body === BODY_CODES.carried ? 1 : 0, fresh ? 1 : blend);
      // Only the walking and standing poses come with the arms in a hold; put down, the arms ease back from the last one.
      const grip = resting || working ? 0 : gripOf(carrying);
      if (grip > 0) m.grip[id] = grip;
      m.hold[id] = resting || working ? 0 : ease(m.hold[id], grip > 0 ? 1 : 0, fresh ? 1 : blend);
      const walk = reducedMotion ? 0 : (m.walk[id] ?? 0);
      const rest = m.rest[id] ?? 0;
      const eat = m.eat[id] ?? 0;
      const down = m.dead[id] ?? 0;
      const lift = m.lift[id] ?? 0;
      const hold = m.hold[id] ?? 0;
      const clockTime = animate ? time + id * 0.37 : 0;

      // The pose: falling or fallen; else the activity's pose, mixed with the walk cycle while starting or stopping.
      if (down > 0.01) {
        oncePose(clips.death, down);
        // Lifted from the ground into a neighbour's arms, or laid down again.
        if (lift > 0.01) {
          pose.a = nearest();
          pose.b = clips.carried.start;
          pose.t = lift;
        }
      } else {
        if (resting) oncePose(clips.sit, 1);
        else if (working) loopPose(clips.swing, clockTime / SWING_SECONDS);
        else loopPose(clips.idle, clockTime / IDLE_SECONDS);
        if (walk > 0.01) {
          const base = nearest();
          loopPose(clips.walk, ((m.phase[id] ?? 0) + id) / (2 * Math.PI));
          if (walk < 0.99) {
            pose.a = nearest();
            pose.b = base;
            pose.t = 1 - walk;
          }
        }
        // The same frames again with the arms round the load.
        const held = (m.grip[id] ?? 0) * GRIP_FRAMES;
        if (hold > 0.99) {
          pose.a += held;
          pose.b += held;
        } else if (hold > 0.01) {
          pose.a = nearest();
          pose.b = pose.a + held;
          pose.t = hold;
        }
      }
      rig.frames.setXYZ(slot, pose.a, pose.b, pose.t);

      // Eating bends over the food, as before; the rest is in the animation.
      const nod = animate ? 0.25 + Math.sin(time * 6 + id) * 0.12 : 0.3;
      position.set(x, 0, z);
      rotation.setFromEuler(euler.set(eat * nod, heading, 0, 'YXZ'));
      // In its grave the middle of the body is where it is, not its feet. (Carried, it is where its bearer is,
      // facing the same way: the pose itself lies across the bearer's arms.)
      if (body === BODY_CODES.atGrave) {
        position.x -= Math.sin(heading) * BODY_MIDDLE * BUILD.z;
        position.z -= Math.cos(heading) * BODY_MIDDLE * BUILD.z;
      }
      figure.compose(position, rotation, BUILD);
      // Buried, only its grave shows (Graveyard.tsx). A grave that made room belongs to whoever lies there now.
      if (inside || body === BODY_CODES.buried || body === BODY_CODES.madeRoom) figure.copy(HIDDEN);
      figure.toArray(rig.matrices.array, slot * 16);

      if (body === BODY_CODES.buried) part.copy(GRAVE_BOX).premultiply(place.makeTranslation(x, 0, z));
      else part.multiplyMatrices(figure, lift > 0.5 ? CARRIED_BOX : HIT_BOX);
      hits.current?.setMatrixAt(id, part);
      const log =
        (carrying === CARRY_CODES.wood || carrying === CARRY_CODES.firewood) && down < 0.01
          ? part.multiplyMatrices(figure, carry.log)
          : HIDDEN;
      for (const mesh of logs.current) mesh.setMatrixAt(id, log);
      // Herbs go in the same sack, smaller and in the colour of their flowers.
      const herbs = carrying >= CARRY_CODES.herbs;
      const sack =
        (carrying === CARRY_CODES.grain || herbs) && down < 0.01
          ? part.multiplyMatrices(figure, herbs ? carry.herbs : carry.sack)
          : HIDDEN;
      for (const mesh of sacks.current) mesh.setMatrixAt(id, sack);
      const holds = herbs ? 1 + carrying - CARRY_CODES.herbs : 0;
      if (look.sack[id] !== holds) {
        look.sack[id] = holds;
        for (const mesh of sacks.current) paint(mesh, id, SACK_COLOURS[holds]!);
      }
      const stool = rest > 0.5 && down < 0.01 ? part.multiplyMatrices(figure, carry.stool) : HIDDEN;
      for (const mesh of stools.current) mesh.setMatrixAt(id, stool);
    }
    for (const rig of rigs.models) uploadRig(rig);
    for (const mesh of [hits.current, ...logs.current, ...sacks.current, ...stools.current]) {
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
    }
    // three computes an instanced mesh's bounds at its first raycast and keeps them, so
    // villagers who walked out of them (or weren't placed yet) could never be hovered or
    // clicked. Dropping them makes the next raycast recompute them from where everyone is.
    if (hits.current) hits.current.boundingSphere = null;
  });

  const onClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > DRAG_THRESHOLD_PX || event.instanceId === undefined) return;
    const { tool, view } = useAppStore.getState();
    if (tool !== 'select' || view !== 'world') return;
    event.stopPropagation();
    useAppStore.getState().select(pointedAt(event));
  };

  // Hovering shows the villager's name (Selection.tsx); only changes of villager reach the store.
  const onPointerMove = (event: ThreeEvent<PointerEvent>) => {
    if (event.instanceId === undefined || useAppStore.getState().view !== 'world') return;
    event.stopPropagation();
    useAppStore.getState().setHovered(pointedAt(event));
    document.body.style.cursor = 'pointer';
  };
  const onPointerOut = () => {
    useAppStore.getState().setHovered(null);
    document.body.style.cursor = '';
  };

  if (villagers.length === 0) return null;
  const count = villagers.length;
  return (
    <group>
      {rigs.models.flatMap((rig) => rig.meshes.map((mesh) => <primitive key={mesh.uuid} object={mesh} />))}
      <instancedMesh
        key={`hits-${count}`}
        ref={hits}
        args={[undefined, undefined, count]}
        onClick={onClick}
        onPointerMove={onPointerMove}
        onPointerOut={onPointerOut}
        frustumCulled={false}
      >
        <boxGeometry />
        <meshBasicMaterial visible={false} />
      </instancedMesh>
      {logKit.parts.map((p, i) => (
        <instancedMesh
          key={`log-${p.material}-${count}`}
          ref={(mesh) => {
            if (mesh) logs.current[i] = mesh;
          }}
          args={[p.geometry, undefined, count]}
          castShadow
          frustumCulled={false}
        >
          <meshLambertMaterial color={p.material === 'Wood' ? WOOD : `#${p.colour.getHexString()}`} flatShading />
        </instancedMesh>
      ))}
      {logKit.parts.map((p, i) => (
        <instancedMesh
          key={`stool-${p.material}-${count}`}
          ref={(mesh) => {
            if (mesh) stools.current[i] = mesh;
          }}
          args={[p.geometry, undefined, count]}
          castShadow
          receiveShadow
          frustumCulled={false}
        >
          <meshLambertMaterial color={p.material === 'Wood' ? WOOD : `#${p.colour.getHexString()}`} flatShading />
        </instancedMesh>
      ))}
      {sackKit.parts.map((p, i) => (
        <instancedMesh
          key={`sack-${p.material}-${count}`}
          ref={(mesh) => {
            if (mesh) sacks.current[i] = mesh;
          }}
          args={[p.geometry, undefined, count]}
          castShadow
          frustumCulled={false}
        >
          <meshLambertMaterial flatShading />
        </instancedMesh>
      ))}
    </group>
  );
}
