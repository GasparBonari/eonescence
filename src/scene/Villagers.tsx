import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useRef } from 'react';
import { BoxGeometry, Color, Euler, Matrix4, Quaternion, Vector3, type InstancedMesh } from 'three';
import { ACTIVITY_CODES } from '../sim';
import { useFrames } from './frameSource';
import { useAppStore } from '../state/store';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';
import { SNAPSHOT_STRIDE } from '../worker/protocol';
import { CLOTHING, HAIR, SKIN, TROUSERS } from './palette';
import { interpolatedPosition } from './positions';

/** Pointer travel in pixels above which a release counts as a drag, not a click. */
const DRAG_THRESHOLD_PX = 5;

const legGeometry = new BoxGeometry(0.1, 0.34, 0.1).translate(0, -0.17, 0);

/** Part offsets in the figure's own space (y up, facing +z). */
const BODY = new Matrix4().compose(new Vector3(0, 0.56, 0), new Quaternion(), new Vector3(1, 1, 1));
const HEAD = new Matrix4().makeTranslation(0, 0.96, 0);
const HAIR_OFFSET = new Matrix4().compose(new Vector3(0, 1.02, -0.03), new Quaternion(), new Vector3(1.08, 0.7, 1.08));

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
  // Per-frame scratch state lives in refs: the frame loop mutates it.
  const headings = useRef(new Float32Array(0));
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

  useFrame(({ clock }) => {
    const { prev, curr } = frames;
    if (!curr || !bodies.current) return;
    const paused = useAppStore.getState().paused;
    const time = clock.elapsedTime;
    if (headings.current.length !== villagers.length) headings.current = new Float32Array(villagers.length);
    const heading = headings.current;

    for (let id = 0; id < villagers.length; id++) {
      const { x, z } = interpolatedPosition(id, point.current, frames);
      const activity = curr[id * SNAPSHOT_STRIDE + 2] ?? 0;
      if (prev) {
        const dx = (curr[id * SNAPSHOT_STRIDE] ?? 0) - (prev[id * SNAPSHOT_STRIDE] ?? 0);
        const dz = (curr[id * SNAPSHOT_STRIDE + 1] ?? 0) - (prev[id * SNAPSHOT_STRIDE + 1] ?? 0);
        if (dx * dx + dz * dz > 1e-6) heading[id] = Math.atan2(dx, dz);
      }
      const walking = activity === ACTIVITY_CODES.walking;
      const animate = !reducedMotion && !paused;
      const phase = animate && walking ? time * 9 + id : 0;
      const bob = walking && animate ? Math.abs(Math.sin(phase)) * 0.05 : 0;

      let y = bob;
      let tilt = 0;
      let roll = 0;
      let legSwing = walking ? Math.sin(phase) * 0.6 : 0;
      if (activity === ACTIVITY_CODES.resting) {
        y = -0.3;
        legSwing = -Math.PI / 2;
      } else if (activity === ACTIVITY_CODES.eating) {
        tilt = animate ? 0.25 + Math.sin(time * 6 + id) * 0.12 : 0.3;
      } else if (activity === ACTIVITY_CODES.dead) {
        roll = Math.PI / 2;
        y = 0.12;
        legSwing = 0;
      }

      position.set(x, y, z);
      rotation.setFromEuler(euler.set(tilt, heading[id] ?? 0, roll, 'YXZ'));
      figure.compose(position, rotation, unit);

      bodies.current.setMatrixAt(id, part.multiplyMatrices(figure, BODY));
      heads.current?.setMatrixAt(id, part.multiplyMatrices(figure, HEAD));
      hair.current?.setMatrixAt(id, part.multiplyMatrices(figure, HAIR_OFFSET));
      for (const [mesh, side, swing] of [
        [legsLeft.current, -0.08, legSwing],
        [legsRight.current, 0.08, activity === ACTIVITY_CODES.resting ? legSwing : -legSwing],
      ] as const) {
        legMatrix.compose(legPosition.set(side, 0.34, 0), legRotation.setFromEuler(legEuler.set(swing, 0, 0)), unit);
        mesh?.setMatrixAt(id, part.multiplyMatrices(figure, legMatrix));
      }
    }
    for (const mesh of [bodies.current, heads.current, hair.current, legsLeft.current, legsRight.current]) {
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

  if (villagers.length === 0) return null;
  const count = villagers.length;
  return (
    <group>
      <instancedMesh
        ref={bodies}
        args={[undefined, undefined, count]}
        castShadow
        onClick={onClick}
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
    </group>
  );
}
