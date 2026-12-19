import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { PerspectiveCamera, Vector3 } from 'three';
import type { MapControls } from 'three-stdlib';
import { useAppStore } from '../state/store';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';
import { interpolatedPosition } from './positions';
import { setScreenAxes } from './screenAxes';

/** Below this width the villager panel is a bottom sheet (styles.css). */
const SHEET_MAX_WIDTH = 720;

/**
 * While following, glides the camera and its target along with the selected
 * villager (or jumps, with reduced motion). On phones the view is shifted up so
 * the villager sits in the visible strip above the bottom sheet.
 */
export function CameraRig() {
  const controls = useThree((s) => s.controls) as MapControls | null;
  const point = useMemo(() => ({ x: 0, z: 0 }), []);
  const shift = useMemo(() => new Vector3(), []);
  const offsetKey = useRef('');
  const reducedMotion = usePrefersReducedMotion();

  useFrame((state, delta) => {
    const { following, selectedId, view } = useAppStore.getState();
    const camera = state.camera;
    const active = following && selectedId !== null && view === 'world';
    if (controls) setScreenAxes(controls.target.x - camera.position.x, controls.target.z - camera.position.z);

    // View offset for the bottom sheet. The experiment view draws its own viewports, so it never applies there.
    let sheetLift = 0;
    if (active && state.size.width < SHEET_MAX_WIDTH) {
      // Centre the villager in the strip between the top bar and the sheet.
      const sheet = document.querySelector('.villager-panel')?.getBoundingClientRect().height ?? 0;
      const bar = document.querySelector('.top-bar')?.getBoundingClientRect().height ?? 0;
      sheetLift = sheet > 0 ? Math.round((sheet - bar) / 2) : 0;
    }
    const { width, height } = state.size;
    const key = `${width}x${height}:${sheetLift}`;
    if (camera instanceof PerspectiveCamera && key !== offsetKey.current) {
      offsetKey.current = key;
      if (sheetLift > 0) camera.setViewOffset(width, height, 0, sheetLift, width, height);
      else camera.clearViewOffset();
    }

    if (!active || !controls) return;
    interpolatedPosition(selectedId, point);
    const t = reducedMotion ? 1 : 1 - Math.exp(-delta * 4);
    shift.set((point.x - controls.target.x) * t, 0, (point.z - controls.target.z) * t);
    controls.target.add(shift);
    camera.position.add(shift);
    controls.update();
  });
  return null;
}
