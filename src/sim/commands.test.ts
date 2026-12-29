import { describe, expect, it } from 'vitest';
import { applyCommand, checkFoodPlacement, placementProblem, replayTo } from './commands';
import { deathOf } from './burial';
import { reachableFrom } from './pathfinding';
import { FOOD_DROP_NOTICE_RADIUS, FOOD_DROP_PORTIONS, TICKS_PER_DAY } from './constants';
import { Cell, cellAt, cellDistance, cellX, cellZ } from './grid';
import { step } from './step';
import { decide, remember, startForaging } from './villager';
import { createWorld } from './world';

function findCell(world: ReturnType<typeof createWorld>, type: number): number {
  return world.terrain.cells.findIndex((c) => c === type);
}

/** The nearest cell to the plaza where food can be dropped (the camp's tents stand right by it). */
function nearPlaza(world: ReturnType<typeof createWorld>): number {
  const plaza = world.villages[0]!.places.plaza;
  const reachable = reachableFrom(world.terrain, plaza);
  const food = world.patches.filter((p) => p.active).map((p) => p.cell);
  let best = -1;
  world.terrain.cells.forEach((_, cell) => {
    if (placementProblem(world.terrain, food, reachable, cell) !== null) return;
    if (best < 0 || cellDistance(world.terrain, cell, plaza) < cellDistance(world.terrain, best, plaza)) best = cell;
  });
  return best;
}

describe('commands', () => {
  it('rejects food on invalid terrain with a reason, and logs nothing', () => {
    const world = createWorld('riverbend');
    expect(checkFoodPlacement(world, findCell(world, Cell.Water))).toBe('water');
    expect(checkFoodPlacement(world, findCell(world, Cell.Building))).toBe('building');
    expect(checkFoodPlacement(world, world.terrain.bridge[0]!)).toBe('bridge');
    expect(checkFoodPlacement(world, -1)).toBe('outOfBounds');
    expect(applyCommand(world, { type: 'placeFood', cell: findCell(world, Cell.Water) })).toEqual({
      ok: false,
      problem: 'water',
    });
    expect(world.commandLog).toHaveLength(0);
  });

  it('drops 12 portions that nearby villagers notice at once', () => {
    const world = createWorld('riverbend');
    for (let t = 0; t < 30; t++) step(world);
    const cell = nearPlaza(world);
    expect(applyCommand(world, { type: 'placeFood', cell })).toEqual({ ok: true });
    const drop = world.patches.at(-1)!;
    expect(drop).toMatchObject({ kind: 'drop', portions: FOOD_DROP_PORTIONS, cell });
    const near = world.villagers.filter(
      (v) => v.alive && cellDistance(world.terrain, cellAt(world.terrain, v.x, v.z), cell) <= FOOD_DROP_NOTICE_RADIUS,
    );
    expect(near.length).toBeGreaterThan(0);
    for (const v of near) {
      expect(v.memory.some((m) => m.patchId === drop.id)).toBe(true);
      expect(v.events.at(-1)?.kind).toBe('noticedDrop');
    }
    expect(world.commandLog).toEqual([{ tick: 30, command: { type: 'placeFood', cell } }]);
  });

  it('sends hungry villagers near a drop to it', () => {
    const world = createWorld('riverbend');
    const cell = nearPlaza(world);
    for (const v of world.villagers) v.hunger = 70;
    applyCommand(world, { type: 'placeFood', cell });
    const drop = world.patches.at(-1)!;
    for (let t = 0; t < TICKS_PER_DAY; t++) step(world);
    expect(drop.portions).toBeLessThan(FOOD_DROP_PORTIONS);
  });

  it('leaves it to each villager whether to go to a drop, which starts out worth nothing to it', () => {
    const world = createWorld('riverbend', { learner: 'table' });
    applyCommand(world, { type: 'placeFood', cell: nearPlaza(world) });
    const drop = world.patches.at(-1)!;
    const v = world.villagers.find((x) => x.memory.some((m) => m.patchId === drop.id))!;
    v.hunger = 70;
    expect(v.learning.values.high.drop).toBe(0);
    // Its own choice, not one of its random tries.
    const goesFor = (amber: number, value: number) => {
      Object.assign(v.learning.values.high, { amber, violet: -5, explore: -5, drop: value });
      do startForaging(world, v);
      while (v.learning.lastDecision!.random);
      expect(v.learning.lastDecision!.valid).toEqual(expect.arrayContaining(['amber', 'drop']));
      return v.learning.lastDecision!.action;
    };
    expect(goesFor(5, 0)).toBe('amber');
    expect(goesFor(-3, 0)).toBe('drop');
    expect(goesFor(5, 8)).toBe('drop');
    expect(v.task).toMatchObject({ kind: 'forage', patchId: drop.id });
  });

  it('makes whoever is on the way to food choose again, not go', () => {
    const world = createWorld('riverbend', { learner: 'table' });
    const v = world.villagers.find((x) => x.memory.length > 0)!;
    v.hunger = 88;
    Object.assign(v.learning.values.high, { amber: 5, violet: 5, explore: -5 });
    const chooses = () => {
      decide(world, v);
      return v.learning.lastDecision!;
    };
    let before = chooses();
    while (before.random) {
      startForaging(world, v);
      before = v.learning.lastDecision!;
    }
    expect(before.valid).not.toContain('drop');
    applyCommand(world, { type: 'placeFood', cell: nearPlaza(world) });
    const drop = world.patches.at(-1)!;
    remember(world, v, drop);
    let after = chooses();
    expect(after).not.toBe(before);
    expect(after.valid).toContain('drop');
    while (after.random) {
      startForaging(world, v);
      after = v.learning.lastDecision!;
    }
    // It keeps to the berries it expects more of, and doesn't ask itself again.
    expect(v.task.kind === 'forage' && v.task.patchId !== drop.id).toBe(true);
    expect(chooses()).toBe(after);
  });

  it('replays a command log to an identical world', () => {
    const live = createWorld('alpha');
    for (let t = 0; t < 200; t++) step(live);
    applyCommand(live, { type: 'setWeather', weather: 'drought' });
    for (let t = 0; t < 150; t++) step(live);
    applyCommand(live, { type: 'placeFood', cell: nearPlaza(live) });
    for (let t = 0; t < 300; t++) step(live);

    const replayed = createWorld('alpha');
    replayTo(replayed, live.commandLog, live.tick, step);
    expect(replayed).toEqual(live);
  });
});

