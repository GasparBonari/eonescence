/**
 * Cold spells and storms, and the warmth they cost (docs/BRIEF.md §3, learning
 * to survive). They come on a seeded schedule from the world's `sky` stream:
 * a clear gap, then a cold spell, or clouds for a day followed by a storm. How
 * far apart, how likely a storm and how long a cold spell lasts depend on the
 * season (SEASON_RULES), and a cold spell of days ends with it: a winter's is
 * long but mild, a spring's short but fierce, and none is both. No storm comes in
 * a drought: a cold spell comes instead.
 */
import {
  CLOUDS_TICKS,
  COLD_HARM_WARMTH,
  COLD_HEALTH_PER_DAY,
  COTTAGE_WARMTH_FACTOR,
  FIRE_WARMTH_PER_DAY,
  FIRST_SKY_EVENT_DAY,
  ILLNESS_PER_CHILL,
  ILLNESS_WARMTH,
  STORM_TICKS,
  TENT_STORM_DAMAGE_PER_DAY,
  TICKS_PER_DAY,
  WARMTH_GAIN_PER_DAY,
  WARMTH_LOSS_STORM_PER_DAY,
  WINTER_CHILL_PER_DAY,
} from './constants';
import { learnFromSky, learnFromWeather, sicknessCost } from './activity';
import { chilled } from './body';
import { record } from './diary';
import { byTheFire } from './fire';
import { catchIllness } from './illness';
import { exposure, homeOf, withWhom, isInside } from './homes';
import { nextFloat, nextInt, type RngState } from './rng';
import { seasonRules, seasonTicksLeft } from './seasons';
import type { SkyState, Villager, World } from './types';

function gapTicks(world: World): number {
  const [min, max] = seasonRules(world).gapDays;
  return min * TICKS_PER_DAY + nextInt(world.streams.sky, (max - min) * TICKS_PER_DAY + 1);
}

export function createSky(rng: RngState): SkyState {
  return {
    kind: 'clear',
    untilTick: 0,
    nextEventTick: (FIRST_SKY_EVENT_DAY - 1) * TICKS_PER_DAY + nextInt(rng, 2 * TICKS_PER_DAY),
    storms: 0,
    coldSpells: 0,
  };
}

/** Moves the sky on a tick, tearing tents in a storm; when it changes, every villager sees it. Runs at the start of each tick. */
export function advanceSky(world: World): void {
  const before = world.sky.kind;
  moveSky(world);
  if (world.sky.kind !== before) learnFromSky(world, before);
}

function moveSky(world: World): void {
  const sky = world.sky;
  if (sky.kind === 'clear') {
    if (world.tick < sky.nextEventTick) return;
    // Drawn even in a drought, so the schedule doesn't shift with the weather.
    const { stormChance, coldDays } = seasonRules(world);
    const roll = nextFloat(world.streams.sky);
    const storm = roll < stormChance && world.weather !== 'drought';
    if (storm) {
      sky.kind = 'clouds';
      sky.untilTick = world.tick + CLOUDS_TICKS;
    } else {
      sky.kind = 'cold';
      // The same roll, spread over what it can still be, sets the length: one draw an event, whatever comes.
      const share = roll < stormChance ? roll / stormChance : (roll - stormChance) / (1 - stormChance);
      const [min, max] = coldDays;
      const lasts = Math.round((min + share * (max - min)) * TICKS_PER_DAY);
      sky.untilTick = world.tick + Math.min(lasts, Math.max(TICKS_PER_DAY, seasonTicksLeft(world)));
      sky.coldSpells += 1;
    }
    return;
  }
  if (sky.kind === 'storm') {
    for (const home of world.homes) {
      if (home.kind === 'tent' && home.active)
        home.condition = Math.max(0, home.condition - TENT_STORM_DAMAGE_PER_DAY / TICKS_PER_DAY);
    }
  }
  if (world.tick < sky.untilTick) return;
  if (sky.kind === 'clouds') {
    sky.kind = 'storm';
    sky.untilTick = world.tick + STORM_TICKS;
    sky.storms += 1;
    return;
  }
  clearSky(world);
}

