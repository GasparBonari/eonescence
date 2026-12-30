import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Color, type Matrix4, type MeshLambertMaterial } from 'three';
import { nextFloat, PART_SIZE, type Terrain } from '../sim';
import { useFrames } from './frameSource';
import { Instanced } from './Instanced';
import { useKit, type ModelName } from './kit';
import { fitScale, KitInstances } from './KitInstances';
import { DROUGHT_CANOPY_TINT, GRASS_DARK, STONE, TRUNK, WOOD } from './palette';
import { riversOf } from './river';
import { seasonLook, snowy } from './season';
import { decorRng, placement } from './util';
import { beltTrees, growth, ROCKS, type RockSpot, type TreeSpot } from './woods';

/** Tree heights in cells, per unit of a spot's scale. */
const BROADLEAF_HEIGHT = 2.1;
const PINE_HEIGHT = 2.2;
/** Leaf materials, coloured per tree and tinted by the season and in a drought. */
const LEAVES = ['Green', 'DarkGreen'];
const BARK = { Brown: TRUNK, Wood: TRUNK };

/** A stump, in cells per unit of a tree's scale: its width at the ground and its height. */
const STUMP = { width: 0.34, height: 0.24 };

/** Hills round the map, for each cell from its middle to where they stand. */
const HILLS = 0.59;

interface Copies {
  matrices: Matrix4[];
  leaves: Record<string, string[]>;
}

const darker = (hex: string) => `#${new Color(hex).multiplyScalar(0.78).getHexString()}`;

/** Copies of the models for everything that grows or lies on the land, and for the woods around it. */
function placeGrowth(
  terrain: Terrain,
  cells: Uint8Array,
  seed: string,
  sizes: Record<(TreeSpot | RockSpot)['model'], { x: number; y: number; z: number }>,
) {
  const half = terrain.size / 2;
  const across = terrain.size / PART_SIZE;
  const grown = growth(terrain, cells, seed);
  /** By model and part of the land: `pine/0,1`. */
  const trees: Record<string, Copies> = {};
  for (const { model, x, z, turn, scale, leaf } of [...beltTrees(terrain, seed), ...grown.trees]) {
    const k = ((model === 'pine' ? PINE_HEIGHT : BROADLEAF_HEIGHT) * scale) / sizes[model].y;
    // By part of the land as well, so that the GPU gets only the woods in view.
    const part = [x, z].map((at) => Math.min(across - 1, Math.max(0, Math.floor((at + half) / PART_SIZE))));
    const copies = (trees[`${model}/${part.join()}`] ??= { matrices: [], leaves: { Green: [], DarkGreen: [] } });
    copies.matrices.push(placement(x, 0, z, turn, k));
    copies.leaves.Green?.push(leaf);
    copies.leaves.DarkGreen?.push(darker(leaf));
  }
  const rocks: Record<string, Matrix4[]> = {};
  for (const { model, x, z, turn, scale } of grown.rocks)
    (rocks[model] ??= []).push(placement(x, 0, z, turn, fitScale(sizes[model], scale)));
  const stumps = grown.stumps.map(({ x, z, turn, scale }) =>
    placement(x, (STUMP.height * scale) / 2, z, turn, STUMP.width * scale, STUMP.height * scale, STUMP.width * scale),
  );
  return { trees, stumps, rocks };
}

function placeHills(terrain: Terrain, seed: string): Matrix4[] {
  const rng = decorRng(seed, 'hills');
  const half = terrain.size / 2;
  // They stand clear of the river, which runs on between them.
  const rivers = riversOf(terrain, seed);
  const hills: Matrix4[] = [];
  for (let k = 0; k < Math.round(HILLS * (half + 20)); k++) {
    const side = k % 4;
    const along = (nextFloat(rng) - 0.5) * 2 * (half + 20);
    const out = half + 16 + nextFloat(rng) * 12;
    const [x, z] = side === 0 ? [along, -out] : side === 1 ? [out, along] : side === 2 ? [along, out] : [-out, along];
    const s = 7 + nextFloat(rng) * 6;
    const hill = placement(x, -1, z, nextFloat(rng) * 6, s, s * (0.35 + nextFloat(rng) * 0.3), s);
    if (rivers.distance(x, z) > s) hills.push(hill);
  }
  return hills;
}

/** The trees, stumps and rocks on `cells`, the land as it is now, and the woods and hills beyond the map that hide its edge. */
export function Vegetation({ terrain, cells, seed }: { terrain: Terrain; cells: Uint8Array; seed: string }) {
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

  const { trees, stumps, rocks } = useMemo(
    () =>
      placeGrowth(terrain, cells, seed, {
        'tree-a': treeA.size,
        'tree-b': treeB.size,
        birch: birch.size,
        pine: pine.size,
        'rock-a': rockA.size,
        'rock-b': rockB.size,
        'rock-c': rockC.size,
      }),
    [terrain, cells, seed, treeA, treeB, birch, pine, rockA, rockB, rockC],
  );
  const hills = useMemo(() => placeHills(terrain, seed), [terrain, seed]);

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
      {Object.entries(trees).map(([key, copies]) => (
        <KitInstances
          key={key}
          model={key.split('/')[0] as ModelName}
          matrices={copies.matrices}
          recolour={BARK}
          instanceColours={copies.leaves}
          materialRef={leafRef(key)}
        />
      ))}
      {ROCKS.map((model) => (
        <KitInstances
          key={model}
          model={model}
          matrices={rocks[model] ?? []}
          recolour={{ Stone: STONE }}
          receiveShadow
        />
      ))}
      <Instanced matrices={stumps} receiveShadow>
        <cylinderGeometry args={[0.4, 0.5, 1, 7]} />
        <meshLambertMaterial attach="material-0" color={TRUNK} flatShading onBeforeCompile={snowy} />
        <meshLambertMaterial attach="material-1" color={WOOD} flatShading onBeforeCompile={snowy} />
        <meshLambertMaterial attach="material-2" color={TRUNK} flatShading />
      </Instanced>
      <Instanced matrices={hills} castShadow={false} receiveShadow>
        <icosahedronGeometry args={[1, 1]} />
        <meshLambertMaterial ref={hillMaterial} color={GRASS_DARK} flatShading onBeforeCompile={snowy} />
      </Instanced>
    </group>
  );
}
