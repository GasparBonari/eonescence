/**
 * For tests only: a world with two villages, and people put on open land to
 * found one. In the app nobody is ever put anywhere: after the first day a
 * village comes about where people settle.
 */
import { everyDeath } from './burial';
import { villagerById } from './people';
import { partOf } from './terrain';
import { HOME_KNOWLEDGE_RADIUS, MEMORY_SIZE, SCOUTED_SITES } from './constants';
import { bearerOf, letGo } from './babies';
import { isBush } from './bushes';
import { isChild } from './childhood';
import { foundVillage, openSites } from './founding';
import { cellDistance, cellX, cellZ } from './grid';
import { householdOf } from './homes';
import { deriveRng, nextInt } from './rng';
import type { Villager, World } from './types';
import { villageNumber } from './village';
import { createWorld } from './world';

/** A world that begins with two villages, in the first and the last part of the land. Settlers with an even id come to the first. */
export const twoVillages = (seed: string): World => createWorld(seed, { home: 0, villages: 2 });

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
      // A village may build a bridge anywhere.
      if (at(task.destination) !== own && !('to' in task && task.to === 'bridge'))
        wrong.push(`${tick}: ${v.id} of village ${own} ${task.kind}s elsewhere`);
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
