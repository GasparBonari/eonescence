/**
 * Ties (docs/BRIEF.md §3, ties): what one villager has found another to be worth
 * to it. Nobody is told who their friends are. A tie is made of what it lived
 * through with that person, each in points of its own needs: what their company
 * did for it, what illness their herbs took away, and what came of going by
 * their news of food. By that it also cares for them: what its work does for a
 * friend counts for more than what it does for a stranger.
 *
 * It keeps so many people in mind, so ties cost the same however large the
 * village is. Words such as "friend" are only for the page (src/ui/tieText.ts).
 */
import { known, observe, WALK_PER_TICK } from './activity';
import { CARE_POINTS, CLOSEST_KEPT, LONG_HORIZON_DAYS, TELLING_DAYS, TIES_KEPT, VILLAGE_SHARE } from './constants';
import { villagerById } from './people';
import { EXPERIENCES, type Experience, type Fact, type Tie, type Villager, type World } from './types';
import { villageNumber } from './village';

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

// ── Caring ──────────────────────────────────────────────────────────────────

/**
 * How much what happens to someone counts, against 1 for what happens to oneself, by what they have been worth so far
 * (0: a stranger). Never less than nothing, nor more than oneself.
 */
export function careAt(sociability: number, worth: number): number {
  return Math.min(1, Math.max(0, VILLAGE_SHARE * sociability * (1 + worth / CARE_POINTS)));
}

/** How much a villager counts what happens to someone, against 1 for itself. It follows what they have been worth to it. */
export function careFor(world: World, v: Villager, id: number): number {
  if (id === v.id) return 1;
  const tie = world.careByTie ? v.mind.beliefs.ties.find((t) => t.id === id) : undefined;
  return careAt(v.traits.sociability, tie ? worthSoFar(tie) : 0);
}

/**
 * How much it cares on average for others when it can't say for whom: for all the others in the village, or for those
 * of them in `among`. As for a stranger if there are none.
 */
export function usualCare(world: World, v: Villager, among: (x: Villager) => boolean = () => true): number {
  const own = villageNumber(world, v);
  const counts = (x: Villager) => x.alive && x.id !== v.id && villageNumber(world, x) === own && among(x);
  const stranger = careAt(v.traits.sociability, 0);
  if (!world.careByTie) return stranger;
  let n = 0;
  for (const x of world.villagers) if (counts(x)) n += 1;
  if (n === 0) return stranger;
  let more = 0;
  for (const tie of v.mind.beliefs.ties) {
    const x = villagerById(world, tie.id);
    if (x && counts(x)) more += careAt(v.traits.sociability, worthSoFar(tie)) - stranger;
  }
  return stranger + more / n;
}

/** How much hungrier walking so many cells makes it, as it knows itself. */
export function hungerOfWalk(v: Villager, cells: number): number {
  return (cells / WALK_PER_TICK) * known(v.mind.beliefs.hungerPerTick);
}

/** Who did it most good so far, most first: of all it keeps in mind, or of those in `among`. */
export function closest(v: Villager, among: (id: number) => boolean = () => true): Tie[] {
  return v.mind.beliefs.ties
    .filter((tie) => among(tie.id))
    .map((tie) => ({ tie, worth: worthSoFar(tie) }))
    .filter(({ worth }) => worth > 0)
    .sort((a, b) => b.worth - a.worth)
    .slice(0, CLOSEST_KEPT)
    .map(({ tie }) => tie);
}
