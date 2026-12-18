import { MapControls } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { useAppStore } from '../state/store';
import { Bridge, Cottages, Mill } from './Buildings';
import { CameraRig } from './CameraRig';
import { Fields } from './Fields';
import { Food } from './Food';
import { FOG } from './palette';
import { GroundInput } from './PlacementPreview';
import { Selection } from './Selection';
import { Terrain } from './Terrain';
import { Vegetation } from './Vegetation';
import { Villagers } from './Villagers';
import { Water } from './Water';

const SHADOW_EXTENT = 32;

/** Elevated three-quarter view: drag to pan, scroll or pinch to zoom, right-drag to rotate. */
export function Scene() {
  const world = useAppStore((s) => s.world);
  const tool = useAppStore((s) => s.tool);

  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 1.75]}
      camera={{ position: [0, 34, 34], fov: 34, near: 0.5, far: 400 }}
      aria-label="Riverbend village, a 3D view of villagers going about their day"
      style={{ cursor: tool === 'addFood' ? 'crosshair' : 'auto' }}
    >
      <color attach="background" args={[FOG]} />
      <fog attach="fog" args={[FOG, 60, 130]} />
      <hemisphereLight args={['#fff1d6', '#6b7a3a', 1.1]} />
      <directionalLight
        position={[-22, 30, 16]}
        intensity={2.6}
        color="#ffd9a6"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-SHADOW_EXTENT}
        shadow-camera-right={SHADOW_EXTENT}
        shadow-camera-top={SHADOW_EXTENT}
        shadow-camera-bottom={-SHADOW_EXTENT}
      />
      {world && (
        <>
          <Terrain terrain={world.terrain} seed={world.seed} />
          <Water terrain={world.terrain} seed={world.seed} />
          <Bridge terrain={world.terrain} />
          <Cottages terrain={world.terrain} />
          <Mill terrain={world.terrain} />
          <Fields terrain={world.terrain} seed={world.seed} />
          <Vegetation terrain={world.terrain} seed={world.seed} />
          <Food />
          <Villagers />
          <Selection />
          <GroundInput />
        </>
      )}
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
