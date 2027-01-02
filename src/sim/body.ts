/**
 * Bodies (docs/BRIEF.md §3, what children take after). Four traits that change
 * how a body works, each for better and for worse: what resists the cold or
 * recovers fast needs more food, what withstands illness mends more slowly, and
 * who lives longer has fewer children.
 *
 * Nobody is told, and no choice reads any of this. Everyone finds out what its
 * own body is like from what it lives through: how fast it gets hungry, how
 * much rest gives back, what cold and illness cost it.
 */
import {
  BIRTH_CHANCE_PER_DAY,
  COLD_RESISTANCE_HUNGER,
  COLD_RESISTANCE_WARMTH,
  ENERGY_REST_GAIN_PER_DAY,
  HEALTH_RECOVERY_PER_DAY,
  HUNGER_PER_DAY,
  ILLNESS_HEALTH_PER_DAY,
  ILLNESS_RESISTANCE_HARM,
  ILLNESS_RESISTANCE_MENDING,
  LONGEVITY_BIRTHS,
  LONGEVITY_YEARS,
  METABOLISM_HUNGER,
  METABOLISM_MENDING,
  METABOLISM_REST,
  OLD_YEARS,
} from './constants';
import { TRAIT_KEYS, type Traits } from './types';

/** What everyone is like who stands out in nothing. */
export const AVERAGE = Object.fromEntries(TRAIT_KEYS.map((key) => [key, 1])) as unknown as Traits;

/** 1 for a trait of 1, and this share more for every point above it. */
const scaled = (share: number, trait: number) => 1 + share * (trait - 1);

export const hungerPerDay = (t: Traits): number =>
  HUNGER_PER_DAY * scaled(COLD_RESISTANCE_HUNGER, t.coldResistance) * scaled(METABOLISM_HUNGER, t.metabolism);

export const restPerDay = (t: Traits): number => ENERGY_REST_GAIN_PER_DAY * scaled(METABOLISM_REST, t.metabolism);

/** Health that comes back in a day to someone well and fed. */
export const mendPerDay = (t: Traits): number =>
  HEALTH_RECOVERY_PER_DAY *
  scaled(METABOLISM_MENDING, t.metabolism) *
  scaled(-ILLNESS_RESISTANCE_MENDING, t.illnessResistance);

/** Health an illness of 100 points takes in a day. */
export const illnessPerDay = (t: Traits): number =>
  ILLNESS_HEALTH_PER_DAY * scaled(-ILLNESS_RESISTANCE_HARM, t.illnessResistance);

/** How much of the warmth that bad weather takes from others it takes from this one. */
export const chilled = (t: Traits): number => scaled(-COLD_RESISTANCE_WARMTH, t.coldResistance);

/** How long its life is, as a share of the usual. */
export const lasting = (t: Traits): number => scaled(LONGEVITY_YEARS, t.longevity);

/** How many years old it is when it begins to grow old. */
export const oldFrom = (t: Traits): number => OLD_YEARS * lasting(t);

/** Chance a day that two people have a child, if nothing stands in the way (families.ts). */
export const birthChance = (a: Traits, b: Traits): number =>
  BIRTH_CHANCE_PER_DAY * scaled(-LONGEVITY_BIRTHS, (a.longevity + b.longevity) / 2);
