/**
 * The Long Dry: keep at least CHALLENGE_SURVIVORS_NEEDED villagers alive
 * through day 30, all of it in summer. Drought runs from the start of day 6 through day 24. The player has three food drops
 * and two rain bursts, each restoring normal regrowth for two days.
 */
import {
  CHALLENGE_DAYS,
  CHALLENGE_DROPS,
  CHALLENGE_DROUGHT_FIRST_DAY,
  CHALLENGE_DROUGHT_LAST_DAY,
  CHALLENGE_RAIN_BURSTS,
  CHALLENGE_SURVIVORS_NEEDED,
  RAIN_BURST_TICKS,
  TICKS_PER_DAY,
} from './constants';
import type { ChallengeState, Weather, World } from './types';

export function createChallenge(): ChallengeState {
  return {
    dropsLeft: CHALLENGE_DROPS,
    rainBurstsLeft: CHALLENGE_RAIN_BURSTS,
    rainUntilTick: null,
    status: 'playing',
    endTick: null,
  };
}

export const DROUGHT_START_TICK = (CHALLENGE_DROUGHT_FIRST_DAY - 1) * TICKS_PER_DAY;
export const DROUGHT_END_TICK = CHALLENGE_DROUGHT_LAST_DAY * TICKS_PER_DAY;
export const CHALLENGE_END_TICK = CHALLENGE_DAYS * TICKS_PER_DAY;

/** The scheduled weather at a tick, before rain bursts. */
export function scheduledWeather(tick: number): Weather {
  return tick >= DROUGHT_START_TICK && tick < DROUGHT_END_TICK ? 'drought' : 'normal';
}

/** Sets the weather from the schedule and any rain burst in progress. Runs at the start of each tick. */
export function updateChallengeWeather(world: World): void {
  const c = world.challenge;
  if (!c) return;
  if (c.rainUntilTick !== null && world.tick >= c.rainUntilTick) c.rainUntilTick = null;
  world.weather = c.rainUntilTick !== null ? 'normal' : scheduledWeather(world.tick);
}

export function startRainBurst(world: World): void {
  const c = world.challenge;
  if (!c) return;
  c.rainBurstsLeft -= 1;
  c.rainUntilTick = world.tick + RAIN_BURST_TICKS;
  world.weather = 'normal';
}

function alive(world: World): number {
  let n = 0;
  for (const v of world.villagers) if (v.alive) n += 1;
  return n;
}

/** Ends the challenge as soon as it is lost, or once day 30 is over. Runs at the end of each tick. */
export function checkChallengeEnd(world: World): void {
  const c = world.challenge;
  if (!c || c.status !== 'playing') return;
  if (alive(world) < CHALLENGE_SURVIVORS_NEEDED) {
    c.status = 'lost';
    c.endTick = world.tick;
  } else if (world.tick >= CHALLENGE_END_TICK) {
    c.status = 'won';
    c.endTick = world.tick;
  }
}

/** True once a challenge has ended: the world stops advancing. */
export function isOver(world: World): boolean {
  return world.challenge !== null && world.challenge.status !== 'playing';
}
