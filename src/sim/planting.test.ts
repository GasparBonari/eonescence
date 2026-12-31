import { describe, expect, it } from 'vitest';
import {
  BUSH_APART,
  DIG_TRIPS,
  GROUND_HOLDS_DAYS,
  PATCH_CAPACITY,
  PLOT_COUNT,
  PLOTS_MOST,
  SEASON_DAYS,
  TICKS_PER_DAY,
} from './constants';
import { foundVillage, openSites } from './founding';
import { Cell, cellDistance, cellX, cellZ, isWalkableType } from './grid';
import { reachableFrom } from './pathfinding';
import { dig, diggingFor, diggingWorth, tendGround } from './planting';
import { step } from './step';
import { factsOn } from './talk';
import type { Crop, Fact, Villager, World } from './types';
import { villageOf } from './village';
import { createWorld } from './world';

const SEASON = SEASON_DAYS * TICKS_PER_DAY;
const fact = (mean: number): Fact => ({ mean, count: 5 });

/** As if nothing else happened until that morning. */
function morning(world: World, day: number): void {
  for (let d = Math.floor(world.tick / TICKS_PER_DAY) + 1; d <= day; d++) {
    world.tick = d * TICKS_PER_DAY;
    tendGround(world);
  }
}

/** A world in which the first village knows where it would dig. */
function begun(seed = 'riverbend') {
  const world = createWorld(seed);
  tendGround(world);
  const village = world.villages[0]!;
  return { world, village, v: world.villagers[0]!, digging: village.digging };
}

/** All the work that is left, where its village digs. */
function digAll(world: World, v: Villager, crop: Crop): number {
  const { cell, work } = villageOf(world, v).digging[crop]!;
  for (let k = work; k < DIG_TRIPS[crop]; k++) dig(world, v, crop, cell);
  return cell;
}

describe('digging', () => {
  it('takes many trips, and what nobody works on grows over again', () => {
    const { world, digging, v } = begun();
    const { cell } = digging.field!;
    for (let k = 0; k < 3; k++) dig(world, v, 'field', cell);
    expect(digging.field).toMatchObject({ work: 3, by: [v.id] });
    morning(world, GROUND_HOLDS_DAYS - 1);
    expect(digging.field!.work).toBe(3);
    morning(world, GROUND_HOLDS_DAYS + 1);
    expect(digging.field!.work).toBe(1);
    morning(world, GROUND_HOLDS_DAYS + 2);
    expect(digging.field).toMatchObject({ work: 0, by: [] });
    expect(world.villages[0]!.fields).toHaveLength(2);
  });

  it('is left to those already on their way when they are enough', () => {
    const { world, digging } = begun();
    const [a, b] = world.villagers as [Villager, Villager];
    const { cell } = digging.bush!;
    for (let k = 1; k < DIG_TRIPS.bush; k++) dig(world, a, 'bush', cell);
    expect(diggingFor(world, b, 'bush')).toBe(digging.bush);
    a.task = { kind: 'dig', crop: 'bush', cell, destination: cell, untilTick: null };
    expect(diggingFor(world, b, 'bush')).toBeNull();
  });

  it('is worth nothing to whoever never came back without food, and else what these crops brought', () => {
    const { world, v } = begun();
    const b = v.mind.beliefs;
    Object.assign(b, { hungerPerTick: fact(0.05), mealRelief: fact(30), foodShortage: fact(0) });
    b.portion.amber.relief = fact(30);
    expect(diggingWorth(world, v, 'bush')).toBe(0);
    b.foodShortage = fact(0.5);
    const hoped = diggingWorth(world, v, 'bush');
    expect(hoped).toBeGreaterThan(0);
    b.planting.bush = fact(6);
    const six = diggingWorth(world, v, 'bush');
    b.planting.bush = fact(12);
    expect(diggingWorth(world, v, 'bush')).toBeCloseTo(2 * six);
  });
});

