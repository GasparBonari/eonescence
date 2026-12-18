import { useEffect } from 'react';
import { useAppStore } from '../state/store';

/**
 * Space pauses (unless a control has focus). Escape cancels the active tool,
 * then clears the selection.
 */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const state = useAppStore.getState();
      if (event.key === 'Escape') {
        if (target?.closest('input, select, textarea, [contenteditable="true"]')) return;
        if (state.tool !== 'select') state.setTool('select');
        else state.select(null);
        return;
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
