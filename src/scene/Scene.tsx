import { MapControls } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { Fragment, memo, Suspense, useRef } from 'react';
import { Vector3, type DirectionalLight } from 'three';
import type { MapControls as Controls } from 'three-stdlib';
import type { Terrain as Land, VillagePlaces } from '../sim';
import { experimentFrames, frames } from '../state/simBridge';
import { useAppStore, type ShownGround } from '../state/store';
import { BridgeLogs, Bridges, Mill } from './Buildings';
import { Campfire } from './Campfire';
import { Dug } from './Dug';
import { Granary } from './Granary';
import { Plots, Tents } from './Homes';
import { CameraRig } from './CameraRig';
import { ExperimentBranch } from './ExperimentBranch';
import { Fields } from './Fields';
import { Fish } from './Fish';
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
import { VillageLands } from './VillageLand';
import { VillageNames } from './VillageNames';
import { Villagers } from './Villagers';
import { FIELD_OF_VIEW, FOG_FROM, FOG_TO, NAMES_FROM, OPENING_VIEW } from './views';
import { Water } from './Water';
import { Weather } from './Weather';

/** Shadows are drawn this far round where the camera looks, as a share of its distance: from close by they are finer. */
const SHADOW_REACH = 0.85;
const SHADOW_REACH_MIN = 16;
/** Their reach grows in steps of this many cells, so that they don't shimmer all the while the camera zooms. */
const SHADOW_REACH_STEP = 4;
/** They reach further ahead than behind, where the camera sees more land: by this share of its distance. */
const SHADOW_AHEAD = 0.2;
/** Towards the sun, and the two directions across its light that a shadow map runs along. */
const TO_SUN = new Vector3(-26, 21, 14).normalize();
const ACROSS = new Vector3(0, 1, 0).cross(TO_SUN).normalize();
const UPWARDS = TO_SUN.clone().cross(ACROSS);
const SUN_DISTANCE = 120;

/** Shadows are redrawn once in this many frames: a shadow one frame behind its villager can't be seen. */
const SHADOW_EVERY = 2;

/**
 * Warm sun and sky light. Each rendered scene (the main one, an experiment
 * branch) needs its own; `turn` spreads their shadow redraws over different frames.
 */
export function Lights({ shadowMapSize = 2048, turn = 0 }: { shadowMapSize?: number; turn?: number }) {
  const sun = useRef<DirectionalLight>(null);
  const frame = useRef(0);
  useFrame(({ camera, controls }) => {
    if (sun.current && frame.current % SHADOW_EVERY === turn) {
      aim(sun.current, camera.position, (controls as Controls | null)?.target ?? ORIGIN);
      sun.current.shadow.needsUpdate = true;
    }
    frame.current++;
  });
  return (
    <>
      <hemisphereLight args={['#d9e4f2', '#7a6a3c', 1.0]} />
      <directionalLight
        ref={sun}
        intensity={3.0}
        color="#ffcf94"
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-autoUpdate={false}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />
    </>
  );
}

const ORIGIN = new Vector3();
const middle = new Vector3();

