import { MapControls } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Ground } from './Ground';
import { SKY } from './palette';
import { Villagers } from './Villagers';

const SHADOW_EXTENT = 30;

/** Elevated three-quarter view: drag to pan, scroll or pinch to zoom, right-drag to rotate. */
export function Scene() {
  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 1.75]}
      camera={{ position: [24, 26, 24], fov: 38, near: 0.5, far: 300 }}
      aria-label="Riverbend village, a 3D view of villagers walking"
    >
      <color attach="background" args={[SKY]} />
      <fog attach="fog" args={[SKY, 70, 150]} />
      <hemisphereLight args={['#fff4e0', '#5b6b3a', 0.9]} />
      <directionalLight
        position={[18, 30, 8]}
        intensity={2.2}
        color="#ffe2b8"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-SHADOW_EXTENT}
        shadow-camera-right={SHADOW_EXTENT}
        shadow-camera-top={SHADOW_EXTENT}
        shadow-camera-bottom={-SHADOW_EXTENT}
      />
      <Ground />
      <Villagers />
      <MapControls
        makeDefault
        enableDamping
        screenSpacePanning={false}
        maxPolarAngle={1.15}
        minDistance={10}
        maxDistance={70}
      />
    </Canvas>
  );
}