/** The bad weather is over; the next comes after a gap. */
function clearSky(world: World): void {
  const { sky } = world;
  if (sky.kind === 'storm') {
    for (const v of world.villagers) {
      const home = homeOf(world, v);
      if (v.alive && home?.kind === 'tent' && home.condition < 1) record(v, { tick: world.tick, kind: 'tentDamaged' });
    }
  }
  sky.kind = 'clear';
  sky.nextEventTick = world.tick + gapTicks(world);
}

/** Ends any cold spell, clouds or storm now, and lets none begin before a tick: what a thaw does. */
export function holdSkyClear(world: World, untilTick: number): void {
  const before = world.sky.kind;
  if (before !== 'clear') {
    clearSky(world);
    learnFromSky(world, before);
  }
  world.sky.nextEventTick = Math.max(world.sky.nextEventTick, untilTick);
}

/** The Storm tool: clouds gather now, and the storm follows CLOUDS_TICKS later. */
export function startStorm(world: World): void {
  const before = world.sky.kind;
  world.sky.kind = 'clouds';
  world.sky.untilTick = world.tick + CLOUDS_TICKS;
  learnFromSky(world, before);
}

/** Warmth lost per day at full exposure in the current sky. */
export function warmthLossPerDay(world: World): number {
  if (world.sky.kind === 'cold') return seasonRules(world).coldLoss;
  if (world.sky.kind === 'storm') return WARMTH_LOSS_STORM_PER_DAY;
  return 0;
}

/** Warmth gained per day where nothing takes it: in a home, faster in a cottage and slower the more a tent is torn, or in the open. */
function warmthGainPerDay(world: World, v: Villager): number {
  const home = isInside(world, v) ? homeOf(world, withWhom(world, v)) : undefined;
  if (home?.kind === 'cottage') return WARMTH_GAIN_PER_DAY * COTTAGE_WARMTH_FACTOR;
  return WARMTH_GAIN_PER_DAY * (home?.condition ?? 1);
}

/**
 * One tick of warmth: gained by the campfire, elsewhere lost in proportion to
 * exposure, and regained when the weather lets it: in winter, outside, only
 * up to SEASON_RULES.clearWarmth.
 * Below COLD_HARM_WARMTH it costs health, below ILLNESS_WARMTH it makes the
 * villager ill, and what that cost is learned from (learnFromWeather).
 */
export function updateWarmth(world: World, v: Villager): void {
  const before = v.warmth;
  const loss = (warmthLossPerDay(world) * exposure(world, v) * chilled(v.traits)) / TICKS_PER_DAY;
  // Nobody gets warmer than this outside without a fire: 100 except in winter.
  const most = isInside(world, v) ? 100 : seasonRules(world).clearWarmth;
  if (byTheFire(world, v)) v.warmth = Math.min(100, v.warmth + FIRE_WARMTH_PER_DAY / TICKS_PER_DAY);
  else if (loss > 0) v.warmth = Math.max(0, v.warmth - loss);
  else if (v.warmth > most) v.warmth = Math.max(most, v.warmth - WINTER_CHILL_PER_DAY / TICKS_PER_DAY);
  else v.warmth = Math.min(most, v.warmth + warmthGainPerDay(world, v) / TICKS_PER_DAY);
  if (v.warmth >= COLD_HARM_WARMTH) {
    learnFromWeather(world, v, 0);
    return;
  }
  if (before >= COLD_HARM_WARMTH) {
    const home = homeOf(world, withWhom(world, v));
    const where = !isInside(world, v) ? 'outside' : home?.kind === 'cottage' ? 'cottage' : 'tent';
    record(v, { tick: world.tick, kind: 'cold', storm: world.sky.kind === 'storm', where });
  }
  const chill = (COLD_HARM_WARMTH - v.warmth) / COLD_HARM_WARMTH;
  const lost = Math.min(v.health, chill * (COLD_HEALTH_PER_DAY / TICKS_PER_DAY));
  v.health -= lost;
  v.healthLost += lost;
  v.lastHarm = 'cold';
  const frozen = before >= ILLNESS_WARMTH && v.warmth < ILLNESS_WARMTH;
  const illness = frozen ? catchIllness(world, v, ILLNESS_PER_CHILL, 'cold') : 0;
  learnFromWeather(world, v, lost + sicknessCost(world, v, (v.sick?.level ?? 0) - illness, illness));
}
