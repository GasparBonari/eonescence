/**
 * The challenges: keep enough villagers alive to the last day, with a few food
 * drops and a few bursts of kinder weather. Their numbers are in CHALLENGES.
 *
 * - The Long Dry (longDry): 30 summer days with a drought from day 6 through
 *   day 24. A burst is rain: two days of normal regrowth.
 * - The Long Winter (winter): from the first day of autumn to the last of
 *   winter. A burst is a thaw: two days of spring in the middle of winter.
 */
import { CHALLENGES, CHALLENGE_DROUGHT_FIRST_DAY, CHALLENGE_DROUGHT_LAST_DAY, TICKS_PER_DAY } from './constants';
import type { ChallengeKind, ChallengeState, Weather, World } from './types';
import { holdSkyClear } from './weather';

export function createChallenge(kind: ChallengeKind): ChallengeState {
  const { drops, bursts } = CHALLENGES[kind];
  return { kind, dropsLeft: drops, burstsLeft: bursts, burstUntilTick: null, status: 'playing', endTick: null };
}

export const DROUGHT_START_TICK = (CHALLENGE_DROUGHT_FIRST_DAY - 1) * TICKS_PER_DAY;
export const DROUGHT_END_TICK = CHALLENGE_DROUGHT_LAST_DAY * TICKS_PER_DAY;

/** The tick a challenge is won at, with enough villagers alive. */
export function challengeEndTick(kind: ChallengeKind): number {
  return CHALLENGES[kind].days * TICKS_PER_DAY;
}

/** The Long Dry's scheduled weather at a tick, before rain bursts. */
export function scheduledWeather(tick: number): Weather {
  return tick >= DROUGHT_START_TICK && tick < DROUGHT_END_TICK ? 'drought' : 'normal';
}

/** Ends a burst whose time is up and, in The Long Dry, sets the weather from the schedule. Runs at the start of each tick. */
export function updateChallengeWeather(world: World): void {
  const c = world.challenge;
  if (!c) return;
  if (c.burstUntilTick !== null && world.tick >= c.burstUntilTick) c.burstUntilTick = null;
  if (c.kind === 'longDry') world.weather = c.burstUntilTick !== null ? 'normal' : scheduledWeather(world.tick);
}

/** Uses up a burst: rain in The Long Dry, a thaw in The Long Winter. */
export function startBurst(world: World): void {
  const c = world.challenge;
  if (!c) return;
  c.burstsLeft -= 1;
  c.burstUntilTick = world.tick + CHALLENGES[c.kind].burstDays * TICKS_PER_DAY;
  if (c.kind === 'longDry') world.weather = 'normal';
  else holdSkyClear(world, c.burstUntilTick);
}

function alive(world: World): number {
  let n = 0;
  for (const v of world.villagers) if (v.alive) n += 1;
  return n;
}

/** Ends the challenge as soon as it is lost, or once its last day is over. Runs at the end of each tick. */
export function checkChallengeEnd(world: World): void {
  const c = world.challenge;
  if (!c || c.status !== 'playing') return;
  if (alive(world) < CHALLENGES[c.kind].survivorsNeeded) {
    c.status = 'lost';
    c.endTick = world.tick;
  } else if (world.tick >= challengeEndTick(c.kind)) {
    c.status = 'won';
    c.endTick = world.tick;
  }
}

/** True once a challenge has ended: the world stops advancing. */
export function isOver(world: World): boolean {
  return world.challenge !== null && world.challenge.status !== 'playing';
}
