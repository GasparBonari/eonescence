/**
 * The calendar: four seasons of SEASON_DAYS days, spring first. What a season
 * does to food and sky is in SEASON_RULES. Villagers are not told which season
 * it is or what comes next: they only live through its food and weather.
 */
import {
  CHALLENGES,
  LONG_WINTER,
  SEASON_DAYS,
  SEASON_RULES,
  type SeasonRules,
  TICKS_PER_DAY,
  YEAR_DAYS,
} from './constants';
import { SEASONS, type Season, type World } from './types';

/** The day of the year (0-based, may be fractional) a world starting on `firstYearDay` has reached at a tick. */
export function yearDayAt(tick: number, firstYearDay: number): number {
  return (firstYearDay + tick / TICKS_PER_DAY) % YEAR_DAYS;
}

export function seasonAt(yearDay: number): Season {
  return SEASONS[Math.floor(yearDay / SEASON_DAYS) % SEASONS.length] ?? 'spring';
}

export function seasonOf(world: World): Season {
  return seasonAt(yearDayAt(world.tick, world.firstYearDay));
}

/** The season after the present one. */
export function comingSeason(world: World): Season {
  return SEASONS[(SEASONS.indexOf(seasonOf(world)) + 1) % SEASONS.length] ?? 'spring';
}

/** How many ticks the present season has left. */
export function seasonTicksLeft({ tick, firstYearDay }: World): number {
  const season = SEASON_DAYS * TICKS_PER_DAY;
  return season - ((firstYearDay * TICKS_PER_DAY + tick) % season);
}

/** The first day of a season, as a day of the year. */
export function firstDayOf(season: Season): number {
  return SEASONS.indexOf(season) * SEASON_DAYS;
}

/** A thaw is under way: The Long Winter's burst. */
export function isThawing(world: World): boolean {
  return world.challenge?.kind === 'winter' && world.challenge.burstUntilTick !== null;
}

/** How far a thaw shows on the land, 0–1: it comes and goes over half a day. */
export function thawLevel(world: World): number {
  if (!isThawing(world)) return 0;
  const left = (world.challenge?.burstUntilTick ?? 0) - world.tick;
  const since = CHALLENGES.winter.burstDays * TICKS_PER_DAY - left;
  return Math.max(0, Math.min(1, since / (TICKS_PER_DAY / 2), left / (TICKS_PER_DAY / 2)));
}

/** What the season does now. The Long Winter has a harder winter, and its thaws are a few days of spring. */
export function seasonRules(world: World): SeasonRules {
  if (isThawing(world)) return SEASON_RULES.spring;
  const season = seasonOf(world);
  const rules = SEASON_RULES[season];
  return season === 'winter' && world.challenge?.kind === 'winter' ? { ...rules, ...LONG_WINTER } : rules;
}
