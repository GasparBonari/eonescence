import { Cell, cellX, cellZ, nextFloat, nextInt, type RngState, type Terrain } from '../sim';
import { CANOPY, PINE } from './palette';
import { riversOf } from './river';
import { BELT, decorRng } from './util';

/** Broadleaf tree models, chosen per tree; pines use the pine model. */
const BROADLEAF = ['tree-a', 'tree-b', 'birch'] as const;
export const ROCKS = ['rock-a', 'rock-b', 'rock-c'] as const;

interface Spot<Model> {
  model: Model;
  x: number;
  z: number;
  turn: number;
  scale: number;
}
export type TreeSpot = Spot<(typeof BROADLEAF)[number] | 'pine'> & { leaf: string };
export type RockSpot = Spot<(typeof ROCKS)[number]>;

/** Trees in the belt beyond the map, for each cell of it. */
const BELT_TREES = 0.045;

const oneOf = <T>(rng: RngState, list: readonly [T, ...T[]]): T => list[nextInt(rng, list.length)] ?? list[0];

function tree(rng: RngState, x: number, z: number, scale: number, pines: number): TreeSpot {
  const pine = nextFloat(rng) < pines;
  return {
    model: pine ? 'pine' : oneOf(rng, BROADLEAF),
    x,
    z,
    turn: nextFloat(rng) * 6.28,
    scale,
    leaf: oneOf(rng, pine ? PINE : CANOPY),
  };
}

/** The trees and rocks on the land's cells. What stands on a cell depends on that cell alone, so nothing else moves when one changes. */
export function growth(terrain: Terrain, cells: Uint8Array, seed: string): { trees: TreeSpot[]; rocks: RockSpot[] } {
  const trees: TreeSpot[] = [];
  const rocks: RockSpot[] = [];
  cells.forEach((type, c) => {
    if (type !== Cell.Tree && type !== Cell.Rock) return;
    const rng = decorRng(seed, `growth/${c}`);
    const [x, z] = [cellX(terrain, c), cellZ(terrain, c)];
    const aside = () => (nextFloat(rng) - 0.5) * 0.35;
    if (type === Cell.Tree) trees.push(tree(rng, x + aside(), z + aside(), 0.8 + nextFloat(rng) * 0.45, 0.35));
    else
      rocks.push({ model: oneOf(rng, ROCKS), x, z, turn: nextFloat(rng) * 6.28, scale: 0.75 + nextFloat(rng) * 0.35 });
  });
  return { trees, rocks };
}

/** A belt of woods beyond the map, to hide its edge. */
export function beltTrees(terrain: Terrain, seed: string): TreeSpot[] {
  const rng = decorRng(seed, 'trees');
  const rivers = riversOf(terrain, seed);
  const spots: TreeSpot[] = [];
  const half = terrain.size / 2;
  const width = 2 * (half + BELT);
  for (let k = 0; k < Math.round(BELT_TREES * width * width); k++) {
    const x = (nextFloat(rng) - 0.5) * width;
    const z = (nextFloat(rng) - 0.5) * width;
    if (Math.abs(x) < half + 0.5 && Math.abs(z) < half + 0.5) continue;
    const spot = tree(rng, x, z, 1 + nextFloat(rng) * 0.6, 0.45);
    if (rivers.distance(x, z) > 0.9) spots.push(spot);
  }
  return spots;
}
