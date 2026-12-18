import { useFrame, useThree } from '@react-three/fiber';
import { useMemo } from 'react';
import { Vector3 } from 'three';
import type { MapControls } from 'three-stdlib';
import { useAppStore } from '../state/store';
import { interpolatedPosition } from './positions';

/** While following, glides the camera and its target along with the selected villager. */
export function CameraRig() {
  const controls = useThree((s) => s.controls) as MapControls | null;
  const point = useMemo(() => ({ x: 0, z: 0 }), []);
  const shift = useMemo(() => new Vector3(), []);

  useFrame((state, delta) => {
    const { following, selectedId } = useAppStore.getState();
    if (!following || selectedId === null || !controls) return;
    interpolatedPosition(selectedId, point);
    const t = 1 - Math.exp(-delta * 4);
    shift.set((point.x - controls.target.x) * t, 0, (point.z - controls.target.z) * t);
    controls.target.add(shift);
    state.camera.position.add(shift);
    controls.update();
  });
  return null;
}
