/**
 * The campfire (docs/BRIEF.md §3, learning to survive): one fire in the middle
 * of each village's camp, fed from a pile of firewood that anyone can add to. It never
 * lights itself: a villager who thinks it worth it goes and lights it
 * (`lightFire` in activity.ts), and then it burns the pile down for a day. While
 * it burns the whole camp round it stays warm, in the open and in tents: a
 * remedy for those without a cottage.
 */
import { FIRE_LASTS_TICKS, FIRE_LOW_TICKS, FIRE_RADIUS, FIRE_WOOD_PER_DAY, TICKS_PER_DAY } from './constants';
import { cellAt, cellDistance } from './grid';
import type { Village, Villager, World } from './types';
import { sameVillage, villageOf } from './village';

const toFire = (world: World, v: Villager, { places }: Village) =>
  cellDistance(world.terrain, cellAt(world.terrain, v.x, v.z), places.campfire.cell);

/** Each burns its pile down, and goes out in time or without wood. Runs once a tick, after the sky has moved. */
export function advanceCampfires(world: World): void {
  for (const { campfire: fire } of world.villages) {
    fire.burning = world.fire && fire.wood > 0 && world.tick < fire.burnsUntil;
    if (!fire.burning) continue;
    const burnt = Math.min(fire.wood, FIRE_WOOD_PER_DAY / TICKS_PER_DAY);
    fire.wood -= burnt;
    fire.burnt += burnt;
  }
}

/** Lights it, or puts more wood on. */
export function lightCampfire(world: World, { campfire }: Village): void {
  campfire.burnsUntil = world.tick + FIRE_LASTS_TICKS;
}

/** Out, or about to go out, with wood on the pile to burn. */
export function fireNeedsLighting(world: World, { campfire }: Village): boolean {
  return world.fire && campfire.wood >= 1 && campfire.burnsUntil - world.tick < FIRE_LOW_TICKS;
}

/** It may light its village's fire: close enough to see that it needs it, and nobody nearer is already on the way. */
export function canLightFire(world: World, v: Villager): boolean {
  const village = villageOf(world, v);
  if (!fireNeedsLighting(world, village)) return false;
  const distance = toFire(world, v, village);
  // On its way already, it only leaves it to someone closer; otherwise also to someone as close.
  const going = v.mind.current === 'lightFire';
  return (
    distance <= FIRE_RADIUS &&
    !world.villagers.some(
      (o) =>
        o.alive &&
        o.id !== v.id &&
        o.mind.current === 'lightFire' &&
        sameVillage(world, o, v) &&
        (going ? toFire(world, o, village) < distance : toFire(world, o, village) <= distance + 1),
    )
  );
}

/** Close enough to a burning fire to be kept warm by it, whosever it is. */
export function byTheFire(world: World, v: Villager): boolean {
  return world.villages.some((village) => village.campfire.burning && toFire(world, v, village) <= FIRE_RADIUS);
}
