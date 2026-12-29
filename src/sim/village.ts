/**
 * Villages: who belongs to which, and what a new one starts with. Everyone
 * belongs to the village their home is in, so nobody has to keep it; the buried
 * belong to the one whose graveyard they lie in. A village's number is its
 * place in World.villages.
 *
 * Work and word of it are the village's own. Whatever depends on where someone
 * stands (a fire's warmth, what they see and hear) is for everyone alike.
 */
import { FIELD_CAPACITY } from './constants';
import type { Village, VillagePlaces, Villager, World } from './types';

/** Nothing is built, the fields are ripe and the fire is out. `granaryPatch` is its granary's food site. */
export function createVillage(name: string, places: VillagePlaces, granaryPatch: number): Village {
  return {
    name,
    places,
    granary: { patchId: granaryPatch, wood: 0, built: false, builtTick: null, stored: 0, eaten: 0 },
    fields: places.fields.map(() => ({ grain: FIELD_CAPACITY, growth: 0 })),
    plots: places.plots.map(() => ({ wood: 0, built: false, builtTick: null, builders: [] })),
    campfire: { wood: 0, burning: false, burnsUntil: 0, burnt: 0, brought: 0 },
  };
}

export const villageNumber = (world: World, v: Villager): number => world.homes[v.home]!.village;

export const villageOf = (world: World, v: Villager): Village => world.villages[villageNumber(world, v)]!;

/** Of one village: word of either gets round to the other. */
export const sameVillage = (world: World, a: Villager, b: Villager): boolean =>
  villageNumber(world, a) === villageNumber(world, b);
