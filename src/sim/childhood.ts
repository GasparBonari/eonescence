/**
 * Childhood (docs/BRIEF.md §3, childhood). From half a year to two years old
 * someone walks and chooses for itself, but it is small and knows nothing. It
 * can do one thing that grown-ups don't: stay with somebody and go wherever
 * they go. Grown-ups may give a child of their food, as they feed a baby
 * (babies.ts), if it is near enough to see that it is hungry.
 *
 * Nobody is told to stay with their parents, or to bring anybody up. A child
 * goes along with whoever has done it most good, and all it knows at first is
 * who fed it as a baby, and how much. What staying with someone brings it goes
 * on finding out, a day at a time. The rest follows from being there: it sees
 * what they eat and what that does, where food grows, and hears what they know.
 */
import { known, observe } from './activity';
import { isBaby, stageOf, yearsOld } from './ages';
import {
  ADULT_YEARS,
  BABY_DAYS,
  BABY_SIZE,
  CHILD_TRUST,
  FACT_MEMORY,
  PLAN_HORIZON_TICKS,
  TICKS_PER_DAY,
  YEAR_DAYS,
} from './constants';
import { walkTo } from './babies';
import { villagerById } from './people';
import { worthSoFar } from './ties';
import type { Villager, World } from './types';

/** Still growing up, a baby included. */
export function isChild(world: World, v: Villager): boolean {
  return v.born !== null && stageOf(yearsOld(v, world.tick)!) === 'child';
}

/** A child's size, against 1 for a grown-up's: a baby's until it walks, then growing evenly. */
export function sizeOf(world: World, v: Villager): number {
  if (!isChild(world, v)) return 1;
  if (isBaby(v, world.tick)) return BABY_SIZE;
  const walks = BABY_DAYS / YEAR_DAYS;
  return BABY_SIZE + ((1 - BABY_SIZE) * (yearsOld(v, world.tick)! - walks)) / (ADULT_YEARS - walks);
}

/** Whether someone takes another's word for how the world is: a child only that of people who have done it good. */
export function trusts(world: World, v: Villager, teller: Villager): boolean {
  if (!isChild(world, v)) return true;
  const tie = v.mind.beliefs.ties.find((t) => t.id === teller.id);
  return !!tie && worthSoFar(tie) >= CHILD_TRUST;
}

// ── Staying with someone ────────────────────────────────────────────────────

/** Whom a child would stay with: the grown-up who has done it most good, for the time it takes to get to them. */
export function whomToFollow(world: World, v: Villager): Villager | null {
  let best: Villager | null = null;
  let most = 0;
  for (const tie of v.mind.beliefs.ties) {
    const other = villagerById(world, tie.id);
    if (!other?.alive || isChild(world, other)) continue;
    const worth = worthSoFar(tie) / (PLAN_HORIZON_TICKS + walkTo(world, v, other));
    if (worth <= most) continue;
    best = other;
    most = worth;
  }
  return best;
}

/** Whoever it is staying with. */
export function leaderOf(world: World, v: Villager): Villager | undefined {
  const leader = v.task.kind === 'follow' ? villagerById(world, v.task.leaderId) : undefined;
  return leader?.alive ? leader : undefined;
}

/** Points of hunger it expects others to take away in a day it stays with someone. */
export const expectedCare = (v: Villager) => known(v.mind.beliefs.fedAlong);

/** All it knows as it leaves home: how much it was fed a day while it was in others' hands. */
export function rememberBabyhood(v: Villager): void {
  const points = v.mind.beliefs.ties.reduce((sum, { nursed }) => sum + (nursed ? nursed.mean * nursed.count : 0), 0);
  if (points > 0) v.mind.beliefs.fedAlong = { mean: points / BABY_DAYS, count: Math.min(BABY_DAYS, FACT_MEMORY) };
}

/** Another tick of staying with someone. After every day of it, it learns how much it was given. */
export function noteAlong(v: Villager): void {
  const { along, beliefs } = v.mind;
  along.ticks += 1;
  if (along.ticks < TICKS_PER_DAY) return;
  observe(beliefs.fedAlong, along.points);
  v.mind.along = { ticks: 0, points: 0 };
}
