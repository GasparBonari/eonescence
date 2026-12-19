import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Color, type Matrix4, type MeshStandardMaterial } from 'three';
import { Cell, MAP_HALF_SIZE, cellX, cellZ, nextFloat, nextInt, type Terrain } from '../sim';
import { useFrames } from './frameSource';
import { Instanced } from './Instanced';
import { CANOPY, DROUGHT_CANOPY_TINT, GRASS_DARK, PINE, STONE, TRUNK } from './palette';
import { decorRng, placement } from './util';

interface TreeSpot {
  x: number;
  z: number;
  scale: number;
  pine: boolean;
}

/** Trees on tree cells, plus a belt of woods and hills beyond the map edge to hide it. */
function treeSpots(terrain: Terrain, seed: string): TreeSpot[] {
  const rng = decorRng(seed, 'trees');
  const spots: TreeSpot[] = [];
  terrain.cells.forEach((type, c) => {
    if (type !== Cell.Tree) return;
    spots.push({
      x: cellX(c) + (nextFloat(rng) - 0.5) * 0.35,
      z: cellZ(c) + (nextFloat(rng) - 0.5) * 0.35,
      scale: 0.8 + nextFloat(rng) * 0.45,
      pine: nextFloat(rng) < 0.35,
    });
  });
  for (let k = 0; k < 260; k++) {
    const x = (nextFloat(rng) - 0.5) * 2 * (MAP_HALF_SIZE + 14);
    const z = (nextFloat(rng) - 0.5) * 2 * (MAP_HALF_SIZE + 14);
    if (Math.abs(x) < MAP_HALF_SIZE + 0.5 && Math.abs(z) < MAP_HALF_SIZE + 0.5) continue;
    spots.push({ x, z, scale: 1 + nextFloat(rng) * 0.6, pine: nextFloat(rng) < 0.45 });
  }
  return spots;
}

export function Vegetation({ terrain, seed }: { terrain: Terrain; seed: string }) {
  const frames = useFrames();
  const canopyMaterial = useRef<MeshStandardMaterial>(null);
  const hillMaterial = useRef<MeshStandardMaterial>(null);

  const parts = useMemo(() => {
    const rng = decorRng(seed, 'tree-colour');
    const spots = treeSpots(terrain, seed);
    const broad = spots.filter((s) => !s.pine);
    const pines = spots.filter((s) => s.pine);
    const trunks = spots.map((s) =>
      placement(s.x, 0.35 * s.scale, s.z, 0, 0.11 * s.scale, 0.7 * s.scale, 0.11 * s.scale),
    );
    const canopies = broad.map((s) =>
      placement(s.x, 1.05 * s.scale, s.z, nextFloat(rng) * 3, 0.62 * s.scale, 0.56 * s.scale, 0.62 * s.scale),
    );
    const canopyColours = broad.map(() => CANOPY[nextInt(rng, CANOPY.length)] ?? '#8db53e');
    const cones = pines.flatMap((s) => [
      placement(s.x, 0.95 * s.scale, s.z, 0, 0.55 * s.scale, 0.9 * s.scale),
      placement(s.x, 1.45 * s.scale, s.z, 0.5, 0.4 * s.scale, 0.75 * s.scale),
    ]);
    const coneColours = pines.flatMap(() => {
      const c = PINE[nextInt(rng, PINE.length)] ?? '#4f7f3a';
      return [c, c];
    });

    const rocks: Matrix4[] = [];
    terrain.cells.forEach((type, c) => {
      if (type !== Cell.Rock) return;
      const s = 0.5 + nextFloat(rng) * 0.35;
      rocks.push(placement(cellX(c), 0.12, cellZ(c), nextFloat(rng) * 6, s, s * 0.7, s));
    });

    const hills: Matrix4[] = [];
    for (let k = 0; k < 26; k++) {
      const side = k % 4;
      const along = (nextFloat(rng) - 0.5) * 2 * (MAP_HALF_SIZE + 20);
      const out = MAP_HALF_SIZE + 16 + nextFloat(rng) * 12;
      const [x, z] = side === 0 ? [along, -out] : side === 1 ? [out, along] : side === 2 ? [along, out] : [-out, along];
      const s = 7 + nextFloat(rng) * 6;
      hills.push(placement(x, -1, z, nextFloat(rng) * 6, s, s * (0.35 + nextFloat(rng) * 0.3), s));
    }
    return { trunks, canopies, canopyColours, cones, coneColours, rocks, hills };
  }, [terrain, seed]);

  const applied = useRef(-1);
  useFrame(() => {
    const level = frames.droughtLevel;
    if (Math.abs(level - applied.current) < 0.01) return;
    applied.current = level;
    canopyMaterial.current?.color.set('#ffffff').lerp(new Color(DROUGHT_CANOPY_TINT), level);
    hillMaterial.current?.color.set(GRASS_DARK).lerp(new Color('#b98f5a'), level);
  });

  return (
    <group>
      <Instanced matrices={parts.trunks}>
        <cylinderGeometry args={[0.7, 1, 1, 5]} />
        <meshStandardMaterial color={TRUNK} flatShading />
      </Instanced>
      <Instanced matrices={parts.canopies} colours={parts.canopyColours}>
        <icosahedronGeometry args={[1, 0]} />
        <meshStandardMaterial ref={canopyMaterial} flatShading roughness={0.9} />
      </Instanced>
      <Instanced matrices={parts.cones} colours={parts.coneColours}>
        <coneGeometry args={[1, 1, 6]} />
        <meshStandardMaterial flatShading roughness={0.9} />
      </Instanced>
      <Instanced matrices={parts.rocks} receiveShadow>
        <dodecahedronGeometry args={[0.6, 0]} />
        <meshStandardMaterial color={STONE} flatShading roughness={0.95} />
      </Instanced>
      <Instanced matrices={parts.hills} castShadow={false} receiveShadow>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial ref={hillMaterial} color={GRASS_DARK} flatShading roughness={1} />
      </Instanced>
    </group>
  );
}