describe('a planted bush', () => {
  it('bears the berry that whoever dug first thinks more of', () => {
    for (const colour of ['amber', 'violet'] as const) {
      const { world, digging } = begun();
      const [a, b] = world.villagers as [Villager, Villager];
      const other = colour === 'amber' ? 'violet' : 'amber';
      a.mind.beliefs.portion[colour].relief = fact(30);
      b.mind.beliefs.portion[other].relief = fact(30);
      dig(world, a, 'bush', digging.bush!.cell);
      const cell = digAll(world, b, 'bush');
      morning(world, 1);
      expect(world.patches.at(-1)).toMatchObject({ cell, kind: colour, capacity: 1, planted: { by: [a.id, b.id] } });
      expect(world.chronicle.entries.at(-1)).toMatchObject({ kind: 'planted', crop: 'bush', food: colour });
      expect(b.diary.at(-1)).toMatchObject({ kind: 'planted', crop: 'bush', others: 1 });
    }
  });

  it('grows into one like the wild ones, and stands as far from the others', () => {
    const { world, v } = begun();
    digAll(world, v, 'bush');
    morning(world, 1);
    const bush = world.patches.at(-1)!;
    const sizes = [10, 20, 60].map((day) => {
      morning(world, day);
      return bush.capacity;
    });
    expect(sizes[0]).toBeGreaterThan(1);
    expect(sizes[1]).toBeGreaterThan(sizes[0]!);
    expect(sizes[2]).toBe(PATCH_CAPACITY);
    expect(bush.young).toBeUndefined();
    for (const p of world.patches)
      if (p.active && p !== bush)
        expect(cellDistance(world.terrain, p.cell, bush.cell)).toBeGreaterThanOrEqual(BUSH_APART);
  });

  it('shows whoever dug for it what it brings in a season, and they can tell others', () => {
    const { world } = begun();
    const [a, b] = world.villagers as [Villager, Villager];
    digAll(world, a, 'bush');
    morning(world, 1);
    const { planted } = world.patches.at(-1)!;
    planted!.brought = 9;
    morning(world, SEASON_DAYS);
    expect(a.mind.beliefs.planting.bush.count).toBe(0);
    morning(world, SEASON_DAYS + 1);
    expect(world.tick - planted!.tick).toBe(SEASON);
    expect(a.mind.beliefs.planting.bush).toMatchObject({ mean: 9, count: 1 });
    expect(b.mind.beliefs.planting.bush.count).toBe(0);
    expect(planted!.brought).toBe(0);
    expect(factsOn(a.mind.beliefs, 'planting')).toContain(a.mind.beliefs.planting.bush);
    expect(a.diary.at(-1)).toMatchObject({ kind: 'sawYield', crop: 'bush', portions: 9 });
  });
});

describe('a cleared field', () => {
  it('is there the next morning, and the next one goes elsewhere', () => {
    const { world, village, v } = begun();
    const cell = digAll(world, v, 'field');
    morning(world, 1);
    expect(village.fields).toHaveLength(3);
    expect(village.places.fields[2]).toMatchObject({ cell, width: 6, depth: 4 });
    expect(world.terrain.cells[cell]).toBe(Cell.Field);
    expect(village.fields[2]).toMatchObject({ grain: 0, planted: { by: [v.id] } });
    expect(village.places.fields[2]!.edges.length).toBeGreaterThan(0);
    expect(village.digging.field?.cell).not.toBe(cell);
  });

  it('waits for another morning while somebody stands in the way', () => {
    const { world, village, v } = begun();
    const cell = digAll(world, v, 'field');
    const { terrain } = world;
    Object.assign(v, { x: cellX(terrain, cell) + 2, z: cellZ(terrain, cell) + 1 });
    morning(world, 1);
    expect([village.fields.length, terrain.cells[cell]]).toEqual([2, Cell.Grass]);
    Object.assign(v, { x: cellX(terrain, village.places.plaza), z: cellZ(terrain, village.places.plaza) });
    morning(world, 2);
    expect([village.fields.length, terrain.cells[cell]]).toEqual([3, Cell.Field]);
  });

  it('gives a founded village a plot for a granary', () => {
    const world = createWorld('riverbend');
    const [v] = world.villagers as [Villager];
    const n = foundVillage(world, [[v]], openSites(world)[0]!)!;
    const village = world.villages[n]!;
    tendGround(world);
    expect([village.places.granary, village.fields.length]).toEqual([null, 0]);
    digAll(world, v, 'field');
    morning(world, 1);
    expect(village.fields).toHaveLength(1);
    const { granary } = village.places;
    expect(world.patches[village.granary.patchId]).toMatchObject({
      kind: 'granary',
      cell: granary!.door,
      active: false,
    });
    const reachable = reachableFrom(world.terrain, world.villages[0]!.places.plaza);
    for (const c of [granary!.door, ...village.places.fields[0]!.edges]) expect(reachable[c]).toBe(1);
  });
});

