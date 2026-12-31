import { describe, expect, it } from 'vitest';
import {
  ILLNESS_FELT_COST,
  LEARNING_RATE,
  SOCIAL_LEARNING_RATE,
  SOCIAL_NOTICE_RADIUS,
  TICKS_PER_DAY,
} from './constants';
import { hardyColour, runDays, setUpEqualAccess } from './experiments';
import { cellAt, cellI, cellIndex, cellJ, cellX, cellZ } from './grid';
import { beginChoice, choiceReward, noteHealthLost, noteMeal, resolveChoice } from './learning';
import { step } from './step';
import type { BerryColour, ForageAction, FoodKind, Villager, World } from './types';
import { createWorld, type WorldOptions } from './world';

function placeAt(world: World, v: Villager, cell: number): void {
  v.x = cellX(world.terrain, cell);
  v.z = cellZ(world.terrain, cell);
}

/** Villager 3 eats; 4 stands close by, 5 just outside the notice radius. Everyone else is gone. */
function scene(options: WorldOptions = {}) {
  const world = createWorld('riverbend', { learner: 'table', ...options });
  const [eater, near, far] = [3, 4, 5].map((id) => world.villagers[id]!) as [Villager, Villager, Villager];
  for (const v of world.villagers) if (![3, 4, 5].includes(v.id)) v.alive = false;
  const here = cellAt(world.terrain, eater.x, eater.z);
  const i = cellI(world.terrain, here);
  const j = cellJ(world.terrain, here);
  placeAt(world, near, cellIndex(world.terrain, i, j + 2));
  // Just outside the radius, on whichever side stays on the map.
  const farI =
    i + SOCIAL_NOTICE_RADIUS + 1 < world.terrain.size ? i + SOCIAL_NOTICE_RADIUS + 1 : i - SOCIAL_NOTICE_RADIUS - 1;
  placeAt(world, far, cellIndex(world.terrain, farI, j));
  for (const v of [near, far]) v.task = { kind: 'idle', untilTick: 0 };
  return { world, eater, near, far, hardy: hardyColour(world) };
}

/** The eater chooses `action`, eats `portions` of `food` catching `sickness` points of illness each, then the meal ends. */
function meal(
  world: World,
  eater: Villager,
  food: FoodKind,
  {
    action = food as ForageAction,
    portions = 2,
    sickness = 20,
    starvation = 0,
    valid = ['amber', 'violet', 'explore'] as ForageAction[],
  } = {},
) {
  eater.hunger = 50;
  beginChoice(eater, {
    tick: world.tick,
    band: 'low',
    hunger: 50,
    valid,
    expected: [],
    values: { amber: 0, violet: 0, explore: 0, granary: 0, drop: 0, fish: 0 },
    senses: [],
    parts: null,
    action,
    random: false,
  });
  noteHealthLost(eater, starvation);
  for (let k = 0; k < portions; k++) {
    eater.hunger -= 10;
    noteMeal(eater, food, sickness);
  }
  return resolveChoice(world, eater, 'ate');
}

/** The villager chooses `action` and finds nothing. All it could do then is search. */
function failedTrip(world: World, v: Villager, action: ForageAction) {
  v.hunger = 40;
  beginChoice(v, {
    tick: world.tick,
    band: 'low',
    hunger: 40,
    valid: ['amber', 'violet', 'explore'],
    expected: [],
    values: { amber: 0, violet: 0, explore: 0, granary: 0, drop: 0, fish: 0 },
    senses: [],
    parts: null,
    action,
    random: false,
  });
  v.hunger = 42;
  return resolveChoice(world, v, 'failed', { valid: ['explore'], senses: [], band: 'low' })!;
}

