/**
 * Crowds for the benchmark (scripts/benchmark.mjs): more people than a village
 * can have today, kept fed so that they stay alive while they are measured.
 */
import { createWorld, deriveRng, step, TICKS_PER_DAY, type World } from '../src/sim';
import { freshName } from '../src/sim/names';
import { addCreatedVillager } from '../src/sim/world';

export { ENGINE_VERSION } from '../src/sim';

const AVERAGE = { curiosity: 1, stamina: 1, sociability: 1, restfulness: 1, strength: 1, intelligence: 1 };

function feed(world: World, portions: number): void {
  for (const p of world.patches) if (p.kind === 'amber' || p.kind === 'violet') p.portions = portions;
}

/** A village of this many people, after three days of settling in. With more than 50, every bush has more berries than they can eat. */
export function crowd(seed: string, people: number): World {
  const world = createWorld(seed);
  const names = world.villagers.map((v) => v.name);
  const rng = deriveRng(seed, 'crowd');
  while (names.length < people) {
    names.push(freshName(names, rng));
    addCreatedVillager(world, names.at(-1)!, AVERAGE);
  }
  if (people > 50) feed(world, 10 * people);
  for (let i = 0; i < 3 * TICKS_PER_DAY; i++) step(world);
  return world;
}

/** Ticks a second of the engine alone, with this many people, over `days` days. */
export function engineSpeed(seed: string, people: number, days: number): number {
  const world = crowd(seed, people);
  const start = performance.now();
  for (let day = 0; day < days; day++) {
    // Up to 50 people live as they do in the game, hunger included.
    if (people > 50) feed(world, 10 * people);
    for (let i = 0; i < TICKS_PER_DAY; i++) step(world);
  }
  return (days * TICKS_PER_DAY * 1000) / (performance.now() - start);
}
