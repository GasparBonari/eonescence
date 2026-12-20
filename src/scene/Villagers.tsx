import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useRef } from 'react';
import { BoxGeometry, Color, Euler, Matrix4, Quaternion, Vector3, type InstancedMesh } from 'three';
import { ACTIVITY_CODES, CARRY_CODES, CARRY_CODE_STEP } from '../sim';
import { useFrames } from './frameSource';
import { useAppStore } from '../state/store';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';
import { SNAPSHOT_STRIDE } from '../worker/protocol';
import { CLOTHING, HAIR, SKIN, TROUSERS, WHEAT, WOOD } from './palette';
import { interpolatedPosition } from './positions';

/** Pointer travel in pixels above which a release counts as a drag, not a click. */
const DRAG_THRESHOLD_PX = 5;

const legGeometry = new BoxGeometry(0.1, 0.34, 0.1).translate(0, -0.17, 0);

/** Part offsets in the figure's own space (y up, facing +z). */
const BODY = new Matrix4().compose(new Vector3(0, 0.56, 0), new Quaternion(), new Vector3(1, 1, 1));
const HEAD = new Matrix4().makeTranslation(0, 0.96, 0);
const HAIR_OFFSET = new Matrix4().compose(new Vector3(0, 1.02, -0.03), new Quaternion(), new Vector3(1.08, 0.7, 1.08));
/** A log across the shoulder, and a sack of grain on the back. */
const LOG = new Matrix4().compose(
  new Vector3(0.12, 0.86, 0),
  new Quaternion().setFromEuler(new Euler(0, 0, Math.PI / 2 - 0.25)),
  new Vector3(1, 1, 1),
);
const SACK = new Matrix4().compose(new Vector3(0, 0.7, -0.2), new Quaternion(), new Vector3(1, 1.15, 0.8));
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

const figure = new Matrix4();
const part = new Matrix4();
const legMatrix = new Matrix4();
const rotation = new Quaternion();
const euler = new Euler();
const position = new Vector3();
const unit = new Vector3(1, 1, 1);
const legPosition = new Vector3();
const legRotation = new Quaternion();
const legEuler = new Euler();
const NO_VILLAGERS: never[] = [];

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

/**
 * Low-poly placeholder figures: one instanced mesh per body part (5 draw calls
 * for everyone). Poses come from the activity in each snapshot.
 */
