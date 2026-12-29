import { describe, expect, it } from 'vitest';
import { chooseActivity, known, planFor } from './activity';
import { applyCommand } from './commands';
import {
  CLOUDS_TICKS,
  COLD_HARM_WARMTH,
  COTTAGE_CAPACITY,
  COTTAGE_WOOD,
  FIRST_SKY_EVENT_DAY,
  SEASON_RULES,
  STORM_TICKS,
  TENT_CAPACITY,
  TICKS_PER_DAY,
  WINTER_CHILL_PER_DAY,
} from './constants';
import { cellX, cellZ } from './grid';
import { addLogs, homeDoor, homeOf, moveIn } from './homes';
import { step } from './step';
import type { Villager, World } from './types';
import { updateWarmth } from './weather';
import { createWorld } from './world';

function stepTicks(world: World, ticks: number): void {
  for (let t = 0; t < ticks; t++) step(world);
}

/** Puts a villager inside its home for the weather, as a sheltering villager is. */
function inside(world: World, v: Villager): void {
  const door = homeDoor(world, v);
  v.x = cellX(world.terrain, door);
  v.z = cellZ(world.terrain, door);
  v.task = { kind: 'shelter', destination: door, inside: true, since: world.tick, fire: false };
  v.path = [];
  v.pathIndex = 0;
}

describe('the sky', () => {
  it('brings its first cold spell or storm on day 2 or 3, from its own stream', () => {
    for (const seed of ['riverbend', 'alpha', 'beta', 'gamma']) {
      const world = createWorld(seed);
      expect(world.sky.kind).toBe('clear');
      expect(world.sky.nextEventTick).toBeGreaterThanOrEqual((FIRST_SKY_EVENT_DAY - 1) * TICKS_PER_DAY);
      expect(world.sky.nextEventTick).toBeLessThanOrEqual((FIRST_SKY_EVENT_DAY + 1) * TICKS_PER_DAY);
    }
  });

  it('warns of a storm with a day of clouds (Storm tool, sandbox only, never in a drought)', () => {
    const world = createWorld('riverbend');
    expect(applyCommand(world, { type: 'storm' })).toEqual({ ok: true });
    expect(world.sky.kind).toBe('clouds');
    expect(applyCommand(world, { type: 'storm' })).toEqual({ ok: false, problem: 'stormComing' });
    stepTicks(world, CLOUDS_TICKS + 1);
    expect(world.sky.kind).toBe('storm');
    stepTicks(world, STORM_TICKS);
    expect(world.sky.kind).toBe('clear');

    const dry = createWorld('riverbend');
    applyCommand(dry, { type: 'setWeather', weather: 'drought' });
    expect(applyCommand(dry, { type: 'storm' })).toEqual({ ok: false, problem: 'stormInDrought' });
    const challenge = createWorld('riverbend', { challenge: 'longDry' });
    expect(applyCommand(challenge, { type: 'storm' })).toEqual({ ok: false, problem: 'sandboxOnly' });
  });

  it('chills villagers outside in a storm, less in a tent, not at all in a cottage, and tears tents', () => {
    const world = createWorld('riverbend');
    // The cottage takes its builder and the first tent dwellers by id, so the others are picked from the end.
    const [out, tent, cottage] = [world.villagers[48]!, world.villagers[49]!, world.villagers[2]!];
    world.villages[0]!.plots[0]!.wood = COTTAGE_WOOD;
    world.villages[0]!.plots[0]!.built = true;
    world.villages[0]!.plots[0]!.builders = [{ id: cottage.id, logs: COTTAGE_WOOD }];
    moveIn(world, 0, 0);
    expect(homeOf(world, cottage)?.kind).toBe('cottage');
    applyCommand(world, { type: 'storm' });
    stepTicks(world, CLOUDS_TICKS + 1);
    expect(world.sky.kind).toBe('storm');
    for (let t = 0; t < STORM_TICKS / 2; t++) {
      inside(world, tent);
      inside(world, cottage);
      out.task = { kind: 'idle', untilTick: world.tick + 10 };
      out.nextDecisionTick = world.tick + 10;
      step(world);
    }
    expect(out.warmth).toBeLessThan(tent.warmth);
    expect(tent.warmth).toBeLessThan(100);
    expect(cottage.warmth).toBe(100);
    expect(homeOf(world, tent)!.condition).toBeLessThan(1);
  });
});

