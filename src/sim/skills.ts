/**
 * Talents, and skills that improve with practice (docs/BRIEF.md §3, roles).
 * Anyone may do any job, and is born better at some than at others. Nobody
 * knows at which: a villager finds out from what its own trips bring
 * (Beliefs.brings, activity.ts). Every load it delivers also makes it better at
 * that work.
 */
import { HERB_CURE, SKILL_BONUS, SKILL_RATE, TALENT_MAX, TALENT_MIN } from './constants';
import { deriveRng, nextRange } from './rng';
import {
  ACTIVITIES,
  JOBS,
  ROLES,
  type ActivityKind,
  type Job,
  type Skill,
  type Skills,
  type Traits,
  type Villager,
  type VillagerRole,
  type World,
} from './types';

export function createSkills(): Skills {
  return { building: { level: 0, loads: 0 }, farming: { level: 0, loads: 0 }, healing: { level: 0, loads: 0 } };
}

/** A villager's talents, from their own stream, so they change nothing else about a seed. */
export function createTalents(seed: string, id: number, same = false): Record<Job, number> {
  const rng = deriveRng(seed, `talents/${id}`);
  return Object.fromEntries(JOBS.map((j) => [j, same ? 1 : nextRange(rng, TALENT_MIN, TALENT_MAX)])) as Record<
    Job,
    number
  >;
}

export function createTimeSpent(): Record<ActivityKind, number> {
  return Object.fromEntries(ACTIVITIES.map((a) => [a, 0])) as Record<ActivityKind, number>;
}

/** Strength as it counts for this work: times its talent, and up to 1 + SKILL_BONUS times as much with practice. */
export function abilityFor(v: Villager, skill: Skill): number {
  return v.traits.strength * v.talents[skill] * (1 + SKILL_BONUS * v.skills[skill].level);
}

/** Points of illness one dose of this healer's herbs takes away: by its talent, and more with practice. */
export function herbCure(healer: Villager): number {
  return HERB_CURE * healer.talents.healing * (1 + SKILL_BONUS * healer.skills.healing.level);
}

/** One load delivered. Closes SKILL_RATE × intelligence of the way that is left to a full skill. */
export function practise(world: World, v: Villager, skill: Skill): void {
  const s = v.skills[skill];
  s.loads += 1;
  if (world.skills) s.level += SKILL_RATE * v.traits.intelligence * (1 - s.level);
}

/** The work of each kind. Under fixed roles (headless comparison only) nobody else can do it. */
export const ROLE_WORK: Readonly<Record<VillagerRole, readonly ActivityKind[]>> = {
  builder: ['buildCottage', 'buildGranary'],
  farmer: ['harvest'],
  forager: ['scout'],
  healer: ['heal'],
};

/**
 * How well a villager's traits suit each role, two traits each. Builder:
 * strength and stamina. Farmer: sociability and being up and about (low
 * restfulness). Forager: curiosity and intelligence. Healer: sociability and
 * intelligence, each shared with another role, so healers are the fewest.
 */
export function roleFit(t: Traits): Record<VillagerRole, number> {
  return {
    builder: t.strength + t.stamina,
    farmer: t.sociability + (2 - t.restfulness),
    forager: t.curiosity + t.intelligence,
    healer: t.sociability + t.intelligence,
  };
}

/** The role these traits suit best; the first in ROLES when equal. Headless comparison only. */
export function roleFor(traits: Traits): VillagerRole {
  const fit = roleFit(traits);
  return ROLES.reduce((best, r) => (fit[r] > fit[best] + 1e-9 ? r : best));
}

/** Whether this villager may do this activity. In the app everyone may do everything. */
export function canDo(world: World, v: Villager, kind: ActivityKind): boolean {
  if (!world.dividedWork || ROLE_WORK[roleFor(v.traits)].includes(kind)) return true;
  return !ROLES.some((r) => ROLE_WORK[r].includes(kind));
}
