/**
 * Fish. In the river of every part of the land there is one pool where they gather. Whoever comes by sees how many
 * there are. What a trip there brings, everyone finds out as they do of a bush (bushes.ts). It takes a while, and once
 * the pool is half empty it is for nothing the more often, the fewer are left. Fish come from fish: a pool that is
 * nearly empty fills slowly. No choice reads any of this.
 */
import {
  BUSH_APART,
  BUSH_FROM_PLAZA,
  BUSH_REACH,
  FEW_FISH,
  FISH_CAPACITY,
  FISH_ENOUGH,
  FISH_GROWTH_PER_DAY,
  MANY_FISH,
} from './constants';
import { Cell, cellDistance, cellI, type Land } from './grid';
import { reachableFrom } from './pathfinding';
import { deriveRng, nextFloat, nextInt } from './rng';
import { seasonRules } from './seasons';
import { fieldSites, partOf } from './terrain';
import type { FoodPatch, Terrain, Villager, World } from './types';

/** The water a pool on this bank is in, or undefined if there is none beside it. */
export function waterBeside(map: Land, cell: number): number | undefined {
  const { cells, size } = map;
  const i = cellI(map, cell);
  return [i + 1 < size ? cell + 1 : -1, i > 0 ? cell - 1 : -1, cell + size, cell - size].find(
    (c) => cells[c] === Cell.Water,
  );
}

/** A pool for each part, full of fish: on a bank people can get to, not far from where its village is or would be. */
export function createPools(
  terrain: Terrain,
  plaza: number,
  patches: readonly FoodPatch[],
  seed: string,
  tick = 0,
): FoodPatch[] {
  const rng = deriveRng(seed, 'fish');
  const reachable = reachableFrom(terrain, plaza);
  const banks: number[] = [];
  for (let c = 0; c < terrain.cells.length; c++)
    if (terrain.cells[c] === Cell.Grass && reachable[c] && waterBeside(terrain, c) !== undefined) banks.push(c);
  const pools: FoodPatch[] = [];
  for (const site of [plaza, ...terrain.wilds.map((w) => w.site)]) {
    const fields = new Set(fieldSites(terrain, site).flatMap((s) => s.cells));
    const free = banks.filter(
      (c) =>
        partOf(terrain, c) === partOf(terrain, site) &&
        !fields.has(c) &&
        !patches.some((p) => p.active && p.cell === c),
    );
    const open = free.filter((c) => {
      const far = cellDistance(terrain, c, site);
      return (
        far >= BUSH_FROM_PLAZA &&
        far <= BUSH_REACH &&
        !patches.some((p) => p.active && cellDistance(terrain, p.cell, c) < BUSH_APART)
      );
    });
    // Where people have planted all along the bank there may be room only between the bushes.
    const from = open.length > 0 ? open : free;
    if (from.length === 0) continue;
    pools.push({
      id: patches.length + pools.length,
      kind: 'fish',
      cell: from[nextInt(rng, from.length)]!,
      portions: FISH_CAPACITY,
      capacity: FISH_CAPACITY,
      regrowth: 0,
      active: true,
      caught: { since: tick, portions: 0, few: false },
    });
  }
  return pools;
}

/** Whether someone who has fished for FISH_TICKS catches one. In the cold fish hardly bite. */
export function bites(world: World, v: Villager, { portions, capacity }: FoodPatch): boolean {
  const { seed, tick } = world;
  const chance = Math.min(1, seasonRules(world).berries) * Math.min(1, portions / (capacity * FISH_ENOUGH));
  return nextFloat(deriveRng(seed, `fishing/${v.id}/${tick}`)) < chance;
}

/** Fish that come to a pool in a day, with room for them: more, the more are left to breed. A few always come down the river. */
export function fishGrowth(world: World, { portions, capacity }: FoodPatch): number {
  if (world.weather === 'drought') return 0;
  return FISH_GROWTH_PER_DAY * seasonRules(world).berries * (portions + 1) * (1 - portions / capacity);
}

/** Writes in the chronicle that a pool is nearly fished out, or that it has recovered: what was caught there, and how many people lived there then. */
export function notePool(world: World, { cell, portions, capacity, caught }: FoodPatch): void {
  if (!caught || (caught.few ? portions < capacity * MANY_FISH : portions > capacity * FEW_FISH)) return;
  const { tick, terrain, chronicle, villagers, villages, homes } = world;
  const few = !caught.few;
  const here = villages.findIndex((v) => partOf(terrain, v.places.plaza) === partOf(terrain, cell));
  chronicle.entries.push({
    tick,
    kind: 'pool',
    few,
    cell,
    since: caught.since,
    portions: caught.portions,
    people: villagers.filter((v) => v.alive && homes[v.home]!.village === here).length,
    village: villages[here]?.name ?? null,
  });
  Object.assign(caught, { since: tick, portions: 0, few });
}
