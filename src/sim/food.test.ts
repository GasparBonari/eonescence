import { describe, expect, it } from 'vitest';
import { applyCommand } from './commands';
import {
  FIELD_CAPACITY,
  FIELD_GRAIN_PER_DAY,
  PATCH_REGROWTH_PER_DAY,
  SOIL_ENOUGH,
  SOIL_PORTIONS,
  SOIL_REST_YEARS,
  TICKS_PER_DAY,
  WORN_FIELD,
  YEAR_DAYS,
} from './constants';
import { foodGrowth, growFields, reap, regrowPatches, restSoil } from './food';
import { cellX, cellZ } from './grid';
import type { BerryColour, Illness, World } from './types';
import { resolveClaims } from './villager';
import { createWorld } from './world';

const DAYS = 20;

/** Portions regrown by every patch of one colour from empty over DAYS days. */
function regrownOver(world: World, colour: BerryColour): number {
  const patches = world.patches.filter((p) => p.kind === colour);
  for (const p of patches) {
    p.portions = 0;
    p.regrowth = 0;
    (p as { capacity: number }).capacity = 1000; // measure the rate, not the cap
  }
  for (let t = 0; t < DAYS * TICKS_PER_DAY; t++) regrowPatches(world);
  return patches.reduce((sum, p) => sum + p.portions + p.regrowth, 0) / patches.length;
}

describe('food', () => {
  it('drought cuts actual regrowth to 20% for the nourishing berry and 80% for the hardy one', () => {
    const normal = createWorld('riverbend', { startSeason: 'summer' });
    const nourishing: BerryColour = normal.roles.amber === 'nourishing' ? 'amber' : 'violet';
    const hardy: BerryColour = nourishing === 'amber' ? 'violet' : 'amber';
    const expected = DAYS * PATCH_REGROWTH_PER_DAY;
    expect(regrownOver(normal, nourishing)).toBeCloseTo(expected, 0);

    const dry = createWorld('riverbend', { startSeason: 'summer' });
    applyCommand(dry, { type: 'setWeather', weather: 'drought' });
    expect(regrownOver(dry, nourishing)).toBeCloseTo(expected * 0.2, 0);
    const dry2 = createWorld('riverbend', { startSeason: 'summer' });
    applyCommand(dry2, { type: 'setWeather', weather: 'drought' });
    expect(regrownOver(dry2, hardy)).toBeCloseTo(expected * 0.8, 0);
  });

  it('lets each portion be eaten only once when villagers arrive together', () => {
    const world = createWorld('riverbend');
    const patch = world.patches[0]!;
    patch.portions = 2;
    const diners = world.villagers.slice(1, 4);
    for (const v of diners) {
      v.x = cellX(world.terrain, patch.cell);
      v.z = cellZ(world.terrain, patch.cell);
      v.hunger = 60;
      v.task = {
        kind: 'forage',
        patchId: patch.id,
        destination: patch.cell,
        secondHelping: false,
        seen: { portionsSeen: 1, tickSeen: 0 },
      };
      v.path = [];
      v.pathIndex = 0;
    }
    resolveClaims(world);
    expect(patch.portions).toBe(0);
    const ate = diners.filter((v) => v.task.kind === 'eat');
    const failed = diners.filter((v) => v.events.at(-1)?.kind === 'emptyPatch');
    expect(ate).toHaveLength(2);
    expect(failed).toHaveLength(1);
  });

  it('makes villagers ill from the hardy berry only', () => {
    const world = createWorld('beta');
    const hardy: BerryColour = world.roles.amber === 'hardy' ? 'amber' : 'violet';
    let caught = { hardy: 0, nourishing: 0 };
    for (const patch of world.patches.filter((p) => p.kind !== 'drop')) {
      const v = world.villagers[5]!;
      for (let k = 0; k < 10; k++) {
        v.sick = null;
        v.hunger = 80;
        patch.portions = 1;
        v.x = cellX(world.terrain, patch.cell);
        v.z = cellZ(world.terrain, patch.cell);
        v.task = {
          kind: 'forage',
          patchId: patch.id,
          destination: patch.cell,
          secondHelping: false,
          seen: { portionsSeen: 1, tickSeen: 0 },
        };
        v.path = [];
        resolveClaims(world);
        const key = patch.kind === hardy ? 'hardy' : 'nourishing';
        caught = { ...caught, [key]: caught[key] + ((v.sick as Illness | null)?.level ?? 0) };
      }
    }
    expect(caught.nourishing).toBe(0);
    expect(caught.hardy).toBeGreaterThan(0);
  });
});

describe('the soil of a field', () => {
  const YEAR = YEAR_DAYS * TICKS_PER_DAY;
  const begun = () => {
    const world = createWorld('riverbend', { startSeason: 'summer' });
    const village = world.villages[0]!;
    return {
      world,
      village,
      field: village.fields[0]!,
      told: () => world.chronicle.entries.filter((e) => e.kind === 'soil'),
    };
  };
  const rest = (world: World, ticks: number) => {
    for (let t = 0; t < ticks; t++) {
      world.tick += 1;
      restSoil(world);
    }
  };

  it('tires with every portion reaped, and once the reserve is gone less grows there', () => {
    const { world, village, field } = begun();
    const fresh = foodGrowth(world, village);
    const reserve = (1 - SOIL_ENOUGH) * SOIL_PORTIONS;
    reap(world, village, 0, reserve);
    expect(field.soil).toBeCloseTo(SOIL_ENOUGH);
    expect(foodGrowth(world, village)).toBeCloseTo(fresh);
    reap(world, village, 0, reserve / 2);
    expect(fresh - foodGrowth(world, village)).toBeCloseTo(FIELD_GRAIN_PER_DAY / 2);
    field.grain = 0;
    for (let t = 0; t < 4 * TICKS_PER_DAY; t++) growFields(world);
    expect(field.grain + field.growth).toBeCloseTo(4 * FIELD_GRAIN_PER_DAY * 0.5);
    // The other one is as it was.
    expect(village.fields[1]).toMatchObject({ grain: FIELD_CAPACITY, soil: 1 });
  });

  it('comes back by itself, in a drought too, and never gets better than fresh ground', () => {
    const { world, field } = begun();
    world.weather = 'drought';
    field.soil = 0.5;
    rest(world, YEAR);
    expect(field.soil).toBeCloseTo(0.5 + 1 / SOIL_REST_YEARS);
    rest(world, SOIL_REST_YEARS * YEAR);
    expect(field.soil).toBe(1);
  });

  it('is told of once when it is worn out, with what was reaped, and once when it has rested', () => {
    const { world, village, field, told } = begun();
    rest(world, 10);
    const enough = (1 - SOIL_ENOUGH * WORN_FIELD) * SOIL_PORTIONS;
    reap(world, village, 0, enough);
    expect(told()).toEqual([]);
    reap(world, village, 0, 3);
    reap(world, village, 0, 4);
    const { cell } = village.places.fields[0]!;
    const { name } = village;
    const lived = { people: 50, fields: 2, bushes: 0, village: name, cell };
    expect(told()).toEqual([{ tick: 10, kind: 'soil', worn: true, since: 10, portions: enough + 3, ...lived }]);
    rest(world, SOIL_REST_YEARS * YEAR);
    expect(told()).toHaveLength(2);
    expect(told()[1]).toMatchObject({ kind: 'soil', worn: false, since: 10, portions: 4, cell });
    expect(field).toMatchObject({ soil: 1, worn: false, reaped: { since: world.tick, portions: 0 } });
  });
});
