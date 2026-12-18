import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, Object3D, type InstancedMesh, type Mesh } from 'three';
import { frames } from '../state/simBridge';
import { useAppStore } from '../state/store';
import { SNAPSHOT_INTERVAL_MS, SNAPSHOT_STRIDE } from '../worker/protocol';
import { CLOTHING, MINT } from './palette';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';

/** Pointer travel in pixels above which a release counts as a drag, not a click. */
const DRAG_THRESHOLD_PX = 5;
const BODY_HEIGHT = 0.45;

/** Placeholder figures: one instanced capsule per villager, interpolated between snapshots. */
export function Villagers() {
  const villagers = useAppStore((s) => s.villagers);
  const selectedId = useAppStore((s) => s.selectedId);
  const select = useAppStore((s) => s.select);
  const reducedMotion = usePrefersReducedMotion();
  const bodies = useRef<InstancedMesh>(null);
  const ring = useRef<Mesh>(null);
  const dummy = useMemo(() => new Object3D(), []);

  useLayoutEffect(() => {
    const mesh = bodies.current;
    if (!mesh) return;
    const colour = new Color();
    for (const v of villagers) mesh.setColorAt(v.id, colour.set(CLOTHING[v.clothing] ?? '#888888'));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [villagers]);

  useFrame(({ clock }) => {
    const mesh = bodies.current;
    const { prev, curr, receivedAt } = frames;
    if (!mesh || !curr) return;
    const t = Math.min((performance.now() - receivedAt) / SNAPSHOT_INTERVAL_MS, 1);
    const animate = !reducedMotion && !useAppStore.getState().paused;
    const selected = useAppStore.getState().selectedId;

    for (let id = 0; id < villagers.length; id++) {
      const o = id * SNAPSHOT_STRIDE;
      const cx = curr[o] ?? 0;
      const cz = curr[o + 1] ?? 0;
      const x = prev ? (prev[o] ?? cx) + (cx - (prev[o] ?? cx)) * t : cx;
      const z = prev ? (prev[o + 1] ?? cz) + (cz - (prev[o + 1] ?? cz)) * t : cz;
      const moving = curr[o + 2] === 1;
      const bob = moving && animate ? Math.abs(Math.sin(clock.elapsedTime * 9 + id)) * 0.08 : 0;
      dummy.position.set(x, BODY_HEIGHT + bob, z);
      dummy.updateMatrix();
      mesh.setMatrixAt(id, dummy.matrix);
      if (id === selected && ring.current) ring.current.position.set(x, 0.03, z);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  const onClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > DRAG_THRESHOLD_PX || event.instanceId === undefined) return;
    event.stopPropagation();
    select(event.instanceId);
  };

  return (
    <>
      <instancedMesh
        key={villagers.length}
        ref={bodies}
        args={[undefined, undefined, villagers.length]}
        castShadow
        onClick={onClick}
      >
        <capsuleGeometry args={[0.22, 0.5, 3, 7]} />
        <meshStandardMaterial flatShading roughness={0.8} />
      </instancedMesh>
      <mesh ref={ring} rotation-x={-Math.PI / 2} visible={selectedId !== null}>
        <ringGeometry args={[0.38, 0.55, 24]} />
        <meshBasicMaterial color={MINT} />
      </mesh>
    </>
  );
}
