import { useEffect } from 'react';
import { useAppStore } from '../state/store';

/** Space pauses, Escape clears the selection. Ignored while typing or on a focused button. */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('button, input, select, textarea, [contenteditable="true"]')) return;
      if (event.code === 'Space') {
        event.preventDefault();
        useAppStore.getState().togglePaused();
      } else if (event.key === 'Escape') {
        useAppStore.getState().select(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
