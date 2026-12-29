import { describe, expect, it } from 'vitest';
import { chooseActivity, planFor, validActivities } from './activity';
import {
  FIRE_LASTS_TICKS,
  FIRE_RADIUS,
  FIRE_WOOD_CAPACITY,
  FIRE_WOOD_PER_DAY,
  FIREWOOD_LOAD,
  TICKS_PER_DAY,
} from './constants';
import { lightCampfire } from './fire';
import { cellDistance, cellX, cellZ, isWalkableType } from './grid';
import { reachableFrom } from './pathfinding';
import { step } from './step';
import type { Sky, Villager, World } from './types';
import { decide, startShelter, startWork } from './villager';
import { createWorld } from './world';

/** Holds the sky as it is for two days. */
function setSky(world: World, kind: Sky): void {
  world.sky.kind = kind;
  world.sky.untilTick = world.tick + 2 * TICKS_PER_DAY;
  for (const v of world.villagers) v.mind.skySeen = kind;
}

/** Keeps a villager standing on a cell for `ticks`. */
function hold(world: World, v: Villager, cell: number, ticks: number): void {
  for (let t = 0; t < ticks; t++) {
    v.x = cellX(world.terrain, cell);
    v.z = cellZ(world.terrain, cell);
    v.path = [];
    v.pathIndex = 0;
    v.task = { kind: 'idle', untilTick: world.tick + 10 };
    v.nextDecisionTick = world.tick + 10;
    step(world);
  }
}

/** Only these stay alive, so nobody else brings wood or gets in the way. */
function only(world: World, ...keep: Villager[]): void {
  for (const v of world.villagers) if (!keep.includes(v)) v.alive = false;
}

