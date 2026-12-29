/**
 * The campfire (docs/BRIEF.md §3, learning to survive): one fire in the middle
 * of the camp, fed from a pile of firewood that anyone can add to. It never
 * lights itself: a villager who thinks it worth it goes and lights it
 * (`lightFire` in activity.ts), and then it burns the pile down for a day. While
 * it burns the whole camp round it stays warm, in the open and in tents: a
 * remedy for those without a cottage.
 */
import { FIRE_LASTS_TICKS, FIRE_LOW_TICKS, FIRE_RADIUS, FIRE_WOOD_PER_DAY, TICKS_PER_DAY } from './constants';
import { cellAt, cellDistance } from './grid';
import type { CampfireState, Villager, World } from './types';

export function createCampfire(): CampfireState {
  return { wood: 0, burning: false, burnsUntil: 0, burnt: 0, brought: 0 };
}

const toFire = (world: World, v: Villager) =>
  cellDistance(world.terrain, cellAt(world.terrain, v.x, v.z), world.terrain.campfire.cell);

/** Burns the pile down, and goes out in time or without wood. Runs once a tick, after the sky has moved. */
export function advanceCampfire(world: World): void {
  const fire = world.campfire;
  fire.burning = world.fire && fire.wood > 0 && world.tick < fire.burnsUntil;
  if (!fire.burning) return;
  const burnt = Math.min(fire.wood, FIRE_WOOD_PER_DAY / TICKS_PER_DAY);
  fire.wood -= burnt;
  fire.burnt += burnt;
}

/** Lights it, or puts more wood on. */
export function lightCampfire(world: World): void {
  world.campfire.burnsUntil = world.tick + FIRE_LASTS_TICKS;
}

/** Out, or about to go out, with wood on the pile to burn. */
export function fireNeedsLighting(world: World): boolean {
  return world.fire && world.campfire.wood >= 1 && world.campfire.burnsUntil - world.tick < FIRE_LOW_TICKS;
}

/** It may light the fire: close enough to see that it needs it, and nobody nearer is already on the way. */
export function canLightFire(world: World, v: Villager): boolean {
  if (!fireNeedsLighting(world)) return false;
  const distance = toFire(world, v);
  // On its way already, it only leaves it to someone closer; otherwise also to someone as close.
  const going = v.mind.current === 'lightFire';
  return (
    distance <= FIRE_RADIUS &&
    !world.villagers.some(
      (o) =>
        o.alive &&
        o.id !== v.id &&
        o.mind.current === 'lightFire' &&
        (going ? toFire(world, o) < distance : toFire(world, o) <= distance + 1),
    )
  );
}

/** Close enough to the burning fire to be kept warm by it. */
export function byTheFire(world: World, v: Villager): boolean {
  return world.campfire.burning && toFire(world, v) <= FIRE_RADIUS;
}
