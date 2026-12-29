import { Html, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type { Group } from 'three';
import { MAX_CREATED_VILLAGERS, cellX, cellZ } from '../sim';
import { useAppStore } from '../state/store';
import { MINT } from './palette';
import { useHtmlPortal } from './htmlPortal';
import { interpolatedPosition } from './positions';

/** Keeps a group on a villager's interpolated position every frame. */
function useFollow(id: number | null) {
  const ref = useRef<Group>(null);
  const point = useMemo(() => ({ x: 0, z: 0 }), []);
  useFrame(() => {
    if (!ref.current || id === null) return;
    interpolatedPosition(id, point);
    ref.current.position.set(point.x, 0, point.z);
  });
  return ref;
}

/**
 * drei's <Html> creates its own React root, and unmounting one mid-render races
 * with React. So labels stay mounted and are hidden instead of removed.
 */
function NameTag({
  id,
  name,
  emphasis,
  hidden,
}: {
  id: number | null;
  name: string;
  emphasis: boolean;
  hidden: boolean;
}) {
  const ref = useFollow(id);
  const portal = useHtmlPortal();
  return (
    <group ref={ref}>
      <Html position={[0, 1.75, 0]} center portal={portal} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
        <div className={emphasis ? 'name-tag selected' : 'name-tag'} style={{ display: hidden ? 'none' : undefined }}>
          {name}
        </div>
      </Html>
    </group>
  );
}

const CREATED_SLOTS = Array.from({ length: MAX_CREATED_VILLAGERS }, (_, k) => k);

/**
 * Mint ring, name tag and dotted route for the selected villager. Names show on
 * hover and selection only, so no villager is singled out; villagers you created
 * stay labelled because they are yours.
 */
export function Selection() {
  const world = useAppStore((s) => s.world);
  const selectedId = useAppStore((s) => s.selectedId);
  const hoveredId = useAppStore((s) => s.hoveredId);
  const selected = useAppStore((s) => s.selected);
  // The split experiment view draws two half-width worlds; screen-space labels would be misplaced there.
  const experiment = useAppStore((s) => s.view === 'experiment');
  const ring = useFollow(selectedId);

  const terrain = world?.terrain;
  const route = useMemo(() => {
    if (!terrain || !selected || selected.buried || selected.route.length === 0) return null;
    return [
      [selected.x, 0.1, selected.z] as [number, number, number],
      ...selected.route.map((c) => [cellX(terrain, c), 0.1, cellZ(terrain, c)] as [number, number, number]),
    ];
  }, [terrain, selected]);
  const destination = route?.[route.length - 1];

  if (!world) return null;
  const chosen = selectedId === null ? null : world.villagers[selectedId];
  const hovered = hoveredId === null ? null : world.villagers[hoveredId];
  const created = world.villagers.filter((v) => v.created);

  return (
    <group>
      <NameTag
        id={hoveredId}
        name={hovered?.name ?? ''}
        emphasis={false}
        hidden={!hovered || hoveredId === selectedId || hovered.created || experiment}
      />
      {/* A fixed set of slots, so labels are never unmounted (see NameTag). */}
      {CREATED_SLOTS.map((k) => {
        const v = created[k];
        return (
          <NameTag
            key={k}
            id={v?.id ?? null}
            name={v?.name ?? ''}
            emphasis={false}
            hidden={!v || v.id === selectedId || experiment}
          />
        );
      })}
      <NameTag id={selectedId} name={chosen?.name ?? ''} emphasis hidden={selectedId === null || experiment} />
      {selectedId !== null && (
        <group ref={ring}>
          <mesh rotation-x={-Math.PI / 2} position-y={0.04}>
            <ringGeometry args={[0.36, 0.5, 32]} />
            <meshBasicMaterial color={MINT} />
          </mesh>
        </group>
      )}
      {route && <Line points={route} color={MINT} lineWidth={3} dashed dashSize={0.25} gapSize={0.2} />}
      {destination && (
        <mesh rotation-x={-Math.PI / 2} position={[destination[0], 0.06, destination[2]]}>
          <ringGeometry args={[0.18, 0.28, 24]} />
          <meshBasicMaterial color={MINT} />
        </mesh>
      )}
    </group>
  );
}
