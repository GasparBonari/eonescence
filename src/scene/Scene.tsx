import { MapControls } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { memo, Suspense, useRef } from 'react';
import type { DirectionalLight } from 'three';
import type { Terrain as Land } from '../sim';
import { experimentFrames, frames } from '../state/simBridge';
import { useAppStore } from '../state/store';
import { Bridge, Mill } from './Buildings';
import { Campfire } from './Campfire';
import { Granary } from './Granary';
import { Plots, Tents } from './Homes';
import { CameraRig } from './CameraRig';
import { ExperimentBranch } from './ExperimentBranch';
import { Fields } from './Fields';
import { Food } from './Food';
import { FramesContext } from './frameSource';
import { Graveyard } from './Graveyard';
import { FOG } from './palette';
import { preloadCharacters } from './characters';
import { preloadModels } from './kit';
import { GroundInput } from './PlacementPreview';
import { RiverBanks } from './RiverBanks';
import { Selection } from './Selection';
import { Terrain } from './Terrain';
import { Vegetation } from './Vegetation';
import { Villagers } from './Villagers';
import { Water } from './Water';
import { Weather } from './Weather';

const SHADOW_EXTENT = 32;

/** Shadows are redrawn once in this many frames: a shadow one frame behind its villager can't be seen. */
const SHADOW_EVERY = 2;

/**
 * Warm sun and sky light. Each rendered scene (the main one, an experiment
 * branch) needs its own; `turn` spreads their shadow redraws over different frames.
 */
export function Lights({ shadowMapSize = 2048, turn = 0 }: { shadowMapSize?: number; turn?: number }) {
  const sun = useRef<DirectionalLight>(null);
  const frame = useRef(0);
  useFrame(() => {
    if (sun.current && frame.current % SHADOW_EVERY === turn) sun.current.shadow.needsUpdate = true;
    frame.current++;
  });
  return (
    <>
      <hemisphereLight args={['#d9e4f2', '#7a6a3c', 1.0]} />
      <directionalLight
        ref={sun}
        position={[-26, 21, 14]}
        intensity={3.0}
        color="#ffcf94"
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-autoUpdate={false}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-SHADOW_EXTENT}
        shadow-camera-right={SHADOW_EXTENT}
        shadow-camera-top={SHADOW_EXTENT}
        shadow-camera-bottom={-SHADOW_EXTENT}
      />
    </>
  );
}

preloadModels();
preloadCharacters();

/**
 * Everything that shows one world. Reads per-frame data from FramesContext.
 * The models load once; until then the world is empty sky. Someone who comes
 * changes neither the land nor the seed, so nothing here has to look again.
 */
export const WorldContent = memo(function WorldContent({ terrain, seed }: { terrain: Land; seed: string }) {
  return (
    <Suspense fallback={null}>
      <Terrain terrain={terrain} seed={seed} />
      <Water terrain={terrain} seed={seed} />
      <RiverBanks terrain={terrain} seed={seed} />
      <Bridge terrain={terrain} />
      <Tents terrain={terrain} />
      <Plots terrain={terrain} />
      <Mill terrain={terrain} />
      <Fields terrain={terrain} seed={seed} />
      <Granary terrain={terrain} />
      <Campfire terrain={terrain} />
      <Graveyard terrain={terrain} seed={seed} />
      <Vegetation terrain={terrain} seed={seed} />
      <Food />
      <Villagers />
      <Weather seed={seed} />
    </Suspense>
  );
});

/**
 * Elevated three-quarter view: drag to pan, scroll or pinch to zoom, right-drag
 * to rotate. In the experiment view the main scene shows branch A and a second
 * scene shows branch B, both through the same camera.
 */
export function Scene() {
  const world = useAppStore((s) => s.world);
  const tool = useAppStore((s) => s.tool);
  const experiment = useAppStore((s) => s.view === 'experiment');

  return (
    <Canvas
      shadows="soft"
      dpr={[1, 1.75]}
      camera={{ position: [0, 34, 34], fov: 34, near: 0.5, far: 400 }}
      aria-label={
        experiment
          ? 'Two copies of Riverbend side by side: normal rainfall on the left, drought on the right'
          : 'Riverbend village, a 3D view of villagers going about their day'
      }
      style={{ cursor: tool === 'addFood' ? 'crosshair' : 'auto' }}
    >
      <color attach="background" args={[FOG]} />
      <fog attach="fog" args={[FOG, 60, 130]} />
      <Lights shadowMapSize={experiment ? 1024 : 2048} />
      {world && (
        <FramesContext.Provider value={experiment ? experimentFrames.a : frames}>
          <WorldContent terrain={world.terrain} seed={world.seed} />
          {/* Always mounted: their labels must never unmount mid-render (see ARCHITECTURE.md). */}
          <Selection />
          <GroundInput />
        </FramesContext.Provider>
      )}
      {world && experiment && <ExperimentBranch world={world} />}
      <MapControls
        makeDefault
        enableDamping
        screenSpacePanning={false}
        target={[-4, 0, -1]}
        maxPolarAngle={1.2}
        minDistance={8}
        maxDistance={75}
      />
      <CameraRig />
    </Canvas>
  );
}