describe('social learning', () => {
  it('learns what grain and a food drop are worth from seeing neighbours eat them', () => {
    for (const [food, action] of [
      ['grain', 'granary'],
      ['drop', 'drop'],
    ] as const) {
      const { world, eater, near, far } = scene();
      meal(world, eater, food, { action, sickness: 0 });
      expect(near.learning.values.low[action], food).toBeGreaterThan(0);
      expect(near.learning.seen.low[action], food).toBe(1);
      expect(far.learning.values.low[action], food).toBe(0);
      expect(near.events.some((e) => e.kind === 'sawIll')).toBe(false);
    }
  });

  it('learns from a neighbour’s failed trip in sight, by its own idea of what lies ahead', () => {
    const { world, eater, near, far, hardy } = scene();
    eater.learning.values.low.explore = -8;
    near.learning.values.low.explore = -2;
    const own = failedTrip(world, eater, hardy);
    expect(own).toMatchObject({ outcome: 'failed', ahead: -8 });
    expect(own.reward).toBeCloseTo(choiceReward(40, 42, 0, true));
    // Not by what the neighbour expects, which nobody can see.
    expect(near.learning.values.low[hardy]).toBeCloseTo(
      SOCIAL_LEARNING_RATE * near.traits.intelligence * (own.reward - 2),
    );
    expect(near.learning.lastSeen).toMatchObject({ neighbourId: eater.id, outcome: 'failed', ahead: -2 });
    // It saw a trip fail, not a meal.
    expect(near.learning.seenFailed[hardy]).toBe(1);
    expect(near.learning.seen.low[hardy]).toBe(0);
    expect(far.learning.values.low[hardy]).toBe(0);
    expect(far.learning.seenFailed[hardy]).toBe(0);
  });

  it('learns what searching brings from neighbours’ searches in sight, those that fail and those that turn up food', () => {
    const { world, eater, near, far, hardy } = scene();
    failedTrip(world, eater, 'explore');
    expect(near.learning.values.low.explore).toBeLessThan(0);
    expect(near.learning.seenFailed.explore).toBe(1);
    const before = near.learning.values.low.explore;
    const own = meal(world, eater, hardy, { action: 'explore', sickness: 0 })!;
    expect(near.learning.values.low.explore).toBeCloseTo(
      before + SOCIAL_LEARNING_RATE * near.traits.intelligence * (own.reward - before),
    );
    expect(near.learning.seen.low.explore).toBe(1);
    // The berries it saw eaten teach it about the berry too, as before.
    expect(near.learning.seen.low[hardy]).toBe(1);
    expect(far.learning.values.low.explore).toBe(0);
  });

  it('learns from seeing a neighbour find the granary empty', () => {
    const { world, eater, near, far } = scene();
    failedTrip(world, eater, 'granary');
    expect(near.learning.values.low.granary).toBeLessThan(0);
    expect(near.learning.seenFailed.granary).toBe(1);
    expect(far.learning.seenFailed.granary).toBe(0);
  });

  it('nobody learns from a neighbour’s failed trip with that switched off for a comparison', () => {
    const { world, eater, near, hardy } = scene({ aftermath: false });
    expect(failedTrip(world, eater, hardy).ahead).toBeNull();
    expect(near.learning.seenFailed[hardy]).toBe(0);
    expect(near.learning.values.low[hardy]).toBe(0);
  });

  it('moves a nearby, awake villager’s value for that berry at half the rate, once per meal', () => {
    const { world, eater, near, far, hardy } = scene();
    const own = meal(world, eater, hardy, { portions: 3 });
    const reward = choiceReward(50, 20, 60 * ILLNESS_FELT_COST, false);
    expect(own?.reward).toBeCloseTo(reward);
    expect(eater.learning.values.low[hardy]).toBeCloseTo(LEARNING_RATE * eater.traits.intelligence * reward);

    expect(near.learning.values.low[hardy]).toBeCloseTo(SOCIAL_LEARNING_RATE * near.traits.intelligence * reward);
    expect(near.learning.seen.low[hardy]).toBe(1);
    expect(near.learning.tries.low[hardy]).toBe(0);
    expect(near.learning.lastSeen).toMatchObject({ source: 'neighbour', neighbourId: eater.id, action: hardy });
    // A neighbour's meal never crowds out the villager's own recent updates.
    expect(near.learning.updates).toEqual([]);
    expect(near.events.at(-1)).toMatchObject({ kind: 'sawIll', neighbourId: eater.id, food: hardy });

    expect(far.learning.values.low[hardy]).toBe(0);
    expect(far.learning.seen.low[hardy]).toBe(0);
  });

  it('is on by default, and off only for the random baseline or a headless comparison', () => {
    expect(createWorld('riverbend').socialLearning).toBe(true);
    expect(createWorld('riverbend', { challenge: 'longDry' }).socialLearning).toBe(true);
    for (const options of [{ policy: 'random' as const }, { socialLearning: false }]) {
      const { world, eater, near, hardy } = scene(options);
      meal(world, eater, hardy);
      expect(near.learning.values.low[hardy]).toBe(0);
      expect(near.events.some((e) => e.kind === 'sawIll')).toBe(false);
    }
  });

  it('ignores villagers asleep, dead, or the eater itself', () => {
    const { world, eater, near, hardy } = scene();
    near.task = { kind: 'rest', destination: cellAt(world.terrain, near.x, near.z), resting: true };
    meal(world, eater, hardy);
    expect(near.learning.seen.low[hardy]).toBe(0);
    near.task = { kind: 'idle', untilTick: 0 };
    near.alive = false;
    meal(world, eater, hardy);
    expect(near.learning.seen.low[hardy]).toBe(0);
    expect(eater.learning.seen.low[hardy]).toBe(0);
  });

  it('learns from a good meal too, but only records illness as an event', () => {
    const { world, eater, near, hardy } = scene();
    const safe: BerryColour = hardy === 'amber' ? 'violet' : 'amber';
    // A starving villager eating safe food: health is lost, but not to the food.
    const own = meal(world, eater, safe, { sickness: 0, starvation: 5 });
    expect(own?.healthLost).toBe(5);
    expect(own?.sickness).toBe(0);
    expect(near.learning.seen.low[safe]).toBe(1);
    expect(near.learning.values.low[safe]).toBeCloseTo(
      SOCIAL_LEARNING_RATE * near.traits.intelligence * (own?.reward ?? NaN),
    );
    expect(near.learning.lastSeen).toMatchObject({ action: safe, sickness: 0 });
    expect(near.events.some((e) => e.kind === 'sawIll')).toBe(false);
  });

  it('learns about the berry eaten even when the eater was exploring, or had no choice', () => {
    const { world, eater, near, hardy } = scene();
    meal(world, eater, hardy, { action: 'explore' });
    expect(near.learning.seen.low[hardy]).toBe(1);
    expect(near.learning.seen.low.explore).toBe(1);
    // A forced search isn't learned from by the eater, but neighbours still saw it fall ill.
    const forced = meal(world, eater, hardy, { action: 'explore', valid: ['explore'] });
    expect(forced).toBeNull();
    expect(near.learning.seen.low[hardy]).toBe(2);
  });

  it('happens in a running village, deterministically, and survives a save mid-run', () => {
    const run = () => {
      const world = createWorld('social-1');
      setUpEqualAccess(world);
      runDays(world, 4);
      return world;
    };
    const a = run();
    const seen = a.villagers.reduce((n, v) => n + (v.learning.lastSeen ? 1 : 0), 0);
    expect(seen).toBeGreaterThan(0);
    expect(JSON.stringify(run())).toBe(JSON.stringify(a));

    const saved = structuredClone(a);
    for (let t = 0; t < 2 * TICKS_PER_DAY; t++) {
      step(a);
      step(saved);
    }
    expect(JSON.stringify(saved)).toBe(JSON.stringify(a));
  });
});
