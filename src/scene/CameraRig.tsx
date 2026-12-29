import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Fog, PerspectiveCamera, Vector3 } from 'three';
import type { MapControls } from 'three-stdlib';
import { useAppStore } from '../state/store';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';
import { interpolatedPosition } from './positions';
import { setScreenAxes } from './screenAxes';
import {
  FOG_FROM,
  FOG_TO,
  furthest,
  NAMES_FROM,
  SHEET_MAX_WIDTH,
  spotView,
  valleyView,
  villageAt,
  villageView,
} from './views';

/** On phones the card covers the middle: how far below it is the middle of what it leaves free, in pixels. */
function belowMiddle(height: number): number {
  const card = document.querySelector('.world-card')?.getBoundingClientRect().bottom ?? 0;
  const tools = document.querySelector('.tool-bar')?.getBoundingClientRect().top ?? height;
  return Math.max(0, (card + tools - height) / 2);
}

/** A flight is over this close to where it goes, in cells. */
const ARRIVED = 0.1;

/**
 * Opens a world with the camera on a village people live in, wherever in the
 * land it stands. Flies to another, to a spot or up to where the whole valley is in view,
 * when the page asks (`flight`), until the player takes hold of the map. Tells
 * the page which village it is on, and when it is so far off that villages are names.
 * While following, glides the camera and its target along with the selected
 * villager. With reduced motion it jumps. On phones the view is shifted up so
 * the villager sits in the visible strip above the bottom sheet.
 */
export function CameraRig() {
  const controls = useThree((s) => s.controls) as MapControls | null;
  const point = useMemo(() => ({ x: 0, z: 0 }), []);
  const shift = useMemo(() => new Vector3(), []);
  const goal = useMemo(() => new Vector3(), []);
  const offsetKey = useRef('');
  const reducedMotion = usePrefersReducedMotion();
  const camera = useThree((s) => s.camera);
  const seed = useAppStore((s) => s.world?.seed);
  const opensAt = useAppStore((s) => s.world?.villages[s.world.opensOn]?.plaza);

  useEffect(() => {
    const { world } = useAppStore.getState();
    if (!controls || !world) return;
    const view = villageView(world.terrain, world.villages[world.opensOn]!);
    camera.position.fromArray(view.camera);
    controls.target.fromArray(view.target);
    controls.update();
  }, [controls, camera, seed, opensAt]);

  useEffect(() => {
    if (!controls) return;
    const land = () => useAppStore.setState({ flight: null });
    controls.addEventListener('start', land);
    return () => controls.removeEventListener('start', land);
  }, [controls]);

  useFrame((state, delta) => {
    const { following, selectedId, view, world, ground, flight, zoomedOut, shownVillage } = useAppStore.getState();
    const camera = state.camera;
    const controls = state.controls as MapControls | null;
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

    if (!controls || !world || !ground) return;
    const { terrain } = world;
    const t = reducedMotion ? 1 : 1 - Math.exp(-delta * 4);
    if (flight !== null) {
      const { camera: from, target } =
        flight === 'valley'
          ? valleyView(terrain, ground.villages, width, height)
          : typeof flight === 'number'
            ? villageView(terrain, ground.villages[flight] ?? ground.villages[0]!)
            : spotView(terrain, flight.cell, width < SHEET_MAX_WIDTH ? belowMiddle(height) : 0, height);
      controls.target.lerp(goal.fromArray(target), t);
      camera.position.lerp(goal.fromArray(from), t);
      controls.update();
      if (camera.position.distanceTo(goal) < ARRIVED) useAppStore.setState({ flight: null });
    } else if (active) {
      interpolatedPosition(selectedId, point);
      shift.set((point.x - controls.target.x) * t, 0, (point.z - controls.target.z) * t);
      controls.target.add(shift);
      camera.position.add(shift);
      controls.update();
    }

    // In the experiment view two worlds share the camera, and its names would be out of place.
    controls.maxDistance =
      view === 'world' || flight !== null ? furthest(terrain, ground.villages, width, height) : NAMES_FROM;
    const distance = controls.getDistance();
    const away = Math.max(1, distance / NAMES_FROM);
    if (state.scene.fog instanceof Fog) Object.assign(state.scene.fog, { near: FOG_FROM * away, far: FOG_TO * away });
    // On one part of land the furthest is just as far, and names would come and go there.
    const far = distance > NAMES_FROM + ARRIVED;
    const on =
      far || flight !== null ? null : villageAt(terrain, ground.villages, controls.target.x, controls.target.z);
    if (far !== zoomedOut || (on !== null && on !== shownVillage))
      useAppStore.setState({ zoomedOut: far, shownVillage: on ?? shownVillage });
  });
  return null;
}
