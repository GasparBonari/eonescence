import { describe, expect, it } from 'vitest';
import { FAILED_TRIP_PENALTY, LEARNING_RATE, SEARCH_TICKS, TICKS_PER_DAY } from './constants';
import { hardyColour, runDays, setUpEqualAccess } from './experiments';
import { Cell, cellDistance, cellI, cellIndex, cellJ, cellX, cellZ, inBounds } from './grid';
import { beginChoice, chooseAction, choiceReward, hungerCost, networkValues, resolveChoice } from './learning';
import { step } from './step';
import type { BerryColour, FoodPatch, Villager, World } from './types';
import { validActions } from './villager';
import { createWorld, type WorldOptions } from './world';

/**
 * A world where only villager `id` is active, ready to decide. Uses the value
 * table, whose numbers these tests set and check directly (network.test.ts covers the network).
 */
function soloWorld(seed = 'riverbend', id = 3, options: WorldOptions = {}): { world: World; v: Villager } {
  const world = createWorld(seed, { learner: 'table', land: 'part', ...options });
  for (const other of world.villagers) if (other.id !== id) other.alive = false;
  const v = world.villagers[id]!;
  v.task = { kind: 'idle', untilTick: 0 };
  v.nextDecisionTick = 0;
  v.energy = 100;
  return { world, v };
}

function placeAt(world: World, v: Villager, cell: number): void {
  v.x = cellX(world.terrain, cell);
  v.z = cellZ(world.terrain, cell);
}

/** Remember only the given patches, as freshly seen. */
function knowOnly(world: World, v: Villager, patches: FoodPatch[]): void {
  v.memory = patches.map((p) => ({ patchId: p.id, portionsSeen: p.portions, tickSeen: world.tick }));
}

function firstOf(world: World, colour: BerryColour): FoodPatch {
  return world.patches.find((p) => p.kind === colour)!;
}

/** Steps until `done` or the tick limit. */
function stepUntil(world: World, done: () => boolean, maxTicks = 20 * TICKS_PER_DAY): void {
  for (let t = 0; t < maxTicks && !done(); t++) step(world);
}