describe('a clear winter day', () => {
  /** Warmth after `days` of clear sky for one villager outside, one in a tent and one in a cottage. */
  function after(startSeason: 'summer' | 'winter', from: number, days: number) {
    const world = createWorld('riverbend', { startSeason });
    world.sky.nextEventTick = Infinity;
    const [out, tent, cottage] = [world.villagers[48]!, world.villagers[49]!, world.villagers[2]!];
    world.villages[0]!.plots[0]!.wood = COTTAGE_WOOD;
    world.villages[0]!.plots[0]!.built = true;
    world.villages[0]!.plots[0]!.builders = [{ id: cottage.id, logs: COTTAGE_WOOD }];
    moveIn(world, 0, 0);
    expect(homeOf(world, cottage)?.kind).toBe('cottage');
    for (const v of [out, tent, cottage]) v.warmth = from;
    out.task = { kind: 'idle', untilTick: Infinity };
    inside(world, tent);
    inside(world, cottage);
    for (let t = 0; t < days * TICKS_PER_DAY; t++) for (const v of [out, tent, cottage]) updateWarmth(world, v);
    return { out: out.warmth, tent: tent.warmth, cottage: cottage.warmth };
  }

  it('slowly chills whoever is outside, no further than it can stand, and nobody at home', () => {
    const most = SEASON_RULES.winter.clearWarmth;
    const day = after('winter', 100, 1);
    expect(day.out).toBeCloseTo(100 - WINTER_CHILL_PER_DAY, 6);
    expect(day.tent).toBe(100);
    expect(after('winter', 100, 10).out).toBe(most);
    // Never cold enough by itself to cost health.
    expect(most).toBeGreaterThan(COLD_HARM_WARMTH);
  });

  it('warms a frozen body fully only at home, fastest in a cottage; in summer anywhere', () => {
    const start = after('winter', 0, 0.25);
    expect(start.cottage).toBeGreaterThan(start.tent);
    const end = after('winter', 0, 3);
    expect(end.out).toBe(SEASON_RULES.winter.clearWarmth);
    expect(end.tent).toBe(100);
    expect(after('summer', 0, 3).out).toBe(100);
  });
});

describe('homes', () => {
  it('starts everyone in tents of at most four, and moves builders into a finished cottage first', () => {
    const world = createWorld('riverbend');
    const residents = world.homes.map((_, i) => world.villagers.filter((v) => v.home === i).length);
    expect(Math.max(...residents)).toBeLessThanOrEqual(TENT_CAPACITY);
    expect(world.homes.every((h) => h.kind === 'tent')).toBe(true);

    const builder = world.villagers[17]!;
    const helper = world.villagers[30]!;
    let finished = false;
    for (let k = 0; k < COTTAGE_WOOD; k++) finished = addLogs(world, k < 6 ? builder : helper, 0, 1);
    expect(finished).toBe(true);
    const moved = moveIn(world, 0, 0);
    expect(moved).toHaveLength(COTTAGE_CAPACITY);
    expect(moved[0]).toEqual({ villager: builder, built: true });
    expect(moved[1]).toEqual({ villager: helper, built: true });
    // A tent nobody lives in any more is taken down.
    for (const [i, home] of world.homes.entries()) {
      const living = world.villagers.some((v) => v.alive && v.home === i);
      expect(home.active).toBe(living);
    }
  });
});

describe('learning what the weather costs', () => {
  it('learns from a storm spent outside, then plans to get out of the next one', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[5]!;
    for (const other of world.villagers) if (other !== v) other.alive = false;
    applyCommand(world, { type: 'storm' });
    stepTicks(world, CLOUDS_TICKS + 1);
    // Kept outside, by its door, for the whole storm.
    const door = homeDoor(world, v);
    while (world.sky.kind === 'storm') {
      v.x = cellX(world.terrain, door) + 3;
      v.z = cellZ(world.terrain, door);
      v.task = { kind: 'idle', untilTick: world.tick + 10 };
      v.nextDecisionTick = world.tick + 10;
      v.hunger = 10;
      step(world);
    }
    stepTicks(world, TICKS_PER_DAY);
    const harm = v.mind.beliefs.harm.storm;
    expect(harm.outside.count).toBe(1);
    expect(known(harm.outside)).toBeGreaterThan(0);
    expect(v.mind.beliefs.sky.storms).toBe(1);
    expect(v.mind.beliefs.sky.cloudsThenStorm).toBe(1);

    // Caught a few steps from home in the next storm: going in now beats wandering about first.
    applyCommand(world, { type: 'storm' });
    stepTicks(world, CLOUDS_TICKS + 1);
    v.health = 100;
    v.warmth = 100;
    v.x = cellX(world.terrain, door) + 3;
    v.z = cellZ(world.terrain, door);
    const plan = (kind: 'shelter' | 'wander') => {
      const p = planFor(world, v, kind);
      return p.needs + p.later;
    };
    expect(plan('shelter')).toBeGreaterThan(plan('wander') + 3);
  });
});

describe('choosing in the middle of an activity', () => {
  it('carries on with a trip under way rather than trying something new or at random', () => {
    const world = createWorld('riverbend');
    world.sky.nextEventTick = 1e9;
    const v = world.villagers[5]!;
    const patch = world.patches.find((p) => p.active && p.kind !== 'granary')!;
    for (let i = 0; i < 40; i++) {
      // On its way to food, a day after choosing to eat: a daily moment to choose again.
      world.tick = 2 * TICKS_PER_DAY + i;
      v.hunger = 40;
      v.energy = 90;
      v.task = {
        kind: 'forage',
        patchId: patch.id,
        destination: patch.cell,
        secondHelping: false,
        seen: { portionsSeen: 1, tickSeen: 0 },
      };
      v.path = [patch.cell];
      v.pathIndex = 0;
      v.mind.current = 'eat';
      v.mind.started = {
        kind: 'eat',
        tick: world.tick - TICKS_PER_DAY,
        relief: 0,
        sickness: 0,
        loaded: false,
        collapsed: false,
      };
      v.mind.tried = ['eat'];
      const choice = chooseActivity(world, v);
      expect(choice.reason).not.toBe('curious');
      expect(choice.reason).not.toBe('random');
    }
  });
});
