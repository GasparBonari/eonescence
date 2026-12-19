import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Object3D, type InstancedMesh, type Mesh, type MeshStandardMaterial } from 'three';
import { Cell, GRID_SIZE, MAP_HALF_SIZE, cellIndex, nextFloat, type Terrain } from '../sim';
import { useFrames } from './frameSource';
import { useAppStore } from '../state/store';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';
import { WATER } from './palette';
import { decorRng } from './util';

const SURFACE_Y = -0.12;
const FLECKS = 90;
const FLOW_CELLS_PER_SECOND = 1.1;

/** Water surface and flow. In drought the water sinks below the riverbed and fades out. */
export function Water({ terrain, seed }: { terrain: Terrain; seed: string }) {
  const frames = useFrames();
  const surface = useRef<Mesh>(null);
  const material = useRef<MeshStandardMaterial>(null);
  const flecks = useRef<InstancedMesh>(null);
  const reducedMotion = usePrefersReducedMotion();

  const { rowCentres, fleckState } = useMemo(() => {
    const rowCentres: number[] = [];
    for (let j = 0; j < GRID_SIZE; j++) {
      let sum = 0;
      let count = 0;
      for (let i = 0; i < GRID_SIZE; i++) {
        if (terrain.cells[cellIndex(i, j)] !== Cell.Water) continue;
        sum += i;
        count++;
      }
      rowCentres.push(count > 0 ? sum / count - MAP_HALF_SIZE + 0.5 : (rowCentres[j - 1] ?? 0));
    }
    const rng = decorRng(seed, 'water');
    const fleckState = Array.from({ length: FLECKS }, () => ({
      j: nextFloat(rng) * GRID_SIZE,
      offset: (nextFloat(rng) - 0.5) * 2,
      length: 0.25 + nextFloat(rng) * 0.35,
    }));
    return { rowCentres, fleckState };
  }, [terrain, seed]);

  const dummy = useMemo(() => new Object3D(), []);

  useFrame((_, delta) => {
    const level = frames.droughtLevel;
    if (surface.current) {
      surface.current.position.y = SURFACE_Y - level * 0.4;
      surface.current.visible = level < 0.98;
    }
    if (material.current) material.current.opacity = 0.9 * (1 - level * 0.6);

    const mesh = flecks.current;
    if (!mesh) return;
    const flowing = !reducedMotion && !useAppStore.getState().paused;
    const advance = flowing ? Math.min(delta, 0.1) * FLOW_CELLS_PER_SECOND : 0;
    fleckState.forEach((f, k) => {
      f.j = (f.j + advance * (0.8 + (k % 5) * 0.1)) % GRID_SIZE;
      const row = Math.floor(f.j);
      const next = Math.min(row + 1, GRID_SIZE - 1);
      const t = f.j - row;
      const x = (rowCentres[row] ?? 0) * (1 - t) + (rowCentres[next] ?? 0) * t + f.offset;
      const heading = Math.atan2((rowCentres[next] ?? 0) - (rowCentres[row] ?? 0), 1);
      dummy.position.set(x, SURFACE_Y + 0.02 - level * 0.4, f.j - MAP_HALF_SIZE);
      dummy.rotation.set(-Math.PI / 2, 0, heading);
      dummy.scale.set(0.06, f.length, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(k, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.visible = level < 0.5;
  });

  return (
    <group>
      {/* One plane at water level: the terrain's sloped banks cut the shoreline. */}
      <mesh ref={surface} rotation-x={-Math.PI / 2} position-y={SURFACE_Y} receiveShadow>
        <planeGeometry args={[GRID_SIZE, GRID_SIZE]} />
        <meshStandardMaterial ref={material} color={WATER} transparent opacity={0.9} roughness={0.3} />
      </mesh>
      <instancedMesh ref={flecks} args={[undefined, undefined, FLECKS]} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial color="#e6f6fa" transparent opacity={0.55} />
      </instancedMesh>
    </group>
  );
}