describe('the campfire', () => {
  it('stands beside the plaza where it blocks no way, in every world', () => {
    for (const seed of ['riverbend', 'alpha', 'beta', 'gamma', ...Array.from({ length: 60 }, (_, i) => `fire-${i}`)]) {
      const { terrain, villages } = createWorld(seed);
      const { plaza, campfire, granary, mill, tents, plots } = villages[0]!.places;
      const { cell, spots } = campfire;
      expect(cell).not.toBe(plaza);
      expect(isWalkableType(terrain.cells[cell]!)).toBe(false);
      expect(cellDistance(terrain, cell, plaza)).toBeLessThanOrEqual(6);
      expect(spots.length).toBeGreaterThanOrEqual(8);
      const reachable = reachableFrom(terrain, plaza);
      for (const { door } of [granary!, mill!, ...tents, ...plots]) expect(reachable[door]).toBe(1);
    }
  });

  it('never lights itself: once lit it burns its wood for a day, and goes out without any', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[0]!;
    only(world, v);
    world.villages[0]!.campfire.wood = FIRE_WOOD_CAPACITY;
    setSky(world, 'cold');
    v.warmth = 40;
    const seat = world.villages[0]!.places.campfire.spots[0]!;
    hold(world, v, seat, 2);
    expect(world.villages[0]!.campfire).toMatchObject({ burning: false, wood: FIRE_WOOD_CAPACITY });
    lightCampfire(world, world.villages[0]!);
    hold(world, v, seat, FIRE_LASTS_TICKS - 1);
    expect(world.villages[0]!.campfire.burning).toBe(true);
    expect(v.warmth).toBe(100);
    hold(world, v, seat, 2);
    expect(world.villages[0]!.campfire.burning).toBe(false);
    expect(world.villages[0]!.campfire.burnt).toBeCloseTo(FIRE_WOOD_PER_DAY, 0);
    world.villages[0]!.campfire.wood = 1;
    lightCampfire(world, world.villages[0]!);
    hold(world, v, seat, TICKS_PER_DAY / 2);
    expect(world.villages[0]!.campfire).toMatchObject({ burning: false, wood: 0 });
  });

  it('can be lit in bad weather only, by whoever is near enough to see that it is out', () => {
    const world = createWorld('riverbend');
    const [near, far] = [world.villagers[0]!, world.villagers[1]!];
    only(world, near, far);
    const { cell, spots } = world.villages[0]!.places.campfire;
    const farCell = world.terrain.woodcuts.find((c) => cellDistance(world.terrain, c, cell) > FIRE_RADIUS + 1)!;
    [near.x, near.z, far.x, far.z] = [
      cellX(world.terrain, spots[0]!),
      cellZ(world.terrain, spots[0]!),
      cellX(world.terrain, farCell),
      cellZ(world.terrain, farCell),
    ];
    const can = (v: Villager) => validActivities(world, v).includes('lightFire');
    world.villages[0]!.campfire.wood = FIRE_WOOD_CAPACITY;
    expect(can(near)).toBe(false);
    setSky(world, 'cold');
    expect([can(near), can(far)]).toEqual([true, false]);
    // Nobody else is needed once one is on the way, or while it burns well.
    [far.x, far.z] = [near.x, near.z];
    near.mind.current = 'lightFire';
    expect([can(near), can(far)]).toEqual([true, false]);
    near.mind.current = null;
    lightCampfire(world, world.villages[0]!);
    expect(can(near)).toBe(false);
    world.tick = world.villages[0]!.campfire.burnsUntil - 1;
    expect(can(near)).toBe(true);
    world.villages[0]!.campfire.wood = 0;
    expect(can(near)).toBe(false);
  });

  it('is lit by a villager who has learned what it spares, and by nobody who has not', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[0]!;
    only(world, v);
    const seat = world.villages[0]!.places.campfire.spots[0]!;
    [v.x, v.z] = [cellX(world.terrain, seat), cellZ(world.terrain, seat)];
    world.villages[0]!.campfire.wood = FIRE_WOOD_CAPACITY;
    setSky(world, 'cold');
    expect(planFor(world, v, 'lightFire').later).toBe(0);
    const b = v.mind.beliefs;
    // It has lived through a cold spell with a fire: no better than without.
    b.withoutFire.cold = { mean: 12, count: 2 };
    b.withFire.cold = { mean: 12, count: 2 };
    expect(planFor(world, v, 'lightFire').later).toBe(0);
    b.withFire.cold = { mean: 2, count: 2 };
    expect(planFor(world, v, 'lightFire').later).toBeGreaterThan(0);
    // What it learned about cold spells says nothing about storms.
    setSky(world, 'storm');
    expect(planFor(world, v, 'lightFire').later).toBe(0);
    setSky(world, 'cold');

    v.mind.current = 'lightFire';
    startWork(world, v, 'lightFire');
    for (let t = 0; t < TICKS_PER_DAY / 4 && !world.villages[0]!.campfire.burning; t++) step(world);
    expect(world.villages[0]!.campfire.burning).toBe(true);
    expect(v.events.some((e) => e.kind === 'litFire' && !e.fed)).toBe(true);
    expect(v.diary.some((e) => e.kind === 'litFire')).toBe(true);
  });

  it('is left alone by whoever was on the way once someone else has lit it', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[0]!;
    only(world, v);
    world.villages[0]!.campfire.wood = FIRE_WOOD_CAPACITY;
    setSky(world, 'cold');
    v.mind.current = 'lightFire';
    startWork(world, v, 'lightFire');
    expect(v.task.kind).toBe('lightFire');
    lightCampfire(world, world.villages[0]!);
    decide(world, v);
    expect(v.task.kind).not.toBe('lightFire');
    expect(v.events.some((e) => e.kind === 'litFire')).toBe(false);
  });

  it('keeps those near it warm in a storm, and not those further off', () => {
    const world = createWorld('riverbend');
    const [near, far] = [world.villagers[0]!, world.villagers[1]!];
    only(world, near, far);
    world.villages[0]!.campfire.wood = FIRE_WOOD_CAPACITY;
    lightCampfire(world, world.villages[0]!);
    setSky(world, 'storm');
    near.warmth = 50;
    const farCell = world.terrain.woodcuts.find(
      (c) => cellDistance(world.terrain, c, world.villages[0]!.places.campfire.cell) > FIRE_RADIUS + 1,
    )!;
    for (let t = 0; t < TICKS_PER_DAY / 4; t++) {
      far.x = cellX(world.terrain, farCell);
      far.z = cellZ(world.terrain, farCell);
      far.task = { kind: 'idle', untilTick: world.tick + 10 };
      far.nextDecisionTick = world.tick + 10;
      hold(world, near, world.villages[0]!.places.campfire.spots[0]!, 1);
    }
    expect(near.warmth).toBeGreaterThan(90);
    expect(far.warmth).toBeLessThan(80);
  });

  it('is fed by anyone, with an armful of branches', () => {
    const world = createWorld('riverbend', { sameTalents: true });
    const v = world.villagers[9]!;
    only(world, v);
    expect(validActivities(world, v)).toContain('gatherWood');
    // No weather to make it think again on the way.
    world.sky.nextEventTick = Infinity;
    v.mind.current = 'gatherWood';
    startWork(world, v, 'gatherWood');
    expect(v.task.kind).toBe('gather');
    for (let t = 0; t < 4 * TICKS_PER_DAY && world.villages[0]!.campfire.brought === 0; t++) {
      v.hunger = 10;
      v.energy = 90;
      v.mind.lastChoice = null;
      step(world);
    }
    expect(world.villages[0]!.campfire.brought).toBe(Math.round(FIREWOOD_LOAD * v.traits.strength));
    expect(v.events.some((e) => e.kind === 'delivered' && e.to === 'campfire')).toBe(true);
    // Handling wood is one skill, whatever the wood is for; and it knows now what a trip of its own brings.
    expect(v.skills.building.loads).toBe(1);
    expect(v.mind.beliefs.firewood.brings).toEqual({ mean: world.villages[0]!.campfire.brought, count: 1 });
    expect(v.mind.beliefs.brings.building.count).toBe(0);
  });

  it('does not send everyone for the same wood', () => {
    const world = createWorld('riverbend');
    const [v, ...others] = world.villagers as [Villager, ...Villager[]];
    world.villages[0]!.campfire.wood = FIRE_WOOD_CAPACITY - 4;
    expect(validActivities(world, v)).toContain('gatherWood');
    for (const o of others.slice(0, 3)) o.mind.current = 'gatherWood';
    expect(validActivities(world, v)).not.toContain('gatherWood');
  });

  it('is worth feeding only to who has learned what bad weather costs without it', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[0]!;
    expect(planFor(world, v, 'gatherWood').later).toBe(0);
    const b = v.mind.beliefs;
    b.sky.coldDays = 2;
    b.withoutFire.cold = { mean: 12, count: 2 };
    b.withFire.cold = { mean: 2, count: 2 };
    const worth = planFor(world, v, 'gatherWood').later;
    expect(worth).toBeGreaterThan(0);
    // The fuller the pile, the less another armful matters.
    world.villages[0]!.campfire.wood = FIRE_WOOD_CAPACITY - 2;
    expect(planFor(world, v, 'gatherWood').later).toBeLessThan(worth);
    // A fire that has made no difference is worth nothing.
    b.withFire.cold = { mean: 12, count: 2 };
    expect(planFor(world, v, 'gatherWood').later).toBe(0);
  });

  it('teaches what a cold spell costs with it burning and without', () => {
    for (const wood of [0, FIRE_WOOD_CAPACITY]) {
      const world = createWorld('riverbend');
      const v = world.villagers[0]!;
      only(world, v);
      world.villages[0]!.campfire.wood = wood;
      world.sky.nextEventTick = 1e9;
      setSky(world, 'clear');
      step(world);
      world.sky.nextEventTick = world.tick;
      hold(world, v, world.villages[0]!.places.campfire.spots[0]!, 1);
      // Whatever came, wait until it is over and learned from.
      for (let t = 0; t < 6 * TICKS_PER_DAY && (v.mind.spell === null || v.mind.spell.end === null); t++) {
        if (world.sky.kind === 'cold' || world.sky.kind === 'storm') {
          world.villages[0]!.campfire.wood = wood;
          lightCampfire(world, world.villages[0]!);
        }
        hold(world, v, world.villages[0]!.places.campfire.spots[0]!, 1);
      }
      for (let t = 0; t < TICKS_PER_DAY && v.mind.spell; t++)
        hold(world, v, world.villages[0]!.places.campfire.spots[0]!, 1);
      const { withFire, withoutFire } = v.mind.beliefs;
      expect(withFire.cold.count + withFire.storm.count).toBe(wood ? 1 : 0);
      expect(withoutFire.cold.count + withoutFire.storm.count).toBe(wood ? 0 : 1);
    }
  });

  it('gathers tent dwellers round it in a cold spell, awake; in a storm they go inside', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[0]!;
    only(world, v);
    world.villages[0]!.campfire.wood = FIRE_WOOD_CAPACITY;
    lightCampfire(world, world.villages[0]!);
    setSky(world, 'cold');
    step(world);
    startShelter(world, v);
    expect(v.task).toMatchObject({ kind: 'shelter', fire: true });
    expect(world.villages[0]!.places.campfire.spots).toContain((v.task as { destination: number }).destination);
    setSky(world, 'storm');
    startShelter(world, v);
    expect(v.task).toMatchObject({ kind: 'shelter', fire: false });
  });

  it('can be left out for headless comparisons', () => {
    const world = createWorld('riverbend', { fire: false });
    const v = world.villagers[0]!;
    expect(validActivities(world, v)).not.toContain('gatherWood');
    expect(chooseActivity(world, v).chosen).not.toBe('gatherWood');
    world.villages[0]!.campfire.wood = 10;
    lightCampfire(world, world.villages[0]!);
    setSky(world, 'cold');
    step(world);
    expect(world.villages[0]!.campfire.burning).toBe(false);
  });
});
