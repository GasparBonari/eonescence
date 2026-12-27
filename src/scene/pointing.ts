import type { ThreeEvent } from '@react-three/fiber';
import { useAppStore } from '../state/store';

/** Pointer travel in pixels above which a release counts as a drag, not a click. */
const DRAG_THRESHOLD_PX = 5;
/** How much nearer someone must be to count as standing in front (m). */
const IN_FRONT = 0.05;

/**
 * The box under the pointer: the nearest, and of those standing in one spot always the same one. Rounding
 * and people's swaying would decide it otherwise, and a click could take another than the one whose name is shown.
 */
function boxPointedAt(event: ThreeEvent<PointerEvent | MouseEvent>): number | null {
  let box: number | null = null;
  for (const hit of event.intersections) {
    if (hit.object !== event.object || hit.instanceId === undefined || hit.distance > event.distance + IN_FRONT)
      continue;
    if (box === null || hit.instanceId < box) box = hit.instanceId;
  }
  return box;
}

/**
 * Handlers for the unseen boxes that take clicks and hover for people. `whoAt`
 * says whose box it is (a villager's id).
 */
export function pointingAt(whoAt: (box: number) => number | undefined) {
  const pointedAt = (event: ThreeEvent<PointerEvent | MouseEvent>) => {
    const box = boxPointedAt(event);
    return (box === null ? undefined : whoAt(box)) ?? null;
  };
  return {
    onClick: (event: ThreeEvent<MouseEvent>) => {
      if (event.delta > DRAG_THRESHOLD_PX || event.instanceId === undefined) return;
      const { tool, view, select } = useAppStore.getState();
      if (tool !== 'select' || view !== 'world') return;
      event.stopPropagation();
      select(pointedAt(event));
    },
    // Hovering shows the villager's name (Selection.tsx); only changes of villager reach the store.
    onPointerMove: (event: ThreeEvent<PointerEvent>) => {
      if (event.instanceId === undefined || useAppStore.getState().view !== 'world') return;
      event.stopPropagation();
      useAppStore.getState().setHovered(pointedAt(event));
      document.body.style.cursor = 'pointer';
    },
    onPointerOut: () => {
      useAppStore.getState().setHovered(null);
      document.body.style.cursor = '';
    },
  };
}
