import { describe, expect, it } from 'vitest';
import { challengeEndTick, DROUGHT_END_TICK, DROUGHT_START_TICK, isOver } from './challenge';
import { applyCommand, checkFoodPlacement, replayTo } from './commands';
import { cellDistance } from './grid';
import { CHALLENGES, LONG_WINTER, SEASON_DAYS, SEASON_RULES, TICKS_PER_DAY } from './constants';
import { regrowthMultiplier } from './food';
import { seasonOf } from './seasons';
import { noInterventions, playChallenge, sensiblePlan, winterPlan } from './strategies';
import { step } from './step';
import { worldStats } from './stats';
import type { Villager, World } from './types';
import { die } from './villager';
import { addNewborn, createWorld } from './world';

function stepTo(world: World, tick: number): void {
  while (world.tick < tick && !isOver(world)) step(world);
}

/** Valid drop cells, spaced apart. */
function landCells(world: World, count: number): number[] {
  const cells: number[] = [];
  for (let c = 0; c < world.terrain.cells.length && cells.length < count; c++) {
    if (checkFoodPlacement(world, c) === null && cells.every((o) => cellDistance(world.terrain, o, c) > 3))
      cells.push(c);
  }
  return cells;
}

function landCell(world: World): number {
  return landCells(world, 1)[0]!;
}

describe('The Long Dry', () => {
  it('follows the drought schedule: days 6 through 24', () => {
    const world = createWorld('riverbend', { challenge: 'longDry' });
    stepTo(world, DROUGHT_START_TICK);
    expect(world.weather).toBe('normal');
    step(world);
    expect(world.weather).toBe('drought');
    // Keep everyone alive to check the weather alone.
    for (const v of world.villagers) v.health = 100;
    while (world.tick < DROUGHT_END_TICK && !isOver(world)) {
      step(world);
      for (const v of world.villagers) if (v.alive) v.hunger = 0;
    }
    expect(world.weather).toBe('drought');
    step(world);
    expect(world.weather).toBe('normal');
  });

  it('allows three food drops, and a refused placement uses no charge', () => {
    const world = createWorld('riverbend', { challenge: 'longDry' });
    const water = world.terrain.cells.findIndex((c) => c === 2);
    expect(applyCommand(world, { type: 'placeFood', cell: water })).toEqual({ ok: false, problem: 'water' });
    expect(world.challenge?.dropsLeft).toBe(3);
    const [a, b, c, d] = landCells(world, 4);
    for (const cell of [a, b, c]) expect(applyCommand(world, { type: 'placeFood', cell: cell! }).ok).toBe(true);
    expect(world.challenge?.dropsLeft).toBe(0);
    expect(applyCommand(world, { type: 'placeFood', cell: d! })).toEqual({
      ok: false,
      problem: 'noDropsLeft',
    });
    expect(world.commandLog).toHaveLength(3);
  });

  it('allows two rain bursts during the drought, each restoring normal weather for two days', () => {
    const world = createWorld('riverbend', { challenge: 'longDry' });
    expect(applyCommand(world, { type: 'rainBurst' })).toEqual({ ok: false, problem: 'notInDrought' });
    stepTo(world, DROUGHT_START_TICK + 1);
    expect(applyCommand(world, { type: 'rainBurst' }).ok).toBe(true);
    expect(world.weather).toBe('normal');
    expect(applyCommand(world, { type: 'rainBurst' })).toEqual({ ok: false, problem: 'notInDrought' });
    const burstEnds = world.tick + CHALLENGES.longDry.burstDays * TICKS_PER_DAY;
    while (world.tick < burstEnds - 1) {
      step(world);
      expect(world.weather).toBe('normal');
    }
    step(world);
    step(world);
    expect(world.weather).toBe('drought');
    expect(applyCommand(world, { type: 'rainBurst' }).ok).toBe(true);
    stepTo(world, world.tick + CHALLENGES.longDry.burstDays * TICKS_PER_DAY + 1);
    expect(applyCommand(world, { type: 'rainBurst' })).toEqual({ ok: false, problem: 'noRainLeft' });
  });

  it('refuses sandbox weather in the challenge and rain bursts in the sandbox', () => {
    const challenge = createWorld('riverbend', { challenge: 'longDry' });
    expect(applyCommand(challenge, { type: 'setWeather', weather: 'drought' })).toEqual({
      ok: false,
      problem: 'notInChallenge',
    });
    const sandbox = createWorld('riverbend');
    expect(applyCommand(sandbox, { type: 'rainBurst' })).toEqual({ ok: false, problem: 'challengeOnly' });
  });

  it('is lost as soon as fewer than the needed survivors remain, and the world stops', () => {
    const world = createWorld('riverbend', { challenge: 'longDry' });
    stepTo(world, 30);
    for (const v of world.villagers.slice(1, 50 - CHALLENGES.longDry.survivorsNeeded + 2)) die(world, v);
    step(world);
    expect(world.challenge?.status).toBe('lost');
    expect(world.challenge?.endTick).toBe(31);
    const tick = world.tick;
    step(world);
    expect(world.tick).toBe(tick);
    expect(applyCommand(world, { type: 'placeFood', cell: landCell(world) })).toEqual({
      ok: false,
      problem: 'challengeOver',
    });
  });

  it('is won with enough alive at the end of day 30', () => {
    const world = createWorld('riverbend', { challenge: 'longDry' });
    world.tick = challengeEndTick('longDry') - 1;
    step(world);
    expect(world.challenge?.status).toBe('won');
    expect(world.challenge?.endTick).toBe(30 * TICKS_PER_DAY);
  });

  it('can be won and lost through play', () => {
    // From the balance report: balance-2 is won by the sensible plan, and lost with no interventions.
    expect(playChallenge('longDry', 'balance-2', sensiblePlan).status).toBe('won');
    expect(playChallenge('longDry', 'balance-2', noInterventions).status).toBe('lost');
  });

  it('replays a challenge with its interventions identically', () => {
    const played = createWorld('beta', { challenge: 'longDry' });
    const act = sensiblePlan.create('beta');
    // The engine stops advancing once a challenge ends, so stop there too.
    while (played.tick < 21 * TICKS_PER_DAY && !isOver(played)) {
      act(played);
      step(played);
    }
    expect(played.commandLog.length).toBeGreaterThan(0);
    const replayed = createWorld('beta', { challenge: 'longDry' });
    replayTo(replayed, played.commandLog, played.tick, step);
    expect(replayed).toEqual(played);
  });
});

