import { useThree } from '@react-three/fiber';
import { useMemo, type RefObject } from 'react';

/**
 * A fixed container for drei <Html> labels. Without it, <Html> picks
 * `events.connected || canvas.parentNode`, and when that changes after mount it
 * unmounts its React root mid-render and remounts into the same element; the
 * late unmount can wipe the new content, so a label silently disappears.
 */
export function useHtmlPortal(): RefObject<HTMLElement> {
  const parent = useThree((s) => s.gl.domElement.parentNode as HTMLElement);
  return useMemo(() => ({ current: parent }), [parent]);
}
