/**
 * Ages (docs/BRIEF.md §3, ages). A villager grows up, is at its strongest from
 * ADULT_YEARS to OLD_YEARS or so (body.ts), weakens, and dies of old age if nothing else comes
 * first. All of it follows from the tick it was born at.
 *
 * No choice reads any of this. Someone who grows weaker finds out as it finds
 * out everything about its work: from what its own trips bring (Beliefs.brings).
 */
import { oldFrom } from './body';
import {
  ADULT_YEARS,
  BABY_DAYS,
  LIFE_YEARS_MAX,
  LIFE_YEARS_MIN,
  NEWBORN_STRENGTH,
  OLD_WEAKENING,
  OLD_YEARS,
  TICKS_PER_DAY,
  YEAR_DAYS,
} from './constants';
import { deriveRng, nextRange } from './rng';
import type { Person, Stage, Villager } from './types';

const YEAR_TICKS = YEAR_DAYS * TICKS_PER_DAY;

/** Its age in years at a tick, or null for someone who died before villagers had ages (saves from before engine 36). */
export function yearsOld({ born }: Pick<Person, 'born'>, tick: number): number | null {
  return born === null ? null : (tick - born) / YEAR_TICKS;
}

/** What someone this old is, if it begins to grow old at `old` years (oldFrom, body.ts). */
export function stageOf(years: number, old = OLD_YEARS): Stage {
  if (years < ADULT_YEARS) return 'child';
  return years < old ? 'adult' : 'old';
}

/** In its first half year someone stays at home (families.ts). */
export function isBaby({ born }: Pick<Person, 'born'>, tick: number): boolean {
  return born !== null && tick - born < BABY_DAYS * TICKS_PER_DAY;
}

/** Whether it lives a life of its own yet: alive, and no baby. */
export function isUp(v: Villager, tick: number): boolean {
  return v.alive && !isBaby(v, tick);
}

/** How much of its full strength someone has at this age, 0–1. */
export function vigour(years: number, old = OLD_YEARS): number {
  switch (stageOf(years, old)) {
    case 'child':
      return NEWBORN_STRENGTH + (1 - NEWBORN_STRENGTH) * (years / ADULT_YEARS);
    case 'adult':
      return 1;
    case 'old':
      return Math.max(0, 1 - OLD_WEAKENING * (years - old));
  }
}

/** A villager's strength as it is now. The trait itself is what it has when grown up. */
export function strengthOf(v: Villager, tick: number): number {
  return v.traits.strength * vigour(yearsOld(v, tick) ?? ADULT_YEARS, oldFrom(v.traits));
}

/**
 * When someone who is `from` to `to` years old at this tick was born, and how
 * long it lives if nothing else kills it and its longevity is 1. Its own stream, so ages change
 * nothing else about a seed.
 */
export function createAge(
  seed: string,
  id: number,
  tick: number,
  [from, to]: readonly [number, number],
): { born: number; lifespan: number } {
  const rng = deriveRng(seed, `ages/${id}`);
  const years = nextRange(rng, from, to);
  // Two draws: most die near the middle, few at the ends.
  const life = (nextRange(rng, LIFE_YEARS_MIN, LIFE_YEARS_MAX) + nextRange(rng, LIFE_YEARS_MIN, LIFE_YEARS_MAX)) / 2;
  return { born: tick - Math.round(years * YEAR_TICKS), lifespan: Math.round(life * YEAR_TICKS) };
}

/** Whether its time has come. */
export function isSpent(v: Villager, tick: number): boolean {
  return v.born !== null && tick - v.born >= v.lifespan;
}
