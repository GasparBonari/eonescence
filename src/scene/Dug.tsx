import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { InstancedMesh } from 'three';
import { cellX, cellZ, type Terrain } from '../sim';
import { useFrames } from './frameSource';
import { SOIL } from './palette';
import { snowy } from './season';
import { placement } from './util';

/** A field's cells, and a bush. */
const MOST = 40;

/** Ground that people of a village have dug: a field row by row, and a hole for a bush that gets wider. Per-frame data, as it changes with every trip. */
export function Dug({ terrain, village }: { terrain: Terrain; village: number }) {
  const frames = useFrames();
  const mesh = useRef<InstancedMesh>(null);
  const shown = useRef<string | null>(null);

  useFrame(() => {
    const digging = frames.works?.villages[village]?.digging;
    if (!digging || !mesh.current) return;
    const now = digging.map((d) => `${d.cell} ${d.work}`).join();
    if (now === shown.current) return;
    shown.current = now;
    const patches = digging.flatMap(({ cell, width, depth, work, trips }) => {
      const cells = width * depth;
      const size = cells > 1 ? 1 : 0.4 + (0.5 * work) / trips;
      const dug = cells > 1 ? Math.ceil((cells * work) / trips) : 1;
      return Array.from({ length: dug }, (_, k) =>
        placement(
          cellX(terrain, cell) + (k % width),
          0.03,
          cellZ(terrain, cell) + Math.floor(k / width),
          0,
          size,
          0.06,
          size,
        ),
      );
    });
    patches.slice(0, MOST).forEach((m, k) => mesh.current!.setMatrixAt(k, m));
    mesh.current.count = Math.min(MOST, patches.length);
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, MOST]} count={0} receiveShadow frustumCulled={false}>
      <boxGeometry />
      <meshLambertMaterial color={SOIL} flatShading onBeforeCompile={snowy} />
    </instancedMesh>
  );
}
