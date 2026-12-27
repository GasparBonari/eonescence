/**
 * Company (docs/BRIEF.md §3, company): a need, like warmth. Alone it falls; with
 * someone it changes by whose company it is. Two people suit each other by how
 * close their hidden natures are, and nobody is good company every day.
 *
 * None of that is told to anyone. A villager only feels its need rise or fall,
 * and keeps what each person's company has done for it (Beliefs.company). By that
 * it chooses whom of those near it to turn to, and whom to go and see.
 */
import {
  ALONE_PER_DAY,
  CLOSEST_KEPT,
  COMPANIONS_KNOWN,
  COMPANY_BEST_PER_DAY,
  COMPANY_INTERVAL_TICKS,
  COMPANY_MOOD_PER_DAY,
  COMPANY_RADIUS,
  COMPANY_WORST_PER_DAY,
  LONELINESS_COST,
  RANDOM_TRY_CHANCE,
  TELLING_DAYS,
  TICKS_PER_DAY,
  VISIT_MAX_DISTANCE,
  VISIT_TICKS,
} from './constants';
import { known, observe, WALK_PER_TICK } from './activity';
import { noteCompany } from './diary';
import { cellsApart } from './grid';
import { villagerById } from './people';
import { deriveRng, nextFloat, nextInt, nextRange } from './rng';
import type { Beliefs, Closest, Fact, Villager, World } from './types';
import { inEarshot, isAsleep } from './villager';

/** What a villager brings to company, hidden like its talents: where it stands on a circle of natures, 0–1. */
export function createNature(seed: string, id: number): number {
  return nextFloat(deriveRng(seed, `nature/${id}`));
}

const fact = (): Fact => ({ mean: 0, count: 0 });

export function createCompanySense(): Beliefs['company'] {
  return { alone: fact(), usual: fact(), anyone: fact(), people: [] };
}

/** What a day of `other`'s company usually does for `v`, in points: the closer their natures, the more. The same both ways. */
export function worthOf(v: Villager, other: Villager): number {
  const apart = Math.abs(v.nature - other.nature);
  const closeness = 1 - 2 * Math.min(apart, 1 - apart);
  return COMPANY_WORST_PER_DAY + (COMPANY_BEST_PER_DAY - COMPANY_WORST_PER_DAY) * closeness;
}

/** Once a day everyone gets up in some mood: a stream for each day, so nothing has to be kept. */
export function wakeUp(world: World): void {
  if (world.tick % TICKS_PER_DAY !== 0) return;
  for (const v of world.villagers)
    if (v.alive) v.mood = nextRange(deriveRng(world.seed, `mood/${v.id}/${world.tick / TICKS_PER_DAY}`), -1, 1);
}

/** What a villager expects of a day of someone's company: what it has done so far, or else what anyone's has. */
export function expectedCompany(world: World, v: Villager, other: Villager): number {
  if (world.told.includes('company')) return worthOf(v, other);
  const { people, anyone } = v.mind.beliefs.company;
  let at = people.findIndex((p) => p.id === other.id);
  // Headless comparison only: it goes by what it learned of somebody else it knows.
  if (at >= 0 && world.shuffledTies && people.length > 1) at = (at + 1 + (v.id % (people.length - 1))) % people.length;
  return known(people[at] ?? anyone, known(anyone));
}

/** Of those near it, whom it turns to: whoever it expects most of, or nobody if it would rather be alone; now and then anyone, to see. */
function turnTo(world: World, v: Villager, near: readonly Villager[]): Villager | null {
  if (near.length === 0) return null;
  if (v.task.kind === 'visit') {
    const { hostId } = v.task;
    const host = near.find((n) => n.id === hostId);
    if (host) return host;
  }
  if (nextFloat(v.companyRng) < RANDOM_TRY_CHANCE) return near[nextInt(v.companyRng, near.length)]!;
  let best: Villager | null = null;
  let most = known(v.mind.beliefs.company.alone);
  for (const n of near) {
    const expected = expectedCompany(world, v, n);
    if (expected < most || (best && expected === most)) continue;
    best = n;
    most = expected;
  }
  return best;
}

