import { Html } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { useState } from 'react';
import {
  FOOD_DROP_NOTICE_RADIUS,
  PLACEMENT_MESSAGES,
  cellAt,
  cellX,
  cellZ,
  placementProblem,
  MAP_HALF_SIZE,
} from '../sim';
import { frames } from '../state/simBridge';
import { useAppStore } from '../state/store';
import { INVALID, MINT } from './palette';

const DRAG_THRESHOLD_PX = 5;

/**
 * An invisible ground plane that catches pointer events: in Select mode a click
 * on empty ground clears the selection; in Add food mode it previews and places.
 */
export function GroundInput() {
  const tool = useAppStore((s) => s.tool);
  const patches = useAppStore((s) => s.patches);
  const world = useAppStore((s) => s.world);
  const [hover, setHover] = useState<number | null>(null);

  if (!world) return null;

  const problemAt = (cell: number) => {
    const portions = frames.portions;
    const food = patches.filter((p) => (portions?.[p.id] ?? 0) >= 0).map((p) => p.cell);
    return placementProblem(world.terrain.cells, food, frames.reachable ?? new Uint8Array(0), cell);
  };

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (tool !== 'addFood') return;
    setHover(cellAt(e.point.x, e.point.z));
  };

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > DRAG_THRESHOLD_PX) return;
    const state = useAppStore.getState();
    if (tool === 'select') {
      state.select(null);
      return;
    }
    const cell = cellAt(e.point.x, e.point.z);
    const problem = problemAt(cell);
    if (problem) state.showToast(PLACEMENT_MESSAGES[problem]);
    else state.placeFood(cell);
  };

  const showing = tool === 'addFood' && hover !== null && hover >= 0;
  const problem = showing ? problemAt(hover) : null;
  const colour = problem ? INVALID : MINT;

  return (
    <group>
      <mesh
        rotation-x={-Math.PI / 2}
        position-y={0.01}
        onPointerMove={onMove}
        onPointerOut={() => setHover(null)}
        onClick={onClick}
      >
        <planeGeometry args={[MAP_HALF_SIZE * 2, MAP_HALF_SIZE * 2]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <group position={[showing ? cellX(hover) : 0, 0.05, showing ? cellZ(hover) : 0]} visible={showing}>
        <mesh rotation-x={-Math.PI / 2}>
          <ringGeometry args={[FOOD_DROP_NOTICE_RADIUS - 0.12, FOOD_DROP_NOTICE_RADIUS, 96]} />
          <meshBasicMaterial color={colour} transparent opacity={0.85} />
        </mesh>
        <mesh rotation-x={-Math.PI / 2}>
          <circleGeometry args={[FOOD_DROP_NOTICE_RADIUS, 64]} />
          <meshBasicMaterial color={colour} transparent opacity={0.08} depthWrite={false} />
        </mesh>
        <mesh position-y={0.18}>
          <boxGeometry args={[0.7, 0.36, 0.55]} />
          <meshStandardMaterial color={colour} transparent opacity={0.6} />
        </mesh>
        {/* Always mounted (see Selection.tsx): hidden rather than removed. */}
        <Html position={[0, 0.9, 0]} center style={{ pointerEvents: 'none' }}>
          <div
            className={problem ? 'place-hint invalid' : 'place-hint'}
            style={{ display: showing ? undefined : 'none' }}
          >
            {problem ? PLACEMENT_MESSAGES[problem] : 'Villagers within the ring will notice'}
          </div>
        </Html>
      </group>
    </group>
  );
}