export function Villagers() {
  const frames = useFrames();
  const world = useAppStore((s) => s.world);
  const villagers = world?.villagers ?? NO_VILLAGERS;
  const reducedMotion = usePrefersReducedMotion();
  const bodies = useRef<InstancedMesh>(null);
  const heads = useRef<InstancedMesh>(null);
  const hair = useRef<InstancedMesh>(null);
  const legsLeft = useRef<InstancedMesh>(null);
  const legsRight = useRef<InstancedMesh>(null);
  const logs = useRef<InstancedMesh>(null);
  const sacks = useRef<InstancedMesh>(null);
  // Per-frame scratch state lives in refs: the frame loop mutates it.
  const motion = useRef<Motion | null>(null);
  const point = useRef({ x: 0, z: 0 });

  useLayoutEffect(() => {
    const c = new Color();
    for (const v of villagers) {
      bodies.current?.setColorAt(v.id, c.set(CLOTHING[v.clothing] ?? '#888888'));
      hair.current?.setColorAt(v.id, c.set(HAIR[v.hair] ?? '#3b2a1e'));
      heads.current?.setColorAt(v.id, c.set(SKIN[(v.id * 7) % SKIN.length] ?? '#f1c7a0'));
    }
    for (const mesh of [bodies.current, hair.current, heads.current])
      if (mesh?.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [villagers]);

  useFrame(({ clock }, delta) => {
    const { prev, curr } = frames;
    if (!curr || !bodies.current) return;
    const paused = useAppStore.getState().paused;
    const time = clock.elapsedTime;
    if (motion.current?.heading.length !== villagers.length)
      motion.current = resizeMotion(motion.current, villagers.length);
    const m = motion.current;
    const animate = !reducedMotion && !paused;
    // Ease factors for this frame; reduced motion snaps straight to the target pose.
    const turn = reducedMotion ? 1 : 1 - Math.exp(-delta * TURN_RATE);
    const blend = reducedMotion ? 1 : 1 - Math.exp(-delta * POSE_RATE);
    const fall = reducedMotion ? 1 : 1 - Math.exp(-delta * FALL_RATE);

    for (let id = 0; id < villagers.length; id++) {
      const { x, z } = interpolatedPosition(id, point.current, frames);
      const code = curr[id * SNAPSHOT_STRIDE + 2] ?? 0;
      const activity = code % CARRY_CODE_STEP;
      const carry = Math.floor(code / CARRY_CODE_STEP);
      let target = m.targetHeading[id] ?? 0;
      if (prev) {
        const dx = (curr[id * SNAPSHOT_STRIDE] ?? 0) - (prev[id * SNAPSHOT_STRIDE] ?? 0);
        const dz = (curr[id * SNAPSHOT_STRIDE + 1] ?? 0) - (prev[id * SNAPSHOT_STRIDE + 1] ?? 0);
        if (dx * dx + dz * dz > 1e-6) target = m.targetHeading[id] = Math.atan2(dx, dz);
      }

      const walking = activity === ACTIVITY_CODES.walking;
      const resting = activity === ACTIVITY_CODES.resting;
      const eating = activity === ACTIVITY_CODES.eating;
      const dead = activity === ACTIVITY_CODES.dead;
      const working = activity === ACTIVITY_CODES.working;
      const fresh = m.fresh[id] === 1;
      m.fresh[id] = 0;

      // Turn along the shortest way round instead of snapping at each snapshot.
      let heading = m.heading[id] ?? 0;
      let diff = target - heading;
      diff -= Math.round(diff / (2 * Math.PI)) * 2 * Math.PI;
      heading = fresh ? target : heading + diff * turn;
      m.heading[id] = heading;

      // Steps follow ground covered, so legs match the pace at every speed and stop when paused.
      const moved = Math.hypot(x - (m.lastX[id] ?? x), z - (m.lastZ[id] ?? z));
      m.lastX[id] = x;
      m.lastZ[id] = z;
      if (walking && moved < MAX_STEP_DISTANCE) m.phase[id] = (m.phase[id] ?? 0) + moved * STRIDE_PER_UNIT;
      m.walk[id] = ease(m.walk[id], walking ? 1 : 0, fresh ? 1 : blend);
      m.rest[id] = ease(m.rest[id], resting ? 1 : 0, fresh ? 1 : blend);
      m.eat[id] = ease(m.eat[id], eating ? 1 : 0, fresh ? 1 : blend);
      m.work[id] = ease(m.work[id], working ? 1 : 0, fresh ? 1 : blend);
      m.dead[id] = ease(m.dead[id], dead ? 1 : 0, fresh ? 1 : fall);
      const walk = reducedMotion ? 0 : (m.walk[id] ?? 0);
      const rest = m.rest[id] ?? 0;
      const eat = m.eat[id] ?? 0;
      const down = m.dead[id] ?? 0;

      const phase = (m.phase[id] ?? 0) + id;
      const stride = Math.sin(phase) * 0.6 * walk * (1 - down);
      const legSwing = stride * (1 - rest) + rest * (-Math.PI / 2);
      const bob = Math.abs(Math.sin(phase)) * 0.05 * walk;
      const y = bob * (1 - rest) + rest * -0.3 + down * 0.12;
      const nod = animate ? 0.25 + Math.sin(time * 6 + id) * 0.12 : 0.3;
      // Cutting and reaping: a steady swing from the waist.
      const chop = animate ? 0.35 + Math.sin(time * 5 + id) * 0.3 : 0.4;
      const tilt = eat * nod + (m.work[id] ?? 0) * chop;
      const roll = down * (Math.PI / 2);

      position.set(x, y, z);
      rotation.setFromEuler(euler.set(tilt, heading, roll, 'YXZ'));
      figure.compose(position, rotation, unit);

      bodies.current.setMatrixAt(id, part.multiplyMatrices(figure, BODY));
      heads.current?.setMatrixAt(id, part.multiplyMatrices(figure, HEAD));
      hair.current?.setMatrixAt(id, part.multiplyMatrices(figure, HAIR_OFFSET));
      logs.current?.setMatrixAt(id, carry === CARRY_CODES.wood ? part.multiplyMatrices(figure, LOG) : HIDDEN);
      sacks.current?.setMatrixAt(id, carry === CARRY_CODES.grain ? part.multiplyMatrices(figure, SACK) : HIDDEN);
      for (const [mesh, side, swing] of [
        [legsLeft.current, -0.08, legSwing],
        [legsRight.current, 0.08, stride * -(1 - rest) + rest * (-Math.PI / 2)],
      ] as const) {
        legMatrix.compose(legPosition.set(side, 0.34, 0), legRotation.setFromEuler(legEuler.set(swing, 0, 0)), unit);
        mesh?.setMatrixAt(id, part.multiplyMatrices(figure, legMatrix));
      }
    }
    for (const mesh of [
      bodies.current,
      heads.current,
      hair.current,
      legsLeft.current,
      legsRight.current,
      logs.current,
      sacks.current,
    ]) {
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
    }
  });

  const onClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > DRAG_THRESHOLD_PX || event.instanceId === undefined) return;
    const { tool, view } = useAppStore.getState();
    if (tool !== 'select' || view !== 'world') return;
    event.stopPropagation();
    useAppStore.getState().select(event.instanceId);
  };

  // Hovering shows the villager's name (Selection.tsx); only changes of villager reach the store.
  const onPointerMove = (event: ThreeEvent<PointerEvent>) => {
    if (event.instanceId === undefined || useAppStore.getState().view !== 'world') return;
    event.stopPropagation();
    useAppStore.getState().setHovered(event.instanceId);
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
      <instancedMesh
        ref={bodies}
        args={[undefined, undefined, count]}
        castShadow
        onClick={onClick}
        onPointerMove={onPointerMove}
        onPointerOut={onPointerOut}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.15, 0.22, 0.5, 6]} />
        <meshStandardMaterial flatShading roughness={0.8} />
      </instancedMesh>
      <instancedMesh
        ref={heads}
        args={[undefined, undefined, count]}
        castShadow
        onClick={onClick}
        onPointerMove={onPointerMove}
        onPointerOut={onPointerOut}
        frustumCulled={false}
      >
        <icosahedronGeometry args={[0.15, 1]} />
        <meshStandardMaterial flatShading roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={hair} args={[undefined, undefined, count]} frustumCulled={false}>
        <icosahedronGeometry args={[0.15, 1]} />
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={legsLeft} args={[legGeometry, undefined, count]} castShadow frustumCulled={false}>
        <meshStandardMaterial color={TROUSERS} flatShading />
      </instancedMesh>
      <instancedMesh ref={legsRight} args={[legGeometry, undefined, count]} castShadow frustumCulled={false}>
        <meshStandardMaterial color={TROUSERS} flatShading />
      </instancedMesh>
      <instancedMesh ref={logs} args={[undefined, undefined, count]} castShadow frustumCulled={false}>
        <cylinderGeometry args={[0.06, 0.06, 0.6, 6]} />
        <meshStandardMaterial color={WOOD} flatShading />
      </instancedMesh>
      <instancedMesh ref={sacks} args={[undefined, undefined, count]} castShadow frustumCulled={false}>
        <icosahedronGeometry args={[0.13, 0]} />
        <meshStandardMaterial color={WHEAT} flatShading roughness={1} />
      </instancedMesh>
    </group>
  );
}
