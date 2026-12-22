import { describe, expect, it } from 'vitest';
import { CHALLENGE_END_TICK, DROUGHT_END_TICK, DROUGHT_START_TICK, isOver } from './challenge';
import { applyCommand, checkFoodPlacement, replayTo } from './commands';
import { cellDistance } from './grid';
import { CHALLENGE_SURVIVORS_NEEDED, RAIN_BURST_TICKS, TICKS_PER_DAY } from './constants';
import { playChallenge, sensiblePlan } from './strategies';
import { step } from './step';
import type { World } from './types';
import { die } from './villager';
import { createWorld } from './world';

function stepTo(world: World, tick: number): void {
  while (world.tick < tick && !isOver(world)) step(world);
}

/** Valid drop cells, spaced apart. */
function landCells(world: World, count: number): number[] {
  const cells: number[] = [];
  for (let c = 0; c < world.terrain.cells.length && cells.length < count; c++) {
    if (checkFoodPlacement(world, c) === null && cells.every((o) => cellDistance(o, c) > 3)) cells.push(c);
  }
  return cells;
}

function landCell(world: World): number {
  return landCells(world, 1)[0]!;
}

describe('The Long Dry', () => {
  it('follows the drought schedule: days 6 through 24', () => {
    const world = createWorld('riverbend', { challenge: true });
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
    const world = createWorld('riverbend', { challenge: true });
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
    const world = createWorld('riverbend', { challenge: true });
    expect(applyCommand(world, { type: 'rainBurst' })).toEqual({ ok: false, problem: 'notInDrought' });
    stepTo(world, DROUGHT_START_TICK + 1);
    expect(applyCommand(world, { type: 'rainBurst' }).ok).toBe(true);
    expect(world.weather).toBe('normal');
    expect(applyCommand(world, { type: 'rainBurst' })).toEqual({ ok: false, problem: 'notInDrought' });
    const burstEnds = world.tick + RAIN_BURST_TICKS;
    while (world.tick < burstEnds - 1) {
      step(world);
      expect(world.weather).toBe('normal');
    }
    step(world);
    step(world);
    expect(world.weather).toBe('drought');
    expect(applyCommand(world, { type: 'rainBurst' }).ok).toBe(true);
    stepTo(world, world.tick + RAIN_BURST_TICKS + 1);
    expect(applyCommand(world, { type: 'rainBurst' })).toEqual({ ok: false, problem: 'noRainLeft' });
  });

  it('refuses sandbox weather in the challenge and rain bursts in the sandbox', () => {
    const challenge = createWorld('riverbend', { challenge: true });
    expect(applyCommand(challenge, { type: 'setWeather', weather: 'drought' })).toEqual({
      ok: false,
      problem: 'notInChallenge',
    });
    const sandbox = createWorld('riverbend');
    expect(applyCommand(sandbox, { type: 'rainBurst' })).toEqual({ ok: false, problem: 'challengeOnly' });
  });

  it('is lost as soon as fewer than the needed survivors remain, and the world stops', () => {
    const world = createWorld('riverbend', { challenge: true });
    stepTo(world, 30);
    for (const v of world.villagers.slice(1, 50 - CHALLENGE_SURVIVORS_NEEDED + 2)) die(world, v);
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
    const world = createWorld('riverbend', { challenge: true });
    world.tick = CHALLENGE_END_TICK - 1;
    step(world);
    expect(world.challenge?.status).toBe('won');
    expect(world.challenge?.endTick).toBe(30 * TICKS_PER_DAY);
  });

  it('can be won and lost through play', () => {
    // From the balance report: balance-1 is won by the sensible plan, and lost with no interventions.
    expect(playChallenge('balance-1', sensiblePlan).status).toBe('won');
    expect(playChallenge('balance-1', { ...sensiblePlan, create: () => () => {} }).status).toBe('lost');
  });

  it('replays a challenge with its interventions identically', () => {
    const played = createWorld('beta', { challenge: true });
    const act = sensiblePlan.create('beta');
    // The engine stops advancing once a challenge ends, so stop there too.
    while (played.tick < 21 * TICKS_PER_DAY && !isOver(played)) {
      act(played);
      step(played);
    }
    expect(played.commandLog.length).toBeGreaterThan(0);
    const replayed = createWorld('beta', { challenge: true });
    replayTo(replayed, played.commandLog, played.tick, step);
    expect(replayed).toEqual(played);
  });
});
