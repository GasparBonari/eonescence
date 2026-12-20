import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, type InstancedMesh, type Matrix4, type MeshStandardMaterial } from 'three';
import { cellX, cellZ, FIELD_CAPACITY, nextFloat, type Terrain } from '../sim';
import { useFrames } from './frameSource';
import { Instanced } from './Instanced';
import { TIMBER, WHEAT, WHEAT_DRY } from './palette';
import { decorRng, placement } from './util';

/**
 * Fenced wheat fields. Ripe wheat stands in proportion to the grain left in
 * each field; harvested ground shows stubble. The wheat fades in a drought.
 */
export function Fields({ terrain, seed }: { terrain: Terrain; seed: string }) {
  const frames = useFrames();
  const wheatMaterial = useRef<MeshStandardMaterial>(null);
  const wheat = useRef<InstancedMesh>(null);
  const shownGrain = useRef('');
  const { tufts, stubble, fieldOf, posts, rails } = useMemo(() => {
    const rng = decorRng(seed, 'fields');
    const tufts: Matrix4[] = [];
    const stubble: Matrix4[] = [];
    const fieldOf: { field: number; index: number; count: number }[] = [];
    const posts: Matrix4[] = [];
    const rails: Matrix4[] = [];
    terrain.fields.forEach((f, field) => {
      const x0 = cellX(f.cell) - 0.5;
      const z0 = cellZ(f.cell) - 0.5;
      const first = tufts.length;
      for (let z = z0 + 0.25; z < z0 + f.depth; z += 0.5) {
        for (let x = x0 + 0.25; x < x0 + f.width; x += 0.5) {
          const s = 0.85 + nextFloat(rng) * 0.3;
          const tx = x + (nextFloat(rng) - 0.5) * 0.2;
          const tz = z + (nextFloat(rng) - 0.5) * 0.2;
          const ry = nextFloat(rng) * 3;
          tufts.push(placement(tx, 0.28 * s, tz, ry, s));
          stubble.push(placement(tx, 0.06, tz, ry, s, 0.22 * s, s));
        }
      }
      for (let k = first; k < tufts.length; k++) fieldOf.push({ field, index: k - first, count: tufts.length - first });
      const x1 = x0 + f.width;
      const z1 = z0 + f.depth;
      for (let x = x0; x <= x1 + 0.01; x += 1)
        for (const z of [z0, z1]) posts.push(placement(x, 0.25, z, 0, 0.08, 0.5, 0.08));
      for (let z = z0 + 1; z < z1; z += 1)
        for (const x of [x0, x1]) posts.push(placement(x, 0.25, z, 0, 0.08, 0.5, 0.08));
      for (const y of [0.22, 0.42]) {
        rails.push(placement((x0 + x1) / 2, y, z0, 0, f.width, 0.05, 0.05));
        rails.push(placement((x0 + x1) / 2, y, z1, 0, f.width, 0.05, 0.05));
        rails.push(placement(x0, y, (z0 + z1) / 2, 0, 0.05, 0.05, f.depth));
        rails.push(placement(x1, y, (z0 + z1) / 2, 0, 0.05, 0.05, f.depth));
      }
    });
    return { tufts, stubble, fieldOf, posts, rails };
  }, [terrain, seed]);

  const applied = useRef(-1);
  // Ripe everywhere until the first frame says otherwise.
  useLayoutEffect(() => {
    const mesh = wheat.current;
    if (!mesh) return;
    tufts.forEach((m, k) => mesh.setMatrixAt(k, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    shownGrain.current = '';
  }, [tufts]);

  useFrame(() => {
    const grain = frames.works?.fields;
    const mesh = wheat.current;
    if (grain && mesh && grain.join() !== shownGrain.current) {
      shownGrain.current = grain.join();
      fieldOf.forEach(({ field, index, count }, k) => {
        const ripe = index < Math.round((count * (grain[field] ?? 0)) / FIELD_CAPACITY);
        mesh.setMatrixAt(k, (ripe ? tufts[k] : stubble[k]) as Matrix4);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    const level = frames.droughtLevel;
    if (!wheatMaterial.current || Math.abs(level - applied.current) < 0.01) return;
    applied.current = level;
    wheatMaterial.current.color.set(WHEAT).lerp(new Color(WHEAT_DRY), level);
  });

  return (
    <group>
      <instancedMesh ref={wheat} args={[undefined, undefined, tufts.length]} castShadow frustumCulled={false}>
        <coneGeometry args={[0.16, 0.56, 4]} />
        <meshStandardMaterial ref={wheatMaterial} color={WHEAT} flatShading roughness={1} />
      </instancedMesh>
      <Instanced matrices={[...posts, ...rails]}>
        <boxGeometry />
        <meshStandardMaterial color={TIMBER} flatShading />
      </Instanced>
    </group>
  );
}
