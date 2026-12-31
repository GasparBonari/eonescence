import { createPortal, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Color, Fog, PerspectiveCamera, Scene } from 'three';
import { experimentFrames } from '../state/simBridge';
import { useAppStore } from '../state/store';
import type { StaticWorld } from '../worker/protocol';
import { FramesContext } from './frameSource';
import { FOG } from './palette';
import { Lights, WorldContent } from './Scene';
import { FOG_FROM, FOG_TO } from './views';

/** Below this width the experiment shows one branch at a time. */
export const SPLIT_MIN_WIDTH = 720;
/** Fall back to one view if the split view stays below this frame rate. */
const MIN_FPS = 30;
const FPS_WINDOW_S = 2;
/** Consecutive slow windows (after a warm-up window) before falling back. */
const SLOW_WINDOWS = 3;

/**
 * Renders branch B into its own Three.js scene and takes over drawing: branch A
 * (the main scene) on the left half and B on the right, with one renderer,
 * scissored viewports and the same camera, so both views stay in step.
 */
export function ExperimentBranch({ world }: { world: StaticWorld }) {
  const branchScene = useMemo(() => {
    const scene = new Scene();
    scene.background = new Color(FOG);
    scene.fog = new Fog(FOG, FOG_FROM, FOG_TO);
    return scene;
  }, []);
  const ground = useAppStore((s) => s.branchGround?.b ?? s.ground);
  const get = useThree((s) => s.get);
  const fps = useRef({ frames: 0, elapsed: 0, windows: 0, slow: 0 });

  // Restore the full-canvas viewport and aspect when the experiment closes.
  useEffect(
    () => () => {
      const { gl, camera, size } = get();
      gl.setScissorTest(false);
      gl.setViewport(0, 0, size.width, size.height);
      if (camera instanceof PerspectiveCamera) {
        camera.aspect = size.width / Math.max(1, size.height);
        camera.updateProjectionMatrix();
      }
    },
    [get],
  );

  // Priority 1: this callback renders the frame instead of R3F's default render.
  useFrame(({ scene, gl, size, camera: frameCamera }, delta) => {
    if (!(frameCamera instanceof PerspectiveCamera)) return;
    const camera = frameCamera;
    const { experimentSide, experimentSlow } = useAppStore.getState();
    const width = size.width;
    const height = size.height;
    const split = width >= SPLIT_MIN_WIDTH && !experimentSlow;

    if (split) {
      const m = fps.current;
      m.frames += 1;
      m.elapsed += delta;
      if (m.elapsed >= FPS_WINDOW_S) {
        const rate = m.frames / m.elapsed;
        m.windows += 1;
        m.slow = m.windows > 1 && rate < MIN_FPS ? m.slow + 1 : 0;
        m.frames = 0;
        m.elapsed = 0;
        if (m.slow >= SLOW_WINDOWS) useAppStore.setState({ experimentSlow: true });
      }
    }

    gl.setScissorTest(true);
    if (split) {
      const half = Math.floor(width / 2);
      camera.aspect = half / height;
      camera.updateProjectionMatrix();
      gl.setViewport(0, 0, half, height);
      gl.setScissor(0, 0, half, height);
      gl.render(scene, camera);
      gl.setViewport(half, 0, width - half, height);
      gl.setScissor(half, 0, width - half, height);
      gl.render(branchScene, camera);
    } else {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      gl.setViewport(0, 0, width, height);
      gl.setScissor(0, 0, width, height);
      gl.render(experimentSide === 'a' ? scene : branchScene, camera);
    }
    gl.setScissorTest(false);
  }, 1);

  return createPortal(
    <FramesContext.Provider value={experimentFrames.b}>
      <Lights shadowMapSize={1024} turn={1} />
      {ground && (
        <WorldContent
          terrain={world.terrain}
          villages={ground.villages}
          cells={ground.cells}
          patches={ground.patches}
          seed={world.seed}
        />
      )}
    </FramesContext.Provider>,
    branchScene,
  );
}
