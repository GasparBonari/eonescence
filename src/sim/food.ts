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
  SOIL_ENOUGH,
  SOIL_PORTIONS,
  SOIL_REST_YEARS,
  TICKS_PER_DAY,
  WORN_FIELD,
  YEAR_DAYS,
} from './constants';
import { catchIllness } from './illness';
import { fishGrowth, notePool } from './fish';
import { nextFloat } from './rng';
import { seasonRules } from './seasons';
import { partOf } from './terrain';
import type {
  BerryColour,
  BerryRole,
  FieldState,
  FoodKind,
  FoodPatch,
  Season,
  Village,
  Villager,
  World,
} from './types';

/** Food drops, grain and fish are always nourishing. */
export function roleOf(world: World, kind: FoodKind): BerryRole {
  return kind === 'amber' || kind === 'violet' ? world.roles[kind] : 'nourishing';
}

/** How much grows on a field of what grows on fresh ground, 0–1. */
export const bears = ({ soil }: FieldState) => Math.min(1, soil / SOIL_ENOUGH);

/** Takes grain from a field, and that much out of its soil. Nobody is told that it tires. */
export function reap(world: World, village: Village, index: number, portions: number): void {
  const field = village.fields[index]!;
  field.grain -= portions;
  field.reaped.portions += portions;
  if (field.planted) field.planted.brought += portions;
  field.soil = Math.max(0, field.soil - portions / SOIL_PORTIONS);
  if (!field.worn && bears(field) < WORN_FIELD) noteSoil(world, village, index, true);
}

/** The soil of every field comes back a little, in any weather and season, whether it is reaped or not. */
export function restSoil(world: World): void {
  for (const village of world.villages)
    village.fields.forEach((field, index) => {
      field.soil = Math.min(1, field.soil + 1 / (SOIL_REST_YEARS * YEAR_DAYS * TICKS_PER_DAY));
      if (field.worn && bears(field) === 1) noteSoil(world, village, index, false);
      if (field.soil === 1) Object.assign(field.reaped, { since: world.tick, portions: 0 });
    });
}

/** A field is worn out, or bears as much as ever again: the chronicle has what was reaped there, and how the village lived then. */
function noteSoil(world: World, village: Village, index: number, worn: boolean): void {
  const { tick, terrain, chronicle, villagers, homes, patches } = world;
  const { name, places, fields } = village;
  const field = fields[index]!;
  const n = world.villages.indexOf(village);
  const home = partOf(terrain, places.plaza);
  chronicle.entries.push({
    tick,
    kind: 'soil',
    worn,
    cell: places.fields[index]!.cell,
    ...field.reaped,
    people: villagers.filter((v) => v.alive && homes[v.home]!.village === n).length,
    fields: fields.length,
    bushes: patches.filter((p) => p.planted && partOf(terrain, p.cell) === home).length,
    village: name,
  });
  field.worn = worn;
  field.reaped = { since: tick, portions: 0 };
}

/** Grain ripens in normal weather (and during a rain burst), at the season's rate and as its soil allows; in a drought fields don't grow. */
export function growFields(world: World): void {
  if (world.weather === 'drought') return;
  const { grain } = seasonRules(world);
  for (const field of world.villages.flatMap((v) => v.fields)) {
    if (field.grain >= FIELD_CAPACITY) {
      field.growth = 0;
      continue;
    }
    field.growth += (FIELD_GRAIN_PER_DAY * bears(field) * grain) / TICKS_PER_DAY;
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
  const ground = fields.reduce((sum, f) => sum + bears(f), 0);
  let portions = world.weather === 'drought' ? 0 : ground * FIELD_GRAIN_PER_DAY * seasonRules(world).grain;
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
    const perDay =
      patch.kind === 'fish'
        ? fishGrowth(world, patch)
        : PATCH_REGROWTH_PER_DAY * bearing(patch) * regrowthMultiplier(world, patch.kind);
    patch.regrowth += perDay / TICKS_PER_DAY;
    if (patch.regrowth >= 1) {
      patch.portions += 1;
      patch.regrowth -= 1;
      notePool(world, patch);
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

/** On the map: bushes, drops and pools. The granary's stock is counted apart (WorldStats.granary). */
export interface FoodCounts {
  amber: number;
  violet: number;
  drop: number;
  fish: number;
}

/** What there is to eat out on the land, all of it or one part. */
export function edibleCounts(world: World, part?: number): FoodCounts {
  const counts: FoodCounts = { amber: 0, violet: 0, drop: 0, fish: 0 };
  for (const patch of world.patches)
    if (patch.active && patch.kind !== 'granary' && (part === undefined || partOf(world.terrain, patch.cell) === part))
      counts[patch.kind] += patch.portions;
  return counts;
}
