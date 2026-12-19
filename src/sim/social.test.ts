import { describe, expect, it } from 'vitest';
import { GRID_SIZE, LEARNING_RATE, SOCIAL_LEARNING_RATE, SOCIAL_NOTICE_RADIUS, TICKS_PER_DAY } from './constants';
import { applyCommand } from './commands';
import { hardyColour, runDays, setUpEqualAccess } from './experiments';
import { cellAt, cellI, cellIndex, cellJ, cellX, cellZ } from './grid';
import { beginChoice, choiceReward, noteHealthLost, noteMeal, resolveChoice } from './learning';
import { step } from './step';
import type { BerryColour, ForageAction, Villager, World } from './types';
import { createWorld, type WorldOptions } from './world';

function placeAt(v: Villager, cell: number): void {
  v.x = cellX(cell);
  v.z = cellZ(cell);
}

/** Villager 3 eats; 4 stands close by, 5 just outside the notice radius. Everyone else is gone. */
function scene(options: WorldOptions = { socialLearning: true }) {
  const world = createWorld('riverbend', options);
  const [eater, near, far] = [3, 4, 5].map((id) => world.villagers[id]!) as [Villager, Villager, Villager];
  for (const v of world.villagers) if (![3, 4, 5].includes(v.id)) v.alive = false;
  const here = cellAt(eater.x, eater.z);
  const i = cellI(here);
  const j = cellJ(here);
  placeAt(near, cellIndex(i, j + 2));
  // Just outside the radius, on whichever side stays on the map.
  const farI = i + SOCIAL_NOTICE_RADIUS + 1 < GRID_SIZE ? i + SOCIAL_NOTICE_RADIUS + 1 : i - SOCIAL_NOTICE_RADIUS - 1;
  placeAt(far, cellIndex(farI, j));
  for (const v of [near, far]) v.task = { kind: 'idle', untilTick: 0 };
  return { world, eater, near, far, hardy: hardyColour(world) };
}

/** The eater chooses `action`, eats `portions` of `food` losing `sickness` health each, then the meal ends. */
function meal(
  world: World,
  eater: Villager,
  food: BerryColour,
  {
    action = food as ForageAction,
    portions = 2,
    sickness = 8,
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
    values: { amber: 0, violet: 0, explore: 0 },
    action,
    random: false,
  });
  noteHealthLost(eater, starvation);
  for (let k = 0; k < portions; k++) {
    eater.hunger -= 10;
    noteHealthLost(eater, sickness);
    noteMeal(eater, food, sickness);
  }
  return resolveChoice(world, eater, 'ate');
}

describe('social learning', () => {
  it('moves a nearby, awake villager’s value for that berry at half the rate, once per meal', () => {
    const { world, eater, near, far, hardy } = scene();
    const own = meal(world, eater, hardy, { portions: 3 });
    const reward = choiceReward(30, 24, false);
    expect(own?.reward).toBeCloseTo(reward);
    expect(eater.learning.values.low[hardy]).toBeCloseTo(LEARNING_RATE * reward);

    expect(near.learning.values.low[hardy]).toBeCloseTo(SOCIAL_LEARNING_RATE * reward);
    expect(near.learning.seen.low[hardy]).toBe(1);
    expect(near.learning.tries.low[hardy]).toBe(0);
    expect(near.learning.updates.at(-1)).toMatchObject({ source: 'neighbour', neighbourId: eater.id, action: hardy });
    expect(near.events.at(-1)).toMatchObject({ kind: 'sawIll', neighbourId: eater.id, food: hardy });

    expect(far.learning.values.low[hardy]).toBe(0);
    expect(far.learning.seen.low[hardy]).toBe(0);
  });

  it('is off by default, and never applies to the random baseline', () => {
    for (const options of [{}, { socialLearning: true, policy: 'random' as const }]) {
      const { world, eater, near, hardy } = scene(options);
      meal(world, eater, hardy);
      expect(near.learning.values.low[hardy]).toBe(0);
      expect(near.events.some((e) => e.kind === 'sawIll')).toBe(false);
    }
  });

  it('ignores villagers asleep, dead, or the eater itself', () => {
    const { world, eater, near, hardy } = scene();
    near.task = { kind: 'rest', destination: cellAt(near.x, near.z), resting: true };
    meal(world, eater, hardy);
    expect(near.learning.seen.low[hardy]).toBe(0);
    near.task = { kind: 'idle', untilTick: 0 };
    near.alive = false;
    meal(world, eater, hardy);
    expect(near.learning.seen.low[hardy]).toBe(0);
    expect(eater.learning.seen.low[hardy]).toBe(0);
  });

  it('only reacts to illness from the food, not to a starving villager eating safe food', () => {
    const { world, eater, near, hardy } = scene();
    const safe: BerryColour = hardy === 'amber' ? 'violet' : 'amber';
    meal(world, eater, safe, { sickness: 0, starvation: 5 });
    expect(eater.learning.updates.at(-1)?.healthLost).toBe(5);
    expect(near.learning.seen.low[safe]).toBe(0);
  });

  it('learns about the berry eaten even when the eater was exploring, or had no choice', () => {
    const { world, eater, near, hardy } = scene();
    meal(world, eater, hardy, { action: 'explore' });
    expect(near.learning.seen.low[hardy]).toBe(1);
    expect(near.learning.seen.low.explore).toBe(0);
    // A forced search isn't learned from by the eater, but neighbours still saw it fall ill.
    const forced = meal(world, eater, hardy, { action: 'explore', valid: ['explore'] });
    expect(forced).toBeNull();
    expect(near.learning.seen.low[hardy]).toBe(2);
  });

  it('can only be switched in the sandbox, and the switch is logged for replay', () => {
    const sandbox = createWorld('riverbend');
    expect(applyCommand(sandbox, { type: 'setSocialLearning', on: true })).toEqual({ ok: true });
    expect(sandbox.socialLearning).toBe(true);
    expect(sandbox.commandLog.at(-1)?.command).toEqual({ type: 'setSocialLearning', on: true });
    const challenge = createWorld('riverbend', { challenge: true });
    expect(applyCommand(challenge, { type: 'setSocialLearning', on: true })).toEqual({
      ok: false,
      problem: 'sandboxOnly',
    });
    expect(challenge.socialLearning).toBe(false);
  });

  it('happens in a running village, deterministically, and survives a save mid-run', () => {
    const run = () => {
      const world = createWorld('social-1', { socialLearning: true });
      setUpEqualAccess(world);
      runDays(world, 4);
      return world;
    };
    const a = run();
    const seen = a.villagers.reduce((n, v) => n + v.learning.updates.filter((u) => u.source === 'neighbour').length, 0);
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
