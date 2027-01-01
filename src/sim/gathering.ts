/**
 * The land a village lives from: where its people gather what they don't get from the granary. It is only measured,
 * for the map and the card. No villager knows of it and no rule reads it.
 */
import { GATHERED_DAYS, GATHERED_REACH, TICKS_PER_DAY } from './constants';
import { cellAt, cellDistance, cellI, cellIndex, cellJ, inBounds } from './grid';
import type { Terrain, Village, Villager, World } from './types';
import { villageOf } from './village';

/** It has just taken something from the land where it stands. */
export function noteGathered(world: World, v: Villager): void {
  villageOf(world, v)
    .gathered.at(-1)!
    .push(cellAt(world.terrain, v.x, v.z));
}

/** Every morning another day begins, and the oldest is forgotten. */
export function forgetGathered({ tick, villages }: World): void {
  if (tick % TICKS_PER_DAY !== 0 || tick === 0) return;
  for (const { gathered } of villages) {
    gathered.push([]);
    if (gathered.length > GATHERED_DAYS + 1) gathered.shift();
  }
}

/** The places where a village's people gathered something in the last GATHERED_DAYS full days and at least twice within GATHERED_REACH, and how many cells of land lie that near to them. */
export function landOf(terrain: Terrain, { gathered }: Village): { places: number[]; cells: number } {
  const trips = new Map<number, number>();
  for (const c of gathered.slice(0, -1).flat()) trips.set(c, (trips.get(c) ?? 0) + 1);
  const near = (a: number, b: number) => cellDistance(terrain, a, b) <= GATHERED_REACH;
  const around = (c: number) => [...trips].reduce((n, [t, times]) => (near(c, t) ? n + times : n), 0);
  const places = [...trips.keys()].filter((c) => around(c) > 1).sort((a, b) => a - b);
  const land = new Set<number>();
  for (const c of places)
    for (let dj = -GATHERED_REACH; dj <= GATHERED_REACH; dj++)
      for (let di = -GATHERED_REACH; di <= GATHERED_REACH; di++) {
        const [i, j] = [cellI(terrain, c) + di, cellJ(terrain, c) + dj];
        if (inBounds(terrain, i, j) && near(c, cellIndex(terrain, i, j))) land.add(cellIndex(terrain, i, j));
      }
  return { places, cells: land.size };
}