describe('needs and death', () => {
  it('starves a villager with no food, records the cause, and stops them acting', () => {
    // Without burials, or a neighbour carries the body off (burial.test.ts).
    const world = createWorld('riverbend', { burial: false });
    for (const p of world.patches) {
      p.portions = 0;
      p.active = false;
    }
    const v = world.villagers[7]!;
    v.hunger = 100;
    v.health = 3;
    for (let t = 0; t < TICKS_PER_DAY && v.alive; t++) step(world);
    expect(v.alive).toBe(false);
    expect(deathOf(world, v.id)?.cause).toBe('starvation');
    const [x, z] = [v.x, v.z];
    for (let t = 0; t < 100; t++) step(world);
    expect([v.x, v.z]).toEqual([x, z]);
    expect(v.task.kind).toBe('dead');
  });

  it('keeps needs within 0–100', () => {
    const world = createWorld('gamma');
    for (let t = 0; t < 20 * TICKS_PER_DAY; t++) step(world);
    for (const v of world.villagers) {
      for (const need of [v.hunger, v.energy, v.health]) {
        expect(need).toBeGreaterThanOrEqual(0);
        expect(need).toBeLessThanOrEqual(100);
      }
    }
  });

  it('moves foraging villagers to food that is actually there', () => {
    const world = createWorld('beta');
    for (let t = 0; t < 5 * TICKS_PER_DAY; t++) {
      step(world);
      for (const v of world.villagers) {
        if (v.task.kind === 'eat') {
          const patch = world.patches[v.task.patchId]!;
          expect(cellDistance(world.terrain, cellAt(world.terrain, v.x, v.z), patch.cell)).toBe(0);
          expect([cellX(world.terrain, patch.cell), cellZ(world.terrain, patch.cell)]).toEqual([v.x, v.z]);
        }
      }
    }
  });
});
