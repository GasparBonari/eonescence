import { useEffect } from 'react';
import { placementProblemAt, useAppStore } from '../state/store';
import { COMMAND_MESSAGES } from '../sim';
import { screenAxes } from '../scene/screenAxes';

/** Grid step for an arrow key, following the camera so Up moves the drop up the screen. */
function arrowStep(key: string): [number, number] | null {
  const { up, right } = screenAxes;
  if (key === 'ArrowUp') return up;
  if (key === 'ArrowDown') return [-up[0], -up[1]];
  if (key === 'ArrowRight') return right;
  if (key === 'ArrowLeft') return [-right[0], -right[1]];
  return null;
}

/**
 * Space pauses (unless a control has focus). Escape cancels the active tool,
 * then clears the selection. With Add food armed, the arrow keys move the drop
 * preview (Shift: three cells) and Enter drops it.
 */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const state = useAppStore.getState();
      // An open dialog handles its own keys (Escape closes it).
      if (document.querySelector('dialog[open]')) return;
      if (event.key === 'Escape') {
        if (target?.closest('input, select, textarea, [contenteditable="true"]')) return;
        if (state.tool !== 'select') state.setTool('select');
        else state.select(null);
        return;
      }
      if (state.tool === 'addFood' && !target?.closest('input, select, textarea, [contenteditable="true"]')) {
        const arrow = arrowStep(event.key);
        if (arrow) {
          event.preventDefault();
          const step = event.shiftKey ? 3 : 1;
          state.movePlacement(arrow[0] * step, arrow[1] * step);
          return;
        }
        // Enter drops, unless it is activating some other button.
        const cell = state.placementCell;
        if (event.key === 'Enter' && cell !== null && !target?.closest('button:not([data-add-food])')) {
          event.preventDefault();
          const problem = placementProblemAt(cell);
          if (problem) state.showToast(COMMAND_MESSAGES[problem]);
          else state.placeFood(cell);
          return;
        }
      }
      // Space activates focused buttons, so only treat it as pause elsewhere.
      if (event.code === 'Space' && !target?.closest('button, input, select, textarea, [contenteditable="true"]')) {
        event.preventDefault();
        state.togglePaused();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
