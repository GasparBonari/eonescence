/**
 * Ties (docs/BRIEF.md §3, ties): what one villager has found another to be worth
 * to it. Nobody is told who their friends are. A tie is made of what it lived
 * through with that person, each in points of its own needs: what their company
 * did for it, what illness their herbs took away, and what came of going by
 * their news of food.
 *
 * It keeps so many people in mind, so ties cost the same however large the
 * village is. Words such as "friend" are only for the page (describe.ts).
 */
import { known, observe, WALK_PER_TICK } from './activity';
import { CLOSEST_KEPT, LONG_HORIZON_DAYS, TELLING_DAYS, TIES_KEPT } from './constants';
import { EXPERIENCES, type Experience, type Fact, type Tie, type Villager } from './types';

/** All that came of knowing someone so far, in points of its needs: below 0 if they cost it more than they gave. */
export function worthSoFar(tie: Tie): number {
  return EXPERIENCES.reduce((sum, kind) => sum + total(tie[kind]), 0);
}

const total = (f: Fact | undefined) => (f ? f.mean * f.count : 0);

/**
 * How much it matters to keep someone in mind. Once forgotten, their company
 * would be expected to be like anyone's: that is wrong by so much a day, over as
 * many days as it plans ahead, and counts in full once it knows them well enough
 * to tell. To that comes all that their help and news did.
 */
function matters(v: Villager, tie: Tie): number {
  const { company, ...others } = tie;
  const apart = company ? Math.abs(company.mean - known(v.mind.beliefs.company.anyone)) : 0;
  const sure = company ? Math.min(1, company.count / TELLING_DAYS) : 0;
  return sure * apart * LONG_HORIZON_DAYS + Math.abs(worthSoFar(others));
}

/** Something another did for a villager, or cost it: `points` of a need, for `weight` days or times. Returns what it knows of that now. */
export function experience(v: Villager, id: number, kind: Experience, points: number, weight = 1): Fact {
  const { ties } = v.mind.beliefs;
  let tie = ties.find((t) => t.id === id);
  if (!tie) {
    // Whoever made least difference to it is forgotten.
    if (ties.length >= TIES_KEPT) {
      const all = ties.map((t) => matters(v, t));
      ties.splice(all.indexOf(Math.min(...all)), 1);
    }
    tie = { id };
    ties.push(tie);
  }
  const fact = (tie[kind] ??= { mean: 0, count: 0 });
  observe(fact, points, weight);
  return fact;
}

/** How much hungrier walking so many cells makes it, as it knows itself. */
export function hungerOfWalk(v: Villager, cells: number): number {
  return (cells / WALK_PER_TICK) * known(v.mind.beliefs.hungerPerTick);
}

/** Who did it most good so far, most first. */
export function closest(v: Villager): Tie[] {
  return v.mind.beliefs.ties
    .map((tie) => ({ tie, worth: worthSoFar(tie) }))
    .filter(({ worth }) => worth > 0)
    .sort((a, b) => b.worth - a.worth)
    .slice(0, CLOSEST_KEPT)
    .map(({ tie }) => tie);
}
