/**
 * The calendar: four seasons of SEASON_DAYS days, spring first. What a season
 * does to food and sky is in SEASON_RULES. Villagers are not told which season
 * it is or what comes next: they only live through its food and weather.
 */
import { SEASON_DAYS, SEASON_RULES, TICKS_PER_DAY, YEAR_DAYS } from './constants';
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

/** The first day of a season, as a day of the year. */
export function firstDayOf(season: Season): number {
  return SEASONS.indexOf(season) * SEASON_DAYS;
}

export function seasonRules(world: World) {
  return SEASON_RULES[seasonOf(world)];
}
