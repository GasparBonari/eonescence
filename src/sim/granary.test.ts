import { describe, expect, it } from 'vitest';
import { FIELD_CAPACITY, GRAIN_HUNGER_RELIEF, GRANARY_CAPACITY, GRANARY_WOOD, TICKS_PER_DAY } from './constants';
import { loadOf, weighGrain } from './activity';
import { applyCommand } from './commands';
import { Cell, cellI, cellIndex, cellJ, cellX, cellZ, isWalkableType } from './grid';
import { step } from './step';
import type { Villager, World } from './types';
import { validActions } from './villager';
import { createWorld } from './world';

function stepDays(world: World, days: number): void {
  for (let t = 0; t < days * TICKS_PER_DAY; t++) step(world);
}

function granarySite(world: World) {
  return world.patches[world.villages[0]!.granary.patchId]!;
}

/** Stocks the granary directly, as if villagers had built it and filled it. */
function builtAndStocked(world: World, grain: number): void {
  world.villages[0]!.granary.wood = GRANARY_WOOD;
  world.villages[0]!.granary.built = true;
  world.villages[0]!.granary.builtTick = world.tick;
  const site = granarySite(world);
  site.active = true;
  site.portions = grain;
}

function seesGranary(world: World, v: Villager): void {
  const site = granarySite(world);
  v.memory = [{ patchId: site.id, portionsSeen: site.portions, tickSeen: world.tick }];
}

