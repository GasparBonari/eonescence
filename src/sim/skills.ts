/**
 * Roles, and skills that improve with practice (docs/BRIEF.md §3, roles). A
 * villager's traits set its role for life, and each role has work that only it
 * can do. When to do it is still the villager's own choice (activity.ts).
 * Every load it delivers makes it better at that work: it cuts or reaps faster
 * and carries more, so its plan comes to value that work more.
 */
import { HERB_CURE, SKILL_BONUS, SKILL_RATE } from './constants';
import {
  ACTIVITIES,
  ROLES,
  type ActivityKind,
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

export function createTimeSpent(): Record<ActivityKind, number> {
  return Object.fromEntries(ACTIVITIES.map((a) => [a, 0])) as Record<ActivityKind, number>;
}

/** Strength as it counts for this work: up to 1 + SKILL_BONUS times as much with practice. */
export function abilityFor(v: Villager, skill: Skill): number {
  return v.traits.strength * (1 + SKILL_BONUS * v.skills[skill].level);
}

/** Points of illness one dose of this healer's herbs takes away: more with practice. */
export function herbCure(healer: Villager): number {
  return HERB_CURE * (1 + SKILL_BONUS * healer.skills.healing.level);
}

/** One load delivered. Closes SKILL_RATE × intelligence of the way that is left to a full skill. */
export function practise(world: World, v: Villager, skill: Skill): void {
  const s = v.skills[skill];
  s.loads += 1;
  if (world.skills) s.level += SKILL_RATE * v.traits.intelligence * (1 - s.level);
}

/** The work only this role can do. Everyone eats, rests, shelters, wanders and mends their own tent. */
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

/** The role these traits suit best; the first in ROLES when equal. */
export function roleFor(traits: Traits): VillagerRole {
  const fit = roleFit(traits);
  return ROLES.reduce((best, r) => (fit[r] > fit[best] + 1e-9 ? r : best));
}

/** Whether this villager can do this activity: work belonging to another role is not open to it. */
export function canDo(world: World, v: Villager, kind: ActivityKind): boolean {
  if (!world.dividedWork || ROLE_WORK[v.role].includes(kind)) return true;
  return !ROLES.some((r) => ROLE_WORK[r].includes(kind));
}
