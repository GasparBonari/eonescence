/**
 * Land that changes while the world runs: grass becomes a house or a field, a
 * tree is cut down. Paths, which cut nothing off, come and go in paths.ts, and people build bridges in bridges.ts. A world's cells are always its land as it is now,
 * so a save keeps it, and the page is sent it whenever it has changed.
 */
import { Cell, cellAt, isTrodden, isWalkableType, isWoodType } from './grid';
import { reachableFrom } from './pathfinding';
import { findSpots } from './terrain';
import type { RegionId, World } from './types';
import { findNewWays } from './villager';

export interface CellChange {
  cell: number;
  /** What it becomes: any kind of `Cell` but water and bridge. */
  type: number;
  /** What the place is called from now on, if that changes too. */
  region?: RegionId;
}

/** Only open land changes. The rivers stay where they are, and what was built stays too. */
const isOpen = (type: number | undefined) =>
  type === Cell.Grass || isTrodden(type) || type === Cell.Rock || isWoodType(type);

/** Which cells can become what, as things stand: not where there is a bush or a food drop, nor what nobody can walk on where somebody is. */
export function whatFits({ terrain, patches, villagers }: World): (cell: number, type: number) => boolean {
  const taken = new Set(patches.filter((p) => p.active).map((p) => p.cell));
  const occupied = new Set(villagers.map((v) => cellAt(terrain, v.x, v.z)));
  return (cell, type) =>
    isOpen(terrain.cells[cell]) &&
    type !== Cell.Water &&
    type !== Cell.Bridge &&
    !taken.has(cell) &&
    (!occupied.has(cell) || isWalkableType(type));
}

/**
 * Makes all of these changes, or none and returns false: where the land isn't
 * open, where there is a bush or a food drop, where somebody stands or lies and
 * couldn't any more, or where they would cut off anything that people go to, or will from now on (`door`). Whoever was
 * walking there finds another way.
 */
export function changeLand(world: World, changes: readonly CellChange[], door: number[] = []): boolean {
  const { terrain, villages } = world;
  const fits = whatFits(world);
  if (!changes.every(({ cell, type }) => fits(cell, type))) return false;
  const bushes = world.patches.filter((p) => p.active).map((p) => p.cell);
  // But not a body that is already in its grave.
  const people = world.villagers
    .map((v) => cellAt(terrain, v.x, v.z))
    .filter((c) => isWalkableType(terrain.cells[c] ?? Cell.Water));

  const before = changes.map(({ cell }) => terrain.cells[cell]!);
  for (const { cell, type } of changes) terrain.cells[cell] = type;
  const reachable = reachableFrom(terrain, villages[0]!.places.plaza);
  if (![...placesToGo(world), ...door, ...bushes, ...people].every((c) => reachable[c])) {
    changes.forEach(({ cell }, k) => (terrain.cells[cell] = before[k]!));
    return false;
  }

  for (const { cell, region } of changes) if (region !== undefined) terrain.regions[cell] = region;
  findSpots(
    terrain,
    villages.map((v) => v.places),
    reachable,
  );
  findNewWays(
    world,
    changes.map((c) => c.cell),
  );
  return true;
}

/** Doors, graves, and the way to the other parts of the land. */
function placesToGo({ terrain, villages }: World): number[] {
  return [
    ...villages.flatMap(({ places }) => [
      ...[places.mill, places.granary].flatMap((b) => (b ? [b.door] : [])),
      ...places.plots.map((p) => p.door),
      ...places.tents.map((t) => t.door),
      ...places.graveyard.graves.map((g) => g.spot),
    ]),
    ...terrain.bridge,
    ...terrain.wilds.flatMap((w) => [w.site, ...w.bridge]),
  ];
}
