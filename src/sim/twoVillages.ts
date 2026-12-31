/**
 * For tests only: a world with two villages, the second placed by hand, and
 * people put on open land to found one. In the app nobody is ever put anywhere:
 * a village comes about where people settle.
 */
import { reachableFrom } from './pathfinding';
import { everyDeath } from './burial';
import { villagerById } from './people';
import { findSpots, partOf } from './terrain';
import { HOME_KNOWLEDGE_RADIUS, MEMORY_SIZE, SCOUTED_SITES } from './constants';
import { bearerOf, letGo } from './babies';
import { isBush } from './bushes';
import { isChild } from './childhood';
import { foundVillage, openSites } from './founding';
import { cellDistance, cellX, cellZ } from './grid';
import { householdOf, pitchedTents } from './homes';
import { deriveRng, nextInt } from './rng';
import type { Villager, World } from './types';
import { createVillage, villageNumber } from './village';
import { createWorld, type WorldOptions } from './world';

/** The part of the land each village stands in: the first and the last. */
const PARTS = [0, 3] as const;

/** Of a seed's settlers, those with an even id live in the first village and the others in the second. */
export function twoVillages(seed: string, options: Omit<WorldOptions, 'home' | 'land' | 'challenge'> = {}): World {
  // Which part has the village changes neither rivers, bridges nor people, so the second is taken from the same world with it there.
  const world = createWorld(seed, { ...options, home: PARTS[0] });
  const other = createWorld(seed, { ...options, home: PARTS[1] });
  const { terrain, patches, villages, homes } = world;
  const { places } = other.villages[0]!;
  const there = (cell: number) => partOf(terrain, cell) === PARTS[1];
  for (let c = 0; c < terrain.cells.length; c++) {
    if (!there(c)) continue;
    terrain.cells[c] = other.terrain.cells[c]!;
    terrain.regions[c] = other.terrain.regions[c]!;
  }
  // The bushes there move to where they leave room for the village.
  const bushes = other.patches.filter((p) => isBush(p) && there(p.cell));
  for (const p of patches.filter((p) => isBush(p) && there(p.cell))) {
    const { cell, kind } = bushes.pop() ?? p;
    Object.assign(p, { cell, kind, active: terrain.cells[cell] === 0 });
  }
  const pool = (w: World) => w.patches.find((p) => p.kind === 'fish' && there(p.cell))!;
  Object.assign(pool(world), { cell: pool(other).cell });
  const store = patches.find((p) => p.kind === 'granary')!;
  patches.push({ ...store, id: patches.length, cell: places.granary!.door });
  villages.push(createVillage('Otherham', places, patches.length - 1));
  const firstTent = homes.length;
  homes.push(...pitchedTents(1, places));
  const near = villages.map((v) => v.places);
  findSpots(terrain, near, reachableFrom(terrain, near[0]!.plaza));
  for (const v of world.villagers.filter((v) => v.id % 2 === 1)) {
    const { home, x, z, memory } = other.villagers[v.id]!;
    const known = memory.flatMap((m) => {
      const site = patches.find((p) => p.active && p.cell === other.patches[m.patchId]!.cell);
      return site ? [{ ...m, patchId: site.id }] : [];
    });
    Object.assign(v, { home: firstTent + home, x, z, memory: known });
  }
  return world;
}

/**
 * About `size` people of the first village, whole households picked by the seed, are put at an open site and found a village. They know the
 * bushes there as the first settlers knew theirs. Returns the village's number.
 */
export function foundByHand(world: World, size: number, site = openSites(world)[0]!): number {
  const { terrain, patches, seed, tick } = world;
  const rng = deriveRng(seed, 'test/founders');
  const adults = world.villagers.filter((v) => v.alive && !isChild(world, v) && villageNumber(world, v) === 0);
  const households: Villager[][] = [];
  const count = () => households.flat().length;
  while (count() < size && adults.length > 0) {
    const [v] = adults.splice(nextInt(rng, adults.length), 1);
    if (!households.flat().includes(v!)) households.push(householdOf(world, v!));
  }
  const bushes = patches.filter((p) => isBush(p) && partOf(terrain, p.cell) === partOf(terrain, site));
  const near = bushes.filter((p) => cellDistance(terrain, p.cell, site) <= HOME_KNOWLEDGE_RADIUS);
  const further = bushes.filter((p) => !near.includes(p));
  for (const v of households.flat()) {
    const scouted = Array.from({ length: SCOUTED_SITES }, () => further[nextInt(rng, further.length)]!);
    const seen = [...new Set([...near, ...scouted])].map((p) => ({
      patchId: p.id,
      portionsSeen: p.portions,
      tickSeen: tick,
    }));
    if (bearerOf(world, v) && !households.flat().includes(bearerOf(world, v)!)) letGo(world, v);
    Object.assign(v, {
      x: cellX(terrain, site),
      z: cellZ(terrain, site),
      path: [],
      pathIndex: 0,
      memory: [...seen, ...v.memory].slice(0, MEMORY_SIZE),
    });
  }
  return foundVillage(world, households, site)!;
}

/** Whatever is being done or has been done for a village by someone who never lived in it, and whoever moved without choosing to. `lived`: the villages everyone has lived in, by id. */
export function strays(world: World, lived: Map<number, number[]>): string[] {
  const { terrain, villages, tick } = world;
  const wrong: string[] = [];
  const part = (cell: number) => partOf(terrain, cell);
  const at = (cell: number) => villages.findIndex((v) => part(v.places.plaza) === part(cell));
  for (const v of world.villagers) {
    const own = villageNumber(world, v);
    const before = lived.get(v.id) ?? [own];
    if (before.at(-1) !== own && v.mind.settled !== tick - 1) wrong.push(`${tick}: ${v.id} moved to village ${own}`);
    lived.set(v.id, before.at(-1) === own ? before : [...before, own]);
    if (!v.alive) continue;
    const { task } = v;
    if (task.kind === 'deliver' || task.kind === 'harvest' || task.kind === 'bury' || task.kind === 'lightFire')
      if (at(task.destination) !== own) wrong.push(`${tick}: ${v.id} of village ${own} ${task.kind}s elsewhere`);
    const seenTo = task.kind === 'fetchBody' ? task.bodyId : task.kind === 'treat' ? task.patientId : null;
    if (seenTo !== null && villageNumber(world, villagerById(world, seenTo)!) !== own)
      wrong.push(`${tick}: ${v.id} of village ${own} sees to ${seenTo}`);
  }
  const wasOf = (id: number, n: number) => lived.get(id)!.includes(n);
  villages.forEach((village, n) => {
    for (const plot of village.plots)
      for (const b of plot.builders) if (!wasOf(b.id, n)) wrong.push(`${tick}: ${b.id} built in village ${n}`);
  });
  for (const { id, grave } of everyDeath(world))
    if (grave && !wasOf(id, grave.village)) wrong.push(`${tick}: ${id} buried in village ${grave.village}`);
  return wrong;
}

/** Everyone of either village standing where this one's people are: they mix as much as they can. */
export function gather(world: World, village: number): void {
  const hosts = world.villagers.filter((v) => villageNumber(world, v) === village);
  const guests = world.villagers.filter((v) => villageNumber(world, v) !== village);
  guests.forEach((v: Villager, k) => Object.assign(v, { x: hosts[k]!.x, z: hosts[k]!.z }));
}
