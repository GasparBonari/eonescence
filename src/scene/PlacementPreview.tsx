import { Html } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { useState } from 'react';
import { FOOD_DROP_NOTICE_RADIUS, COMMAND_MESSAGES, cellAt, cellX, cellZ } from '../sim';
import { placementProblemAt, useAppStore } from '../state/store';
import { useHtmlPortal } from './htmlPortal';
import { INVALID, MINT } from './palette';

const DRAG_THRESHOLD_PX = 5;

/**
 * An invisible ground plane that catches pointer events: in Select mode a click
 * on empty ground clears the selection; in Add food mode it previews and places.
 */
export function GroundInput() {
  const tool = useAppStore((s) => s.tool);
  const patches = useAppStore((s) => s.ground?.patches);
  const world = useAppStore((s) => s.world);
  const keyboardCell = useAppStore((s) => s.placementCell);
  const [pointerCell, setPointerCell] = useState<number | null>(null);
  const portal = useHtmlPortal();

  if (!world) return null;
  const { terrain } = world;
  // Re-render when food changes, since that changes which cells are free.
  void patches;
  const problemAt = placementProblemAt;
  const hover = keyboardCell ?? pointerCell;

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (tool !== 'addFood') return;
    // The pointer takes over from the keyboard preview.
    if (useAppStore.getState().placementCell !== null) useAppStore.getState().setPlacementCell(null);
    setPointerCell(cellAt(terrain, e.point.x, e.point.z));
  };

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > DRAG_THRESHOLD_PX) return;
    const state = useAppStore.getState();
    if (tool === 'select') {
      state.select(null);
      return;
    }
    const cell = cellAt(terrain, e.point.x, e.point.z);
    const problem = problemAt(cell);
    if (problem) state.showToast(COMMAND_MESSAGES[problem]);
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
        onPointerOut={() => setPointerCell(null)}
        onClick={onClick}
      >
        <planeGeometry args={[terrain.size, terrain.size]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <group
        position={[showing ? cellX(terrain, hover) : 0, 0.05, showing ? cellZ(terrain, hover) : 0]}
        visible={showing}
      >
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
          <meshLambertMaterial color={colour} transparent opacity={0.6} />
        </mesh>
        {/* Always mounted (see Selection.tsx): hidden rather than removed. */}
        <Html position={[0, 0.9, 0]} center portal={portal} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
          <div
            className={problem ? 'place-hint invalid' : 'place-hint'}
            style={{ display: showing ? undefined : 'none' }}
          >
            {problem ? COMMAND_MESSAGES[problem] : 'Villagers within the ring will notice'}
          </div>
        </Html>
      </group>
    </group>
  );
}
