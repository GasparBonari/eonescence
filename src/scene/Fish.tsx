import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { ConeGeometry, OctahedronGeometry, type InstancedMesh } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cellX, cellZ, FISH_CAPACITY, type Terrain } from '../sim';
import { useAppStore } from '../state/store';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';
import type { PatchInfo } from '../worker/protocol';
import { useFrames } from './frameSource';
import { FISH, WATER } from './palette';
import { BED_DEPTH, riversOf, SURFACE_Y } from './river';
import { placement } from './util';

/** One fish is drawn for this many in the pool. */
const PER_FISH = 4;
const SHOWN = Math.ceil(FISH_CAPACITY / PER_FISH);
/** The pool is a deeper place: some water still stands in it, this high, when a drought has emptied the river. */
const LOWEST_Y = SURFACE_Y - BED_DEPTH + 0.06;
const TURN = Math.PI * 2;

/** A fish 1 unit long, swimming towards +x. */
function fishGeometry() {
  return mergeGeometries([
    new OctahedronGeometry(0.5).scale(0.76, 0.24, 0.34).translate(0.12, 0, 0),
    new ConeGeometry(0.2, 0.32, 4)
      .toNonIndexed()
      .rotateZ(-Math.PI / 2)
      .scale(1, 0.5, 1)
      .translate(-0.36, 0, 0),
  ]);
}

/** The pools: as many fish swim round at the surface as there are in it, one drawn for every few, and now and then one leaps. */
export function Fish({ terrain, patches, seed }: { terrain: Terrain; patches: PatchInfo[]; seed: string }) {
  const frames = useFrames();
  const mesh = useRef<InstancedMesh>(null);
  const time = useRef(0);
  const reducedMotion = usePrefersReducedMotion();
  const geometry = useMemo(() => fishGeometry(), []);
  const pools = useMemo(() => {
    const { courses } = riversOf(terrain, seed);
    return patches
      .filter((p) => p.kind === 'fish')
      .map(({ id, cell }) => {
        const [x, z] = [cellX(terrain, cell), cellZ(terrain, cell)];
        const middles = courses.map((r) => r.centre(z)).sort((a, b) => Math.abs(a - x) - Math.abs(b - x));
        return { id, x: middles[0]!, z };
      });
  }, [terrain, patches, seed]);

  useFrame((_, delta) => {
    const { portions } = frames;
    if (!mesh.current || !portions) return;
    if (!reducedMotion && !useAppStore.getState().paused) time.current += Math.min(delta, 0.1);
    const surface = Math.max(SURFACE_Y - frames.droughtLevel * (BED_DEPTH + 0.02), LOWEST_Y);
    let n = 0;
    pools.forEach(({ id, x, z }, p) => {
      const swimming = Math.ceil((portions[id] ?? 0) / PER_FISH);
      for (let k = 0; k < swimming; k++) {
        // Each on its own round, some one way and some the other.
        const way = k % 3 === 0 ? -1 : 1;
        const angle = k * 2.4 + way * time.current * (0.25 + 0.05 * (k % 4));
        const wide = 0.3 + 0.55 * ((k * 0.618) % 1);
        // A leap takes a tenth of the time of one round of leaps, which every fish starts at another moment.
        const leap = ((time.current * 0.12 + k * 0.37 + p * 0.21) % 1) * 10;
        const up = leap < 1 ? Math.sin(leap * Math.PI) * 0.4 : 0;
        mesh.current!.setMatrixAt(
          n++,
          placement(
            x + Math.cos(angle) * wide,
            surface + 0.03 + up,
            z + Math.sin(angle) * wide * 1.7,
            -angle - (way * TURN) / 4,
            0.34,
          ),
        );
      }
    });
    mesh.current.count = n;
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      {pools.map(({ id, x, z }) => (
        <mesh key={id} position={[x, LOWEST_Y, z]} rotation-x={-Math.PI / 2} scale={[1.05, 1.8, 1]}>
          <circleGeometry args={[1, 14]} />
          <meshLambertMaterial color={WATER} />
        </mesh>
      ))}
      <instancedMesh ref={mesh} args={[geometry, undefined, SHOWN * Math.max(1, pools.length)]} frustumCulled={false}>
        <meshLambertMaterial color={FISH} flatShading />
      </instancedMesh>
    </group>
  );
}
