import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Color, type Matrix4, type MeshStandardMaterial } from 'three';
import { cellX, cellZ, nextFloat, type Terrain } from '../sim';
import { useFrames } from './frameSource';
import { Instanced } from './Instanced';
import { TIMBER, WHEAT, WHEAT_DRY } from './palette';
import { decorRng, placement } from './util';

/** Fenced wheat fields. Scenery for now: they fade in drought but aren't farmed. */
export function Fields({ terrain, seed }: { terrain: Terrain; seed: string }) {
  const frames = useFrames();
  const wheatMaterial = useRef<MeshStandardMaterial>(null);
  const { tufts, posts, rails } = useMemo(() => {
    const rng = decorRng(seed, 'fields');
    const tufts: Matrix4[] = [];
    const posts: Matrix4[] = [];
    const rails: Matrix4[] = [];
    for (const f of terrain.fields) {
      const x0 = cellX(f.cell) - 0.5;
      const z0 = cellZ(f.cell) - 0.5;
      for (let z = z0 + 0.25; z < z0 + f.depth; z += 0.5) {
        for (let x = x0 + 0.25; x < x0 + f.width; x += 0.5) {
          const s = 0.85 + nextFloat(rng) * 0.3;
          tufts.push(
            placement(
              x + (nextFloat(rng) - 0.5) * 0.2,
              0.28 * s,
              z + (nextFloat(rng) - 0.5) * 0.2,
              nextFloat(rng) * 3,
              s,
            ),
          );
        }
      }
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
    }
    return { tufts, posts, rails };
  }, [terrain, seed]);

  const applied = useRef(-1);
  useFrame(() => {
    const level = frames.droughtLevel;
    if (!wheatMaterial.current || Math.abs(level - applied.current) < 0.01) return;
    applied.current = level;
    wheatMaterial.current.color.set(WHEAT).lerp(new Color(WHEAT_DRY), level);
  });

  return (
    <group>
      <Instanced matrices={tufts}>
        <coneGeometry args={[0.16, 0.56, 4]} />
        <meshStandardMaterial ref={wheatMaterial} color={WHEAT} flatShading roughness={1} />
      </Instanced>
      <Instanced matrices={[...posts, ...rails]}>
        <boxGeometry />
        <meshStandardMaterial color={TIMBER} flatShading />
      </Instanced>
    </group>
  );
}