/** Points the sun, whose light is the same everywhere, at the land the camera shows, so that its shadows fall there. */
function aim({ position, target, shadow }: DirectionalLight, camera: Vector3, looksAt: Vector3): void {
  const distance = camera.distanceTo(looksAt);
  const steps = Math.ceil((distance * SHADOW_REACH) / SHADOW_REACH_STEP);
  const reach = Math.max(SHADOW_REACH_MIN, steps * SHADOW_REACH_STEP);
  if (shadow.camera.right !== reach) {
    Object.assign(shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
    shadow.camera.updateProjectionMatrix();
  }
  middle.copy(looksAt).sub(camera).setY(0).multiplyScalar(SHADOW_AHEAD).add(looksAt);
  // In whole texels, or every edge would flicker while the camera moves.
  const texel = (2 * reach) / shadow.mapSize.x;
  for (const axis of [ACROSS, UPWARDS]) {
    const along = middle.dot(axis);
    middle.addScaledVector(axis, Math.round(along / texel) * texel - along);
  }
  target.position.copy(middle);
  target.updateMatrixWorld();
  position.copy(middle).addScaledVector(TO_SUN, SUN_DISTANCE);
}

preloadModels();
preloadCharacters();

/**
 * Everything that shows one world. Reads per-frame data from FramesContext.
 * The models load once; until then the world is empty sky. Someone who comes
 * changes neither the land nor the seed, so nothing here has to look again.
 * Where the land has changed, `cells` is new and `terrain` stays: only what is drawn from cells follows.
 * `villages` is new when one is founded or gets another tent or field, and `patches` when a bush is planted or grows, or food is dropped.
 */
export const WorldContent = memo(function WorldContent({
  terrain,
  villages,
  cells,
  patches,
  seed,
}: {
  terrain: Land;
  villages: readonly VillagePlaces[];
  cells: Uint8Array;
  patches: ShownGround['patches'];
  seed: string;
}) {
  return (
    <Suspense fallback={null}>
      <Terrain terrain={terrain} cells={cells} seed={seed} />
      <Water terrain={terrain} seed={seed} />
      <RiverBanks terrain={terrain} cells={cells} seed={seed} />
      <Bridges terrain={terrain} cells={cells} />
      {villages.map((places, village) => {
        const at = { terrain, places, village };
        return (
          <Fragment key={village}>
            <Tents {...at} />
            <Plots {...at} />
            {places.mill && <Mill terrain={terrain} mill={places.mill} />}
            {places.fields.length > 0 && <Fields {...at} seed={seed} />}
            <Dug terrain={terrain} village={village} />
            <BridgeLogs terrain={terrain} village={village} />
            {places.granary && <Granary terrain={terrain} plot={places.granary} village={village} />}
            <Campfire {...at} />
            <Graveyard {...at} seed={seed} />
          </Fragment>
        );
      })}
      <Vegetation terrain={terrain} cells={cells} seed={seed} />
      <Food terrain={terrain} patches={patches} />
      <Fish terrain={terrain} patches={patches} seed={seed} />
      <Villagers />
      <Weather seed={seed} />
    </Suspense>
  );
});

/**
 * Elevated three-quarter view: drag to pan, scroll or pinch to zoom, right-drag
 * to rotate. How far off the camera may go depends on the land and the screen (CameraRig). In the experiment view the main scene shows branch A and a second
 * scene shows branch B, both through the same camera.
 */
export function Scene() {
  const world = useAppStore((s) => s.world);
  const tool = useAppStore((s) => s.tool);
  const experiment = useAppStore((s) => s.view === 'experiment');
  const ground = useAppStore((s) => (s.view === 'experiment' && s.branchGround?.a) || s.ground);

  return (
    <Canvas
      shadows="soft"
      dpr={[1, 1.75]}
      camera={{ position: OPENING_VIEW.camera, fov: FIELD_OF_VIEW, near: 0.5, far: 1000 }}
      aria-label={
        experiment
          ? 'Two copies of the village side by side: normal rainfall on the left, drought on the right'
          : 'The village, a 3D view of villagers going about their day'
      }
      style={{ cursor: tool === 'addFood' ? 'crosshair' : 'auto' }}
    >
      <color attach="background" args={[FOG]} />
      <fog attach="fog" args={[FOG, FOG_FROM, FOG_TO]} />
      <Lights shadowMapSize={experiment ? 1024 : 2048} />
      {world && ground && (
        <FramesContext.Provider value={experiment ? experimentFrames.a : frames}>
          <WorldContent
            terrain={world.terrain}
            villages={ground.villages}
            cells={ground.cells}
            patches={ground.patches}
            seed={world.seed}
          />
          {/* Always mounted: their labels must never unmount mid-render (see ARCHITECTURE.md). */}
          <Selection />
          <VillageNames />
          <VillageLands />
          <GroundInput />
        </FramesContext.Provider>
      )}
      {world && experiment && <ExperimentBranch world={world} />}
      <MapControls
        makeDefault
        enableDamping
        screenSpacePanning={false}
        target={OPENING_VIEW.target}
        maxPolarAngle={1.2}
        minDistance={8}
        maxDistance={NAMES_FROM}
      />
      <CameraRig />
    </Canvas>
  );
}