describe('learning', () => {
  it('computes reward from needs: hunger cost removed − health lost, −1 for a failed trip', () => {
    // 0.2 a point of hunger...
    expect(choiceReward(40, 5, 0, false)).toBeCloseTo(7);
    expect(choiceReward(30, 5, 8, false)).toBeCloseTo(-3);
    expect(choiceReward(40, 40, 0, true)).toBeCloseTo(-FAILED_TRIP_PENALTY);
    // ...and 0.8 more for each point above 50, where health stops recovering.
    expect(hungerCost(80)).toBeCloseTo(40);
    expect(choiceReward(80, 45, 0, false)).toBeCloseTo(31);
    expect(choiceReward(60, 65, 10, true)).toBeCloseTo(-16);
  });

  it('masks berry colours the villager knows no site for, and always allows explore', () => {
    const { world, v } = soloWorld();
    const amber = firstOf(world, 'amber');
    const violet = firstOf(world, 'violet');
    knowOnly(world, v, []);
    expect(validActions(world, v)).toEqual(['explore']);
    knowOnly(world, v, [amber]);
    expect(validActions(world, v)).toEqual(['amber', 'explore']);
    knowOnly(world, v, [amber, violet]);
    expect(validActions(world, v)).toEqual(['amber', 'violet', 'explore']);
    // A site just seen empty is not worth a trip, so its colour is masked.
    v.memory[0]!.portionsSeen = 0;
    expect(validActions(world, v)).toEqual(['violet', 'explore']);
  });

  it('never chooses a masked action, and otherwise takes the highest value except on random tries', () => {
    const { world, v } = soloWorld();
    v.learning.values.low = { amber: 5, violet: 50, explore: -1, granary: 0, drop: 0, fish: 0 };
    v.hunger = 30;
    const picks = { amber: 0, violet: 0, explore: 0, granary: 0, drop: 0, fish: 0 };
    let random = 0;
    for (let k = 0; k < 2000; k++) {
      const d = chooseAction(world, v, ['amber', 'explore'], [], []);
      picks[d.action] += 1;
      if (d.random) random += 1;
    }
    expect(picks.violet).toBe(0);
    expect(random / 2000).toBeGreaterThan(0.07);
    expect(random / 2000).toBeLessThan(0.13);
    expect(picks.amber / 2000).toBeGreaterThan(0.9);
  });

  it('under the random policy ignores values and picks uniformly among valid actions', () => {
    const { world, v } = soloWorld('riverbend', 3, { policy: 'random' });
    v.learning.values.low = { amber: 100, violet: 0, explore: -100, granary: 0, drop: 0, fish: 0 };
    v.hunger = 30;
    let amber = 0;
    for (let k = 0; k < 2000; k++)
      if (chooseAction(world, v, ['amber', 'explore'], [], []).action === 'amber') amber += 1;
    expect(amber / 2000).toBeGreaterThan(0.45);
    expect(amber / 2000).toBeLessThan(0.55);
  });

  it('applies one update per meal, however many portions it took', () => {
    const { world, v } = soloWorld();
    const berry = hardyColour(world) === 'amber' ? 'violet' : 'amber';
    const bush = firstOf(world, berry);
    bush.portions = bush.capacity;
    placeAt(world, v, bush.cell);
    knowOnly(world, v, [bush]);
    v.hunger = 80;
    v.learning.values.low = { amber: 0, violet: 0, explore: -5, granary: 0, drop: 0, fish: 0 };
    v.learning.values.high = { amber: 0, violet: 0, explore: -5, granary: 0, drop: 0, fish: 0 };
    stepUntil(world, () => v.learning.updates.length > 0);
    // Let it stand by the bush for a while: no further reward without a new choice.
    for (let t = 0; t < 30; t++) step(world);
    const meals = v.learning.updates.filter((u) => u.action === berry);
    expect(meals).toHaveLength(1);
    const u = meals[0]!;
    expect(u.outcome).toBe('ate');
    expect(u.portions).toBeGreaterThan(1);
    expect(u.reward).toBeCloseTo(choiceReward(u.startHunger, u.startHunger - u.hungerReduced, u.healthLost, false));
    expect(u.after).toBeCloseTo(u.before + LEARNING_RATE * v.traits.intelligence * (u.reward - u.before));
    expect(v.learning.values.high[berry]).toBeCloseTo(u.after);
    expect(v.learning.tries.high[berry]).toBe(1);
  });

  it('counts a trip to food that turns out to be gone as a failed trip', () => {
    const { world, v } = soloWorld();
    const amber = [...world.patches]
      .filter((p) => p.kind === 'amber')
      .sort(
        (a, b) =>
          cellDistance(world.terrain, b.cell, world.villages[0]!.places.plaza) -
          cellDistance(world.terrain, a.cell, world.villages[0]!.places.plaza),
      )[0]!;
    placeAt(world, v, world.villages[0]!.places.plaza);
    knowOnly(world, v, [amber]); // remembered full...
    amber.portions = 0; // ...but eaten meanwhile, and it won't regrow in time
    (amber as { capacity: number }).capacity = 0;
    v.hunger = 50;
    v.learning.values.low = { amber: 1, violet: 0, explore: -5, granary: 0, drop: 0, fish: 0 };
    stepUntil(world, () => v.learning.updates.length > 0);
    const u = v.learning.updates[0]!;
    expect(u.action).toBe('amber');
    expect(u.outcome).toBe('failed');
    expect(u.startHunger).toBeGreaterThanOrEqual(50);
    expect(u.reward).toBeCloseTo(choiceReward(u.startHunger, u.startHunger - u.hungerReduced, 0, true));
    // Above 50 hunger the extra hunger costs more than 0.2 a point.
    expect(u.reward).toBeLessThan(0.2 * u.hungerReduced - FAILED_TRIP_PENALTY);
    expect(u.hungerReduced).toBeLessThan(0); // walking made it hungrier
  });

  it('judges a failed trip by the best it can still do, too', () => {
    const { world, v } = soloWorld();
    const bush = firstOf(world, 'amber');
    for (const p of world.patches) p.active = p === bush;
    knowOnly(world, v, [bush]); // remembered full, but bare
    bush.portions = 0;
    (bush as { capacity: number }).capacity = 0;
    v.hunger = 50;
    const values = { amber: 1, violet: 0, explore: -5, granary: 0, drop: 0, fish: 0 };
    v.learning.values = { low: { ...values }, high: { ...values } };
    stepUntil(world, () => v.learning.updates.length > 0);
    // It sees that the bush is bare, so all it can still do is search.
    const u = v.learning.updates[0]!;
    expect(u).toMatchObject({ action: 'amber', outcome: 'failed', before: 1, ahead: -5 });
    expect(u.reward).toBeCloseTo(choiceReward(u.startHunger, u.startHunger - u.hungerReduced, 0, true));
    expect(u.after).toBeCloseTo(1 + LEARNING_RATE * v.traits.intelligence * (u.reward - 5 - 1));
  });

  it('comes to value a trip that always fails below what it puts off, unless judged by itself', () => {
    const settled = (aftermath: boolean) => {
      const { world, v } = soloWorld('riverbend', 3, { aftermath });
      const valid = ['amber', 'violet', 'explore'] as const;
      v.hunger = 40;
      // Violet berries make it ill: worth −3 to it. Amber bushes are always bare.
      v.learning.values.low = { amber: 0, violet: -3, explore: -9, granary: 0, drop: 0, fish: 0 };
      for (let k = 0; k < 60; k++) {
        beginChoice(v, { ...chooseAction(world, v, valid, [], []), band: 'low', action: 'amber' });
        resolveChoice(world, v, 'failed', { valid, senses: [], band: 'low' });
      }
      return v.learning.values.low;
    };
    expect(settled(true).amber).toBeLessThan(settled(true).violet);
    // By itself a walk for nothing costs a point, however many follow each other.
    expect(settled(false).amber).toBeCloseTo(-FAILED_TRIP_PENALTY);
  });

  it('forgets an unreachable site and records the trip as failed', () => {
    const { world, v } = soloWorld();
    const violet = firstOf(world, 'violet');
    // The only bush there is, or it might see another on the way.
    for (const p of world.patches) p.active = p === violet;
    // Wall the patch in with rocks.
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++) {
        const i = cellI(world.terrain, violet.cell) + di;
        const j = cellJ(world.terrain, violet.cell) + dj;
        if ((di || dj) && inBounds(world.terrain, i, j))
          world.terrain.cells[cellIndex(world.terrain, i, j)] = Cell.Rock;
      }
    knowOnly(world, v, [violet]);
    v.hunger = 50;
    v.learning.values.low = { amber: 0, violet: 3, explore: -5, granary: 0, drop: 0, fish: 0 };
    stepUntil(world, () => v.learning.updates.length > 0, 10);
    const u = v.learning.updates[0]!;
    expect(u.action).toBe('violet');
    expect(u.outcome).toBe('failed');
    expect(v.memory.some((m) => m.patchId === violet.id)).toBe(false);
    expect(v.events.some((e) => e.kind === 'unreachable')).toBe(true);
  });

  it('resolves the choice in progress on death with the health lost so far, then stops learning', () => {
    const { world, v } = soloWorld();
    const far = [...world.patches].sort(
      (a, b) => Math.abs(cellX(world.terrain, b.cell) - v.x) - Math.abs(cellX(world.terrain, a.cell) - v.x),
    )[0]!;
    knowOnly(world, v, [far]);
    v.hunger = 100;
    v.health = 3;
    v.learning.values.high = { amber: 2, violet: 2, explore: -5, granary: 0, drop: 0, fish: 0 };
    stepUntil(world, () => !v.alive);
    expect(v.alive).toBe(false);
    const u = v.learning.updates.at(-1)!;
    expect(u.outcome).toBe('died');
    // Health lost after the choice was made (it was already starving when it chose).
    expect(u.healthLost).toBeGreaterThan(2);
    expect(u.healthLost).toBeLessThanOrEqual(3);
    expect(u.reward).toBeCloseTo(-u.healthLost);
    const decisions = v.learning.decisions;
    for (let t = 0; t < 60; t++) step(world);
    expect(v.learning.decisions).toBe(decisions);
  });

  it('gives up a search after a day as a failed trip, and learns nothing from a forced search', () => {
    const { world, v } = soloWorld();
    for (const p of world.patches) p.active = false; // nothing to find
    const amber = world.patches.find((p) => p.kind === 'amber')!;
    v.hunger = 50;

    // Forced: nothing known, so searching was the only option.
    knowOnly(world, v, []);
    stepUntil(world, () => v.learning.decisions > 0);
    expect(v.learning.lastDecision?.valid).toEqual(['explore']);
    stepUntil(world, () => v.learning.pending === null, SEARCH_TICKS + 20);
    expect(v.learning.updates).toHaveLength(0);

    // A real choice: it knew of amber (remembered with food) but chose to search.
    amber.active = true;
    amber.portions = 0;
    (amber as { capacity: number }).capacity = 0;
    knowOnly(world, v, [{ ...amber, portions: 5 }]);
    v.task = { kind: 'idle', untilTick: world.tick };
    v.nextDecisionTick = world.tick;
    v.learning.pending = null;
    const decision = chooseAction(world, v, ['amber', 'explore'], [], ['amber']);
    decision.action = 'explore';
    beginChoice(v, decision);
    v.task = { kind: 'explore', destination: 0, giveUpTick: world.tick + SEARCH_TICKS };
    v.path = [];
    v.nextDecisionTick = world.tick;
    // It has just chosen to look for food, and keeps at it.
    v.mind.current = 'eat';
    v.mind.lastChoice = { tick: world.tick, values: {}, chosen: 'eat', reason: 'learned' };
    v.mind.skySeen = world.sky.kind;
    world.sky.nextEventTick = Number.MAX_SAFE_INTEGER;
    stepUntil(world, () => v.learning.updates.length > 0, SEARCH_TICKS + 20);
    const u = v.learning.updates[0]!;
    expect(u.action).toBe('explore');
    expect(u.outcome).toBe('failed');
    expect(u.reward).toBeLessThan(-FAILED_TRIP_PENALTY);
  });

  it('continues a choice identically after save and load mid-trip', () => {
    const world = createWorld('alpha');
    stepUntil(world, () => world.villagers.some((v) => v.learning.pending && v.path.length > v.pathIndex + 3));
    const saved = structuredClone(world);
    expect(saved.villagers.some((v) => v.learning.pending)).toBe(true);
    for (let t = 0; t < 2 * TICKS_PER_DAY; t++) {
      step(world);
      step(saved);
    }
    expect(saved).toEqual(world);
  });

  // Four 24-day villages: slow enough to pass the default 5 s limit on a busy machine.
  it('cuts harmful choices relative to random choice in the controlled test', () => {
    const late = { learning: [0, 0], random: [0, 0] };
    const values = { hardy: 0, nourishing: 0, n: 0 };
    for (const seed of ['test-a', 'test-b']) {
      for (const policy of ['learning', 'random'] as const) {
        const world = createWorld(seed, { policy });
        setUpEqualAccess(world);
        const hardy = hardyColour(world);
        runDays(world, 24, (c) => {
          if (c.tick < 14 * TICKS_PER_DAY || c.valid.length < 3) return;
          late[policy][1]! += 1;
          if (c.action === hardy) late[policy][0]! += 1;
        });
        if (policy !== 'learning') continue;
        // The network's values at each villager's last choice, for those who have eaten the hardy berry.
        for (const v of world.villagers) {
          const d = v.learning.lastDecision;
          if (!d || v.learning.tries.low[hardy] + v.learning.tries.high[hardy] === 0) continue;
          const now = networkValues(v.learning, d.senses);
          values.hardy += now[hardy];
          values.nourishing += now[hardy === 'amber' ? 'violet' : 'amber'];
          values.n += 1;
        }
      }
    }
    const rate = (r: number[]) => r[0]! / r[1]!;
    expect(late.learning[1]).toBeGreaterThan(100);
    expect(rate(late.learning)).toBeLessThan(rate(late.random) / 2);
    expect(values.hardy / values.n).toBeLessThan(values.nourishing / values.n);
  });
});
