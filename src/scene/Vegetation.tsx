import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Color, type Matrix4, type MeshLambertMaterial } from 'three';
import { Cell, MAP_HALF_SIZE, cellX, cellZ, nextFloat, nextInt, type Terrain } from '../sim';
import { useFrames } from './frameSource';
import { Instanced } from './Instanced';
import { useKit, type ModelName } from './kit';
import { fitScale, KitInstances } from './KitInstances';
import { CANOPY, DROUGHT_CANOPY_TINT, GRASS_DARK, PINE, STONE, TRUNK } from './palette';
import { riverOf } from './river';
import { seasonLook, snowy } from './season';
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
  const river = riverOf(terrain, seed);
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
    const spot = { x, z, scale: 1 + nextFloat(rng) * 0.6, pine: nextFloat(rng) < 0.45 };
    if (river.distance(x, z) > 0.9) spots.push(spot);
  }
  return spots;
}

/** Broadleaf tree models, chosen per tree; pines use the pine model. */
const BROADLEAF = ['tree-a', 'tree-b', 'birch'] as const;
const ROCKS = ['rock-a', 'rock-b', 'rock-c'] as const;
/** Tree heights in cells, per unit of a spot's scale. */
const BROADLEAF_HEIGHT = 2.1;
const PINE_HEIGHT = 2.2;
/** Leaf materials, coloured per tree and tinted by the season and in a drought. */
const LEAVES = ['Green', 'DarkGreen'];
const BARK = { Brown: TRUNK, Wood: TRUNK };

interface Copies {
  matrices: Matrix4[];
  leaves: Record<string, string[]>;
}

const darker = (hex: string) => `#${new Color(hex).multiplyScalar(0.78).getHexString()}`;

export function Vegetation({ terrain, seed }: { terrain: Terrain; seed: string }) {
  const frames = useFrames();
  const leafMaterials = useRef(new Map<string, MeshLambertMaterial>());
  const hillMaterial = useRef<MeshLambertMaterial>(null);
  const treeA = useKit('tree-a');
  const treeB = useKit('tree-b');
  const birch = useKit('birch');
  const pine = useKit('pine');
  const rockA = useKit('rock-a');
  const rockB = useKit('rock-b');
  const rockC = useKit('rock-c');

  const parts = useMemo(() => {
    const heights: Record<string, number> = {
      'tree-a': treeA.size.y,
      'tree-b': treeB.size.y,
      birch: birch.size.y,
      pine: pine.size.y,
    };
    const rockSizes = { 'rock-a': rockA.size, 'rock-b': rockB.size, 'rock-c': rockC.size };
    const rng = decorRng(seed, 'tree-colour');
    const trees: Record<string, Copies> = {};
    for (const s of treeSpots(terrain, seed)) {
      const model: ModelName = s.pine ? 'pine' : (BROADLEAF[nextInt(rng, BROADLEAF.length)] ?? 'tree-a');
      const height = (s.pine ? PINE_HEIGHT : BROADLEAF_HEIGHT) * s.scale;
      const k = height / (heights[model] ?? 1);
      const copies = (trees[model] ??= { matrices: [], leaves: { Green: [], DarkGreen: [] } });
      copies.matrices.push(placement(s.x, 0, s.z, nextFloat(rng) * 6.28, k));
      const palette = s.pine ? PINE : CANOPY;
      const leaf = palette[nextInt(rng, palette.length)] ?? '#8db53e';
      copies.leaves.Green?.push(leaf);
      copies.leaves.DarkGreen?.push(darker(leaf));
    }

    const rocks: Record<string, Matrix4[]> = {};
    terrain.cells.forEach((type, c) => {
      if (type !== Cell.Rock) return;
      const model = ROCKS[nextInt(rng, ROCKS.length)] ?? 'rock-a';
      const k = fitScale(rockSizes[model], 0.75 + nextFloat(rng) * 0.35);
      (rocks[model] ??= []).push(placement(cellX(c), 0, cellZ(c), nextFloat(rng) * 6.28, k));
    });

    // Hills stand clear of the river, which runs on between them.
    const river = riverOf(terrain, seed);
    const hills: Matrix4[] = [];
    for (let k = 0; k < 26; k++) {
      const side = k % 4;
      const along = (nextFloat(rng) - 0.5) * 2 * (MAP_HALF_SIZE + 20);
      const out = MAP_HALF_SIZE + 16 + nextFloat(rng) * 12;
      const [x, z] = side === 0 ? [along, -out] : side === 1 ? [out, along] : side === 2 ? [along, out] : [-out, along];
      const s = 7 + nextFloat(rng) * 6;
      const hill = placement(x, -1, z, nextFloat(rng) * 6, s, s * (0.35 + nextFloat(rng) * 0.3), s);
      if (river.distance(x, z) > s) hills.push(hill);
    }
    return { trees, rocks, hills };
  }, [terrain, seed, treeA, treeB, birch, pine, rockA, rockB, rockC]);

  const applied = useRef(-1);
  const appliedSeason = useRef('');
  const leafRef = useMemo(
    () => (key: string) => (material: string, value: MeshLambertMaterial | null) => {
      if (!LEAVES.includes(material)) return;
      if (value) leafMaterials.current.set(`${key}/${material}`, value);
      else leafMaterials.current.delete(`${key}/${material}`);
      applied.current = -1;
    },
    [],
  );

  useFrame(() => {
    const level = frames.droughtLevel;
    const season = seasonLook(frames.works?.yearDay ?? 0, frames.works?.thaw);
    if (Math.abs(level - applied.current) < 0.01 && season.key === appliedSeason.current) return;
    applied.current = level;
    appliedSeason.current = season.key;
    const tint = new Color('#ffffff').lerp(new Color(DROUGHT_CANOPY_TINT), level);
    for (const [key, m] of leafMaterials.current) {
      m.color.copy(tint);
      // Pines keep their green all year.
      if (!key.startsWith('pine/')) m.color.multiply(season.leaf);
    }
    hillMaterial.current?.color.set(GRASS_DARK).lerp(new Color('#b98f5a'), level).multiply(season.grass);
  });

  return (
    <group>
      {(['pine', ...BROADLEAF] as const).map((model) => {
        const copies = parts.trees[model];
        if (!copies) return null;
        return (
          <KitInstances
            key={model}
            model={model}
            matrices={copies.matrices}
            recolour={BARK}
            instanceColours={copies.leaves}
            materialRef={leafRef(model)}
          />
        );
      })}
      {ROCKS.map((model) => (
        <KitInstances
          key={model}
          model={model}
          matrices={parts.rocks[model] ?? []}
          recolour={{ Stone: STONE }}
          receiveShadow
        />
      ))}
      <Instanced matrices={parts.hills} castShadow={false} receiveShadow>
        <icosahedronGeometry args={[1, 1]} />
        <meshLambertMaterial ref={hillMaterial} color={GRASS_DARK} flatShading onBeforeCompile={snowy} />
      </Instanced>
    </group>
  );
}
