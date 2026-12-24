import { describe, expect, it } from 'vitest';
import { chooseActivity, planFor, validActivities } from './activity';
import { FIRE_RADIUS, FIRE_WOOD_CAPACITY, FIRE_WOOD_PER_DAY, FIREWOOD_LOAD, TICKS_PER_DAY } from './constants';
import { cellDistance, cellX, cellZ, isWalkableType } from './grid';
import { reachableFrom } from './pathfinding';
import { step } from './step';
import type { Sky, Villager, World } from './types';
import { startShelter, startWork } from './villager';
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
    v.x = cellX(cell);
    v.z = cellZ(cell);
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
      const { terrain } = createWorld(seed);
      const { cell, spots } = terrain.campfire;
      expect(cell).not.toBe(terrain.plaza);
      expect(isWalkableType(terrain.cells[cell]!)).toBe(false);
      expect(cellDistance(cell, terrain.plaza)).toBeLessThanOrEqual(6);
      expect(spots.length).toBeGreaterThanOrEqual(8);
      const reachable = reachableFrom(terrain.cells, terrain.plaza);
      for (const { door } of [terrain.granary, terrain.mill, ...terrain.tents, ...terrain.plots])
        expect(reachable[door]).toBe(1);
    }
  });

  it('burns its wood in cold spells and storms only, and goes out without any', () => {
    const world = createWorld('riverbend');
    only(world);
    world.campfire.wood = FIRE_WOOD_PER_DAY;
    step(world);
    expect(world.campfire).toMatchObject({ burning: false, wood: FIRE_WOOD_PER_DAY });
    setSky(world, 'cold');
    for (let t = 0; t < TICKS_PER_DAY / 2; t++) step(world);
    expect(world.campfire.burning).toBe(true);
    expect(world.campfire.wood).toBeCloseTo(FIRE_WOOD_PER_DAY / 2, 6);
    setSky(world, 'storm');
    for (let t = 0; t <= TICKS_PER_DAY / 2 + 1; t++) step(world);
    expect(world.campfire.wood).toBe(0);
    expect(world.campfire.burning).toBe(false);
  });

  it('is lit on a clear winter day for someone chilled beside it, until it is warm', () => {
    const world = createWorld('riverbend', { startSeason: 'winter' });
    const v = world.villagers[0]!;
    only(world, v);
    world.sky.nextEventTick = Infinity;
    world.campfire.wood = FIRE_WOOD_CAPACITY;
    const seat = world.terrain.campfire.spots[0]!;
    hold(world, v, seat, 2);
    expect(world.campfire.burning).toBe(false);
    v.warmth = 60;
    hold(world, v, seat, 2);
    expect(world.campfire.burning).toBe(true);
    expect(v.warmth).toBeGreaterThan(60);
  });

  it('keeps those near it warm in a storm, and not those further off', () => {
    const world = createWorld('riverbend');
    const [near, far] = [world.villagers[0]!, world.villagers[1]!];
    only(world, near, far);
    world.campfire.wood = FIRE_WOOD_CAPACITY;
    setSky(world, 'storm');
    near.warmth = 50;
    const farCell = world.terrain.woodcuts.find((c) => cellDistance(c, world.terrain.campfire.cell) > FIRE_RADIUS + 1)!;
    for (let t = 0; t < TICKS_PER_DAY / 4; t++) {
      far.x = cellX(farCell);
      far.z = cellZ(farCell);
      far.task = { kind: 'idle', untilTick: world.tick + 10 };
      far.nextDecisionTick = world.tick + 10;
      hold(world, near, world.terrain.campfire.spots[0]!, 1);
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
    for (let t = 0; t < 4 * TICKS_PER_DAY && world.campfire.brought === 0; t++) {
      v.hunger = 10;
      v.energy = 90;
      v.mind.lastChoice = null;
      step(world);
    }
    expect(world.campfire.brought).toBe(Math.round(FIREWOOD_LOAD * v.traits.strength));
    expect(v.events.some((e) => e.kind === 'delivered' && e.to === 'campfire')).toBe(true);
    // Handling wood is one skill, whatever the wood is for; and it knows now what a trip of its own brings.
    expect(v.skills.building.loads).toBe(1);
    expect(v.mind.beliefs.firewood.brings).toEqual({ mean: world.campfire.brought, count: 1 });
    expect(v.mind.beliefs.brings.building.count).toBe(0);
  });

  it('does not send everyone for the same wood', () => {
    const world = createWorld('riverbend');
    const [v, ...others] = world.villagers as [Villager, ...Villager[]];
    world.campfire.wood = FIRE_WOOD_CAPACITY - 4;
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
    world.campfire.wood = FIRE_WOOD_CAPACITY - 2;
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
      world.campfire.wood = wood;
      world.sky.nextEventTick = 1e9;
      setSky(world, 'clear');
      step(world);
      world.sky.nextEventTick = world.tick;
      hold(world, v, world.terrain.campfire.spots[0]!, 1);
      // Whatever came, wait until it is over and learned from.
      for (let t = 0; t < 6 * TICKS_PER_DAY && (v.mind.spell === null || v.mind.spell.end === null); t++) {
        if (world.sky.kind === 'cold' || world.sky.kind === 'storm') world.campfire.wood = wood;
        hold(world, v, world.terrain.campfire.spots[0]!, 1);
      }
      for (let t = 0; t < TICKS_PER_DAY && v.mind.spell; t++) hold(world, v, world.terrain.campfire.spots[0]!, 1);
      const { withFire, withoutFire } = v.mind.beliefs;
      expect(withFire.cold.count + withFire.storm.count).toBe(wood ? 1 : 0);
      expect(withoutFire.cold.count + withoutFire.storm.count).toBe(wood ? 0 : 1);
    }
  });

  it('gathers tent dwellers round it in a cold spell, awake; in a storm they go inside', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[0]!;
    only(world, v);
    world.campfire.wood = FIRE_WOOD_CAPACITY;
    setSky(world, 'cold');
    step(world);
    startShelter(world, v);
    expect(v.task).toMatchObject({ kind: 'shelter', fire: true });
    expect(world.terrain.campfire.spots).toContain((v.task as { destination: number }).destination);
    setSky(world, 'storm');
    startShelter(world, v);
    expect(v.task).toMatchObject({ kind: 'shelter', fire: false });
  });

  it('can be left out for headless comparisons', () => {
    const world = createWorld('riverbend', { fire: false });
    const v = world.villagers[0]!;
    expect(validActivities(world, v)).not.toContain('gatherWood');
    expect(chooseActivity(world, v).chosen).not.toBe('gatherWood');
    world.campfire.wood = 10;
    setSky(world, 'cold');
    step(world);
    expect(world.campfire.burning).toBe(false);
  });
});