describe('a plot for another cottage', () => {
  /** Every village builds on every plot it has, until it gets no more. */
  function buildAll(world: World): void {
    for (let day = 1; day <= PLOTS_MOST; day++) {
      for (const { plots } of world.villages) for (const p of plots) p.built = true;
      morning(world, Math.floor(world.tick / TICKS_PER_DAY) + 1);
    }
  }

  it('is marked out once all the others have one, one at a time, and not where nobody lives', () => {
    const world = createWorld('riverbend');
    const { plots, places } = world.villages[0]!;
    morning(world, 1);
    expect(plots).toHaveLength(PLOT_COUNT);
    for (const p of plots) p.built = true;
    world.villages[0]!.empty = 0;
    morning(world, 2);
    expect(plots).toHaveLength(PLOT_COUNT);
    world.villages[0]!.empty = null;
    morning(world, 4);
    expect(plots).toHaveLength(PLOT_COUNT + 1);
    expect(plots.at(-1)).toMatchObject({ wood: 0, built: false });
    expect(world.terrain.cells[places.plots.at(-1)!.cell]).toBe(Cell.Building);
    expect(isWalkableType(world.terrain.cells[places.plots.at(-1)!.door]!)).toBe(true);
  });

  it('is found in every village, also among bushes, and can always be reached', () => {
    for (const seed of ['riverbend', 'room-1', 'room-2', 'room-3']) {
      const world = createWorld(seed);
      const [v] = world.villagers as [Villager];
      for (const site of openSites(world)) foundVillage(world, [[v]], site);
      for (const village of world.villages) village.empty = null;
      // Every village has planted for a while first.
      for (let day = 1; day <= 15; day++) {
        for (const { digging } of world.villages)
          if (digging.bush) Object.assign(digging.bush, { work: 99, berry: 'amber' });
        morning(world, day);
      }
      buildAll(world);
      const reachable = reachableFrom(world.terrain, world.villages[0]!.places.plaza);
      for (const { places, plots } of world.villages) {
        expect([places.plots.length, plots.length], seed).toEqual([PLOTS_MOST, PLOTS_MOST]);
        expect(
          places.plots.every((p) => reachable[p.door]),
          seed,
        ).toBe(true);
      }
      const cells = world.villages.flatMap(({ places }) => places.plots.map((p) => p.cell));
      expect(new Set(cells).size).toBe(cells.length);
    }
  });
});

describe('planting in a village as it lives', () => {
  it('comes about by itself, and leaves everything within reach', () => {
    // A world where somebody plants in the first weeks: in one of five nobody does in a year.
    const world = createWorld('p56-f12');
    const wild = world.patches.filter((p) => p.active).map((p) => p.cell);
    const made = () => world.patches.filter((p) => p.planted);
    for (let t = 0; t < 4 * SEASON && made().length < 1; t++) step(world);
    const planted = made();
    expect(planted).toHaveLength(1);
    const reachable = reachableFrom(world.terrain, world.villages[0]!.places.plaza);
    for (const cell of [...wild, ...planted.map((p) => p.cell)]) expect(reachable[cell]).toBe(1);
  }, 30_000);

  it('can be left out, for comparing', () => {
    const world = createWorld('planting-1', { planting: false });
    for (let t = 0; t < SEASON; t++) step(world);
    expect(world.villages[0]!.digging).toEqual({ field: null, bush: null });
    expect(world.villagers.every((v) => v.timeSpent.plantBush + v.timeSpent.clearField === 0)).toBe(true);
  });
});