/** Every COMPANY_INTERVAL_TICKS: whom it is with, and what that does for it. Asleep, nobody is lonely or good company. */
export function keepCompany(world: World, v: Villager): void {
  if (!world.company || (world.tick + v.id) % COMPANY_INTERVAL_TICKS !== 0) return;
  v.companion = null;
  if (isAsleep(v)) return;
  const other = turnTo(
    world,
    v,
    world.villagers.filter((n) => n.id !== v.id && inEarshot(v, n, COMPANY_RADIUS)),
  );
  v.companion = other?.id ?? null;
  const perDay = other ? worthOf(v, other) + other.mood * COMPANY_MOOD_PER_DAY : -ALONE_PER_DAY;
  const before = v.company;
  const days = COMPANY_INTERVAL_TICKS / TICKS_PER_DAY;
  v.company = Math.min(100, Math.max(0, before + perDay * days));
  if (v.task.kind !== 'visit') observe(v.mind.beliefs.company.usual, (v.company - before) / days, days);
  // At either end of the scale it feels nothing, and learns nothing.
  if (v.company <= 0 || v.company >= 100) return;
  learn(world, v, other, perDay, days);
}

function learn(world: World, v: Villager, other: Villager | null, perDay: number, days: number): void {
  const sense = v.mind.beliefs.company;
  if (!other) {
    observe(sense.alone, perDay, days);
    return;
  }
  observe(sense.anyone, perDay, days);
  let person = sense.people.find((p) => p.id === other.id);
  if (!person) {
    // It has room for so many. Whoever is most like anyone else to it is forgotten: that costs it least.
    if (sense.people.length >= COMPANIONS_KNOWN) {
      const matters = (p: Fact) => Math.abs(p.mean - sense.anyone.mean);
      sense.people.splice(
        sense.people.reduce((least, p, i, all) => (matters(p) < matters(all[least]!) ? i : least), 0),
        1,
      );
    }
    person = { id: other.id, ...fact() };
    sense.people.push(person);
  }
  observe(person, perDay, days);
  noteCompany(v, world.tick, person);
}

/** Whose company did it most good so far, most first. */
export function closest({ mind }: Villager): Closest[] {
  return mind.beliefs.company.people
    .filter((p) => p.count >= TELLING_DAYS && p.mean > 0)
    .sort((a, b) => b.mean - a.mean)
    .slice(0, CLOSEST_KEPT)
    .map((p) => ({ id: p.id, perDay: p.mean, days: p.count }));
}

// ── Visits ──────────────────────────────────────────────────────────────────

/** Points of wellbeing being this lonely costs: little at first, more and more the lonelier. */
export function lonelinessCost(company: number): number {
  return (LONELINESS_COST * (100 - company) * (100 - company)) / 100;
}

/** Someone it could go and see: awake and about, and not too far. */
export function canVisit(v: Villager, host: Villager): boolean {
  return host.id !== v.id && inEarshot(v, host, VISIT_MAX_DISTANCE);
}

export interface Visit {
  host: Villager;
  /** What it expects a day of this company to do for it, and the ticks to get there. */
  expected: number;
  walk: number;
}

/** Whom it would go and see: where it expects most for its time, the walk included. Null if there is nobody. */
export function bestVisit(world: World, v: Villager): Visit | null {
  const usual = known(v.mind.beliefs.company.usual);
  let best: Visit | null = null;
  let most = -Infinity;
  for (const host of world.villagers) {
    if (!canVisit(v, host)) continue;
    const walk = cellsApart(v, host) / WALK_PER_TICK;
    const expected = expectedCompany(world, v, host);
    const worth = ((expected - usual) * VISIT_TICKS) / (walk + VISIT_TICKS);
    if (worth <= most) continue;
    best = { host, expected, walk };
    most = worth;
  }
  return best;
}

/** Whom it sets out to see: the one its plan was about, or now and then anyone near enough, to see what they are like. */
export function chooseHost(world: World, v: Villager): Villager | null {
  if (nextFloat(v.companyRng) >= RANDOM_TRY_CHANCE) return bestVisit(world, v)?.host ?? null;
  const all = world.villagers.filter((n) => canVisit(v, n));
  return all[nextInt(v.companyRng, Math.max(1, all.length))] ?? null;
}

/** Whoever it is visiting, if they are still up and about. */
export function hostOf(world: World, v: Villager): Villager | null {
  if (v.task.kind !== 'visit') return null;
  const host = villagerById(world, v.task.hostId);
  return host?.alive && !isAsleep(host) ? host : null;
}