describe('wood and the granary', () => {
  it('marks a walkable plot by the plaza, with wood-cutting spots beside trees and field edges', () => {
    for (const seed of ['riverbend', 'alpha', 'balance-3']) {
      const { terrain, villages } = createWorld(seed);
      const { granary: g, fields } = villages[0]!.places;
      for (const [di, dj] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ] as const)
        expect(terrain.cells[cellIndex(terrain, cellI(terrain, g!.cell) + di, cellJ(terrain, g!.cell) + dj)]).toBe(
          Cell.Building,
        );
      expect(isWalkableType(terrain.cells[g!.door]!)).toBe(true);
      expect(terrain.woodcuts.length).toBeGreaterThan(20);
      for (const c of terrain.woodcuts) expect(isWalkableType(terrain.cells[c]!)).toBe(true);
      for (const f of fields) expect(f.edges.length).toBeGreaterThan(0);
    }
  });

  // The mechanics of building and filling, with rule-following villagers (a headless baseline) so the test
  // doesn't hang on when learners judge it worth their time.
  it('is built from logs villagers bring, then filled with grain from the fields', () => {
    const world = createWorld('riverbend', { activityPolicy: 'rules', land: 'part' });
    expect(world.villages[0]!.granary.built).toBe(false);
    expect(granarySite(world).active).toBe(false);
    for (let day = 0; day < 21 && !world.villages[0]!.granary.built; day++) stepDays(world, 1);
    expect(world.villages[0]!.granary.built).toBe(true);
    expect(world.villages[0]!.granary.wood).toBe(GRANARY_WOOD);
    expect(world.villagers.some((v) => v.skills.building.loads > 0)).toBe(true);
    for (let day = 0; day < 28 && world.villages[0]!.granary.stored === 0; day++) stepDays(world, 1);
    expect(world.villages[0]!.granary.stored).toBeGreaterThan(0);
    // Every portion stored came out of a field, and each was eaten from the granary at most once.
    expect(world.villages[0]!.granary.stored).toBe(granarySite(world).portions + world.villages[0]!.granary.eaten);
  });

  it('never builds when building is off (headless comparison only)', () => {
    const world = createWorld('riverbend', { building: false });
    stepDays(world, 4);
    expect(world.villages[0]!.granary.wood).toBe(0);
    expect(
      // Healers still carry herbs.
      world.villagers.every(
        (v) => v.carrying !== 'wood' && v.carrying !== 'grain' && v.task.kind !== 'chop' && v.task.kind !== 'deliver',
      ),
    ).toBe(true);
  });

  it('grows grain in normal weather and not in a drought', () => {
    const world = createWorld('riverbend', { building: false, startSeason: 'summer' });
    for (const f of world.villages[0]!.fields) f.grain = 0;
    stepDays(world, 2);
    expect(world.villages[0]!.fields.every((f) => f.grain >= 3 && f.grain <= FIELD_CAPACITY)).toBe(true);
    applyCommand(world, { type: 'setWeather', weather: 'drought' });
    const before = world.villages[0]!.fields.map((f) => f.grain);
    stepDays(world, 3);
    expect(world.villages[0]!.fields.map((f) => f.grain)).toEqual(before);
  });

  it('harvests a basket at a time and carries it to the granary', () => {
    const world = createWorld('riverbend', { activityPolicy: 'rules', sameTalents: true });
    builtAndStocked(world, 0);
    // A drought stops the fields growing, so every portion taken can be counted.
    applyCommand(world, { type: 'setWeather', weather: 'drought' });
    for (let t = 0; t < 14 * TICKS_PER_DAY && world.villages[0]!.granary.stored === 0; t++) step(world);
    expect(world.villages[0]!.granary.stored).toBeGreaterThan(0);
    const carriers = world.villagers.filter((v) => v.carrying === 'grain');
    for (const v of carriers) {
      expect(v.carryCount).toBeGreaterThanOrEqual(1);
      expect(v.carryCount).toBeLessThanOrEqual(loadOf(v.traits.strength, 'grain'));
    }
    const harvested =
      world.villages[0]!.fields.length * FIELD_CAPACITY - world.villages[0]!.fields.reduce((s, f) => s + f.grain, 0);
    const carried = carriers.reduce((s, v) => s + v.carryCount, 0);
    expect(world.villages[0]!.granary.stored + carried).toBe(harvested);
  });

  it('is a choice at any hunger for whoever saw it with grain, and is not rechecked when empty', () => {
    const world = createWorld('riverbend');
    builtAndStocked(world, 10);
    const v = world.villagers.find((x) => !x.elder)!;
    seesGranary(world, v);
    // It knows nothing yet of starving or of leaner seasons.
    for (v.hunger = 10; v.hunger < 100; v.hunger += 10) expect(validActions(world, v)).toContain('granary');
    granarySite(world).portions = 0;
    seesGranary(world, v);
    world.tick += 3 * TICKS_PER_DAY;
    expect(validActions(world, v)).not.toContain('granary');
  });

  it('is left for later by whoever has learned what starving costs and that leaner times come, until it needs it more', () => {
    const world = createWorld('riverbend');
    builtAndStocked(world, 40);
    const v = world.villagers.find((x) => !x.elder)!;
    seesGranary(world, v);
    const b = v.mind.beliefs;
    b.hungerPerTick = { mean: 8 / TICKS_PER_DAY, count: 10 };
    b.grainRelief = { mean: 30, count: 3 };
    b.seasonGrowth.spring = { mean: 24, count: 10 };
    v.hunger = 40;
    const leaves = () => !validActions(world, v).includes('granary');
    // Either alone is no reason to leave it.
    b.seasonGrowth.winter = { mean: 9, count: 1 };
    expect(leaves()).toBe(false);
    b.starvingAt = { mean: 90, count: 1 };
    b.starvingPerDay = { mean: 25, count: 1 };
    expect(leaves()).toBe(true);
    b.seasonGrowth.winter = { mean: 0, count: 0 };
    expect(leaves()).toBe(false);
    b.seasonGrowth.winter = { mean: 9, count: 1 };
    v.hunger = 85;
    expect(leaves()).toBe(false);

    // The fuller the store, the less a portion of it may be missed.
    const worth = [10, 60, 120].map((stored) => weighGrain(world, v, stored).worth);
    expect(worth).toEqual([...worth].sort((x, y) => y - x));
    expect(new Set(worth).size).toBe(3);
  });

  it('feeds a hungry villager grain, counted against the stock', () => {
    const world = createWorld('riverbend');
    builtAndStocked(world, 5);
    const site = granarySite(world);
    for (const other of world.villagers) if (other.id !== 3) other.alive = false;
    const v = world.villagers[3]!;
    v.x = cellX(world.terrain, site.cell);
    v.z = cellZ(world.terrain, site.cell);
    v.hunger = 80;
    v.task = {
      kind: 'forage',
      patchId: site.id,
      destination: site.cell,
      secondHelping: false,
      seen: { portionsSeen: 1, tickSeen: 0 },
    };
    v.path = [];
    v.pathIndex = 0;
    step(world);
    expect(site.portions).toBe(4);
    expect(world.villages[0]!.granary.eaten).toBe(1);
    expect(v.hunger).toBeLessThanOrEqual(80 - GRAIN_HUNGER_RELIEF + 1);
    expect(v.events.at(-1)).toMatchObject({ kind: 'ate', food: 'grain', stored: true });
    expect(site.capacity).toBe(GRANARY_CAPACITY);
  });

  it('runs identically after a save and load mid-build', () => {
    const world = createWorld('alpha');
    stepDays(world, 2);
    const saved = structuredClone(world);
    stepDays(world, 3);
    stepDays(saved, 3);
    expect(saved).toEqual(world);
  });
});
