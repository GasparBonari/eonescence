import {
  FIELD_CAPACITY,
  FIELD_GRAIN_PER_DAY,
  GRAIN_HUNGER_RELIEF,
  DROUGHT_REGROWTH_HARDY,
  DROUGHT_REGROWTH_NOURISHING,
  HARDY_HUNGER_RELIEF,
  HARDY_SICKNESS_CHANCE,
  ILLNESS_PER_PORTION,
  NOURISHING_HUNGER_RELIEF,
  PATCH_CAPACITY,
  PATCH_REGROWTH_PER_DAY,
  SEASON_RULES,
  TICKS_PER_DAY,
} from './constants';
import { catchIllness } from './illness';
import { nextFloat } from './rng';
import { seasonRules } from './seasons';
import { partOf } from './terrain';
import type { BerryColour, BerryRole, FoodKind, FoodPatch, Season, Village, Villager, World } from './types';

/** Food drops and grain are always nourishing. */
export function roleOf(world: World, kind: FoodKind): BerryRole {
  return kind === 'drop' || kind === 'grain' ? 'nourishing' : world.roles[kind];
}

/** Grain ripens in normal weather (and during a rain burst), at the season's rate; in a drought fields don't grow. */
export function growFields(world: World): void {
  if (world.weather === 'drought') return;
  const { grain } = seasonRules(world);
  for (const field of world.villages.flatMap((v) => v.fields)) {
    if (field.grain >= FIELD_CAPACITY) {
      field.growth = 0;
      continue;
    }
    field.growth += (FIELD_GRAIN_PER_DAY * grain) / TICKS_PER_DAY;
    if (field.growth >= 1) {
      field.grain += 1;
      field.growth -= 1;
    }
  }
}

/** Current regrowth as a fraction of a normal summer's, for one berry colour: the season's, times the drought's. */
export function regrowthMultiplier(world: World, colour: BerryColour): number {
  const { berries } = seasonRules(world);
  if (world.weather === 'normal') return berries;
  return berries * (world.roles[colour] === 'nourishing' ? DROUGHT_REGROWTH_NOURISHING : DROUGHT_REGROWTH_HARDY);
}

/** Portions of food growing a day on every bush of a village's part of the land and on its fields, with room for it. */
export function foodGrowth(world: World, { places, fields }: Village): number {
  const { terrain } = world;
  const home = partOf(terrain, places.plaza);
  let portions = world.weather === 'drought' ? 0 : fields.length * FIELD_GRAIN_PER_DAY * seasonRules(world).grain;
  for (const patch of world.patches)
    if ((patch.kind === 'amber' || patch.kind === 'violet') && partOf(terrain, patch.cell) === home)
      portions += PATCH_REGROWTH_PER_DAY * bearing(patch) * regrowthMultiplier(world, patch.kind);
  return portions;
}

/** The same in each season of a normal year, for `bushes` bushes and `fields` fields: what elders remember. */
export function yearGrowth(bushes: number, fields: number): Record<Season, number> {
  const of = (s: Season) =>
    bushes * PATCH_REGROWTH_PER_DAY * SEASON_RULES[s].berries + fields * FIELD_GRAIN_PER_DAY * SEASON_RULES[s].grain;
  return { spring: of('spring'), summer: of('summer'), autumn: of('autumn'), winter: of('winter') };
}

/** How much of a grown bush's berries a bush bears. */
const bearing = ({ young, capacity }: FoodPatch) => (young === undefined ? 1 : capacity / PATCH_CAPACITY);

export function regrowPatches(world: World): void {
  for (const patch of world.patches) {
    if (patch.kind === 'drop' || patch.kind === 'granary' || !patch.active) continue;
    if (patch.portions >= patch.capacity) {
      patch.regrowth = 0;
      continue;
    }
    patch.regrowth += (PATCH_REGROWTH_PER_DAY * bearing(patch) * regrowthMultiplier(world, patch.kind)) / TICKS_PER_DAY;
    if (patch.regrowth >= 1) {
      patch.portions += 1;
      patch.regrowth -= 1;
    }
  }
}

/**
 * Applies one portion's effect to a villager. The hardy berry makes it ill on a
 * seeded fraction of portions. Returns what actually changed.
 */
export function eat(world: World, villager: Villager, kind: FoodKind): { hungerRelief: number; illness: number } {
  const role = roleOf(world, kind);
  const full =
    kind === 'grain' ? GRAIN_HUNGER_RELIEF : role === 'nourishing' ? NOURISHING_HUNGER_RELIEF : HARDY_HUNGER_RELIEF;
  const relief = Math.min(villager.hunger, full);
  const sick = role === 'hardy' && nextFloat(villager.rng) < HARDY_SICKNESS_CHANCE;
  villager.hunger -= relief;
  const illness = sick ? catchIllness(world, villager, ILLNESS_PER_PORTION, 'food') : 0;
  return { hungerRelief: relief, illness };
}

/** On the map: bushes and drops. The granary's stock is counted apart (WorldStats.granary). */
export interface FoodCounts {
  amber: number;
  violet: number;
  drop: number;
}

/** What there is to eat out on the land, all of it or one part. */
export function edibleCounts(world: World, part?: number): FoodCounts {
  const counts: FoodCounts = { amber: 0, violet: 0, drop: 0 };
  for (const patch of world.patches)
    if (patch.active && patch.kind !== 'granary' && (part === undefined || partOf(world.terrain, patch.cell) === part))
      counts[patch.kind] += patch.portions;
  return counts;
}