describe('The Long Winter', () => {
  const WINTER = SEASON_DAYS * TICKS_PER_DAY;

  /** A world moved to a tick, so a test needn't play up to it. */
  function winterWorldAt(tick: number): World {
    const world = createWorld('riverbend', { challenge: 'winter' });
    world.tick = tick;
    world.sky.nextEventTick = tick + 3 * TICKS_PER_DAY;
    return world;
  }

  it('runs from autumn to the end of winter, whose berries are scarcer than in the sandbox', () => {
    const world = winterWorldAt(0);
    expect(seasonOf(world)).toBe('autumn');
    expect(regrowthMultiplier(world, 'amber')).toBe(SEASON_RULES.autumn.berries);
    expect(seasonOf(winterWorldAt(WINTER))).toBe('winter');
    expect(regrowthMultiplier(winterWorldAt(WINTER), 'amber')).toBe(LONG_WINTER.berries);
    expect(LONG_WINTER.berries).toBeLessThan(SEASON_RULES.winter.berries);
    expect(seasonOf(winterWorldAt(challengeEndTick('winter')))).toBe('spring');
  });

  it('allows two thaws in winter, each two days of spring', () => {
    const early = winterWorldAt(WINTER - 1);
    expect(applyCommand(early, { type: 'thaw' })).toEqual({ ok: false, problem: 'notInWinter' });
    const world = winterWorldAt(WINTER);
    expect(applyCommand(world, { type: 'rainBurst' })).toEqual({ ok: false, problem: 'challengeOnly' });
    expect(applyCommand(world, { type: 'thaw' }).ok).toBe(true);
    expect(applyCommand(world, { type: 'thaw' })).toEqual({ ok: false, problem: 'thawing' });
    const ends = WINTER + CHALLENGES.winter.burstDays * TICKS_PER_DAY;
    while (world.tick < ends) {
      expect(regrowthMultiplier(world, 'amber')).toBe(SEASON_RULES.spring.berries);
      step(world);
    }
    step(world);
    expect(regrowthMultiplier(world, 'amber')).toBe(LONG_WINTER.berries);
    expect(applyCommand(world, { type: 'thaw' }).ok).toBe(true);
    stepTo(world, world.tick + 2 * TICKS_PER_DAY + 1);
    expect(applyCommand(world, { type: 'thaw' })).toEqual({ ok: false, problem: 'noThawsLeft' });
  });

  it.each(['cold', 'clouds', 'storm'] as const)('a thaw ends %s and keeps the sky clear while it lasts', (kind) => {
    const world = winterWorldAt(WINTER);
    world.sky.kind = kind;
    world.sky.untilTick = WINTER + 5 * TICKS_PER_DAY;
    expect(applyCommand(world, { type: 'thaw' }).ok).toBe(true);
    for (let t = 0; t < 2 * TICKS_PER_DAY; t++) {
      expect(world.sky.kind).toBe('clear');
      step(world);
    }
  });

  it('holds off a cold spell that was about to begin', () => {
    const world = winterWorldAt(WINTER);
    world.sky.nextEventTick = WINTER + 5;
    applyCommand(world, { type: 'thaw' });
    for (let t = 0; t < 2 * TICKS_PER_DAY; t++) {
      expect(world.sky.kind).toBe('clear');
      step(world);
    }
  });

  it('is won with enough alive when spring comes, and lost below that', () => {
    const won = winterWorldAt(challengeEndTick('winter') - 1);
    step(won);
    expect(won.challenge?.status).toBe('won');
    const lost = winterWorldAt(10);
    for (const v of lost.villagers.slice(0, 50 - CHALLENGES.winter.survivorsNeeded + 1)) die(lost, v);
    step(lost);
    expect(lost.challenge?.status).toBe('lost');
  });

  it('counts only the villagers it began with: a birth makes up for nobody’s death', () => {
    const world = winterWorldAt(10);
    const [a, b] = world.villagers.slice(-2) as [Villager, Villager];
    addNewborn(world, [a, b]);
    for (const v of world.villagers.slice(0, 50 - CHALLENGES.winter.survivorsNeeded)) die(world, v);
    step(world);
    expect(world.challenge?.status).toBe('playing');
    die(world, a);
    step(world);
    expect(world.challenge?.status).toBe('lost');
    expect(worldStats(world)).toMatchObject({ survivors: 29, alive: 30, total: 51 });
    // Nor is a child among the losses, which with the survivors make up the 50.
    die(world, world.villagers.at(-1)!);
    const { losses, survivors, alive } = worldStats(world);
    expect(alive).toBe(29);
    expect(Object.values(losses).reduce((a, b) => a + b, 0) + survivors).toBe(50);
  });

  it('replays with its thaws identically', () => {
    // From just before the plan's first thaw, on day 33.
    const start = 31 * TICKS_PER_DAY;
    const played = winterWorldAt(start);
    const act = winterPlan.create('riverbend');
    while (played.tick < 35 * TICKS_PER_DAY) {
      act(played);
      step(played);
    }
    expect(played.commandLog.map((e) => e.command.type)).toEqual(['thaw']);
    const replayed = winterWorldAt(start);
    replayTo(replayed, played.commandLog, played.tick, step);
    expect(replayed).toEqual(played);
  });
});
