import {
  DROUGHT_REGROWTH_HARDY,
  DROUGHT_REGROWTH_NOURISHING,
  HARDY_HEALTH_LOSS,
  HARDY_HUNGER_RELIEF,
  HARDY_SICKNESS_CHANCE,
  NOURISHING_HUNGER_RELIEF,
  PATCH_REGROWTH_PER_DAY,
  TICKS_PER_DAY,
} from './constants';
import { noteHealthLost } from './learning';
import { nextFloat } from './rng';
import type { BerryColour, BerryRole, FoodKind, Villager, World } from './types';

/** Food drops are always nourishing. */
export function roleOf(world: World, kind: FoodKind): BerryRole {
  return kind === 'drop' ? 'nourishing' : world.roles[kind];
}

/** Current regrowth as a fraction of normal, for one berry colour. */
export function regrowthMultiplier(world: World, colour: BerryColour): number {
  if (world.weather === 'normal') return 1;
  return world.roles[colour] === 'nourishing' ? DROUGHT_REGROWTH_NOURISHING : DROUGHT_REGROWTH_HARDY;
}

export function regrowPatches(world: World): void {
  for (const patch of world.patches) {
    if (patch.kind === 'drop' || !patch.active) continue;
    if (patch.portions >= patch.capacity) {
      patch.regrowth = 0;
      continue;
    }
    patch.regrowth += (PATCH_REGROWTH_PER_DAY * regrowthMultiplier(world, patch.kind)) / TICKS_PER_DAY;
    if (patch.regrowth >= 1) {
      patch.portions += 1;
      patch.regrowth -= 1;
    }
  }
}

/**
 * Applies one portion's effect to a villager. The hardy berry sickens on a
 * seeded fraction of portions. Returns what actually changed.
 */
export function eat(world: World, villager: Villager, kind: FoodKind): { hungerRelief: number; healthLost: number } {
  const role = roleOf(world, kind);
  const relief = Math.min(villager.hunger, role === 'nourishing' ? NOURISHING_HUNGER_RELIEF : HARDY_HUNGER_RELIEF);
  const sick = role === 'hardy' && nextFloat(villager.rng) < HARDY_SICKNESS_CHANCE;
  const healthLost = sick ? Math.min(villager.health, HARDY_HEALTH_LOSS) : 0;
  villager.hunger -= relief;
  villager.health -= healthLost;
  noteHealthLost(villager, healthLost);
  if (sick) villager.lastHarm = 'sickness';
  return { hungerRelief: relief, healthLost };
}

export interface FoodCounts {
  amber: number;
  violet: number;
  drop: number;
}

export function edibleCounts(world: World): FoodCounts {
  const counts: FoodCounts = { amber: 0, violet: 0, drop: 0 };
  for (const patch of world.patches) if (patch.active) counts[patch.kind] += patch.portions;
  return counts;
}
