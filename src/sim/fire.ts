/**
 * The campfire (docs/BRIEF.md §3, learning to survive): one fire in the middle
 * of the camp, fed from a pile of firewood that anyone can add to. It is lit in
 * cold spells and storms, and afterwards until everyone near it is warm again,
 * and it burns the pile down. While it burns the whole camp round it stays
 * warm, in the open and in tents: a remedy for those without a cottage.
 */
import { FIRE_NEEDED_WARMTH, FIRE_RADIUS, FIRE_WOOD_PER_DAY, TICKS_PER_DAY } from './constants';
import { cellAt, cellDistance } from './grid';
import type { CampfireState, Villager, World } from './types';

export function createCampfire(): CampfireState {
  return { wood: 0, burning: false, burnt: 0, brought: 0 };
}

function nearTheFire(world: World, v: Villager): boolean {
  return cellDistance(cellAt(v.x, v.z), world.terrain.campfire.cell) <= FIRE_RADIUS;
}

/** Lights it, feeds it and lets it go out. Runs once a tick, after the sky has moved. */
export function advanceCampfire(world: World): void {
  const fire = world.campfire;
  const { kind } = world.sky;
  fire.burning =
    world.fire &&
    fire.wood > 0 &&
    (kind === 'cold' ||
      kind === 'storm' ||
      world.villagers.some((v) => v.alive && v.warmth < FIRE_NEEDED_WARMTH && nearTheFire(world, v)));
  if (!fire.burning) return;
  const burnt = Math.min(fire.wood, FIRE_WOOD_PER_DAY / TICKS_PER_DAY);
  fire.wood -= burnt;
  fire.burnt += burnt;
}

/** Close enough to the burning fire to be kept warm by it. */
export function byTheFire(world: World, v: Villager): boolean {
  return world.campfire.burning && nearTheFire(world, v);
}
