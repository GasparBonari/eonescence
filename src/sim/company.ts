/**
 * Company (docs/BRIEF.md §3, company): a need, like warmth. Alone it falls; with
 * someone it changes by whose company it is. Two people suit each other by how
 * close their hidden natures are, and the better they know each other the more
 * it does, good or bad. Nobody is good company every day.
 *
 * None of that is told to anyone. A villager only feels its need rise or fall,
 * and keeps what each person's company has done for it (ties.ts). By that
 * it chooses whom of those near it to turn to, and whom to go and see.
 */
import {
  ALONE_PER_DAY,
  BABY_SIZE,
  CHILD_ALONE_PER_DAY,
  GROWN_UP_FOR_CHILD_PER_DAY,
  KNOWING_HALF_DAYS,
  KNOWING_MOST,
  COMPANY_BEST_PER_DAY,
  COMPANY_INTERVAL_TICKS,
  COMPANY_MOOD_PER_DAY,
  COMPANY_RADIUS,
  COMPANY_WORST_PER_DAY,
  LONELINESS_COST,
  RANDOM_TRY_CHANCE,
  TICKS_PER_DAY,
  VISIT_MAX_DISTANCE,
  VISIT_TICKS,
  FACT_MEMORY,
} from './constants';
import { known, observe, WALK_PER_TICK } from './activity';
import { isBaby } from './ages';
import { dreadOf, sitWithIll } from './catching';
import { isChild, sizeOf } from './childhood';
import { noteCompany } from './diary';
import { cellAt, cellDistance, cellsApart } from './grid';
import { homeDoor } from './homes';
import { villagerById } from './people';
import { deriveRng, nextFloat, nextInt, nextRange } from './rng';
import { partOf } from './terrain';
import { experience } from './ties';
import type { Beliefs, Fact, Villager, World } from './types';
import { villageNumber } from './village';
import { inEarshot, isAsleep } from './villager';

/** What a villager brings to company, hidden like its talents: where it stands on a circle of natures, 0–1. */
export function createNature(seed: string, id: number): number {
  return nextFloat(deriveRng(seed, `nature/${id}`));
}

const fact = (): Fact => ({ mean: 0, count: 0 });

export function createCompanySense(): Beliefs['company'] {
  return { alone: fact(), usual: fact(), anyone: fact() };
}

/** What a day of `other`'s company does for `v` when they have just met, in points: the closer their natures, the more. The same both ways. */
export function worthOf(v: Villager, other: Villager): number {
  const apart = Math.abs(v.nature - other.nature);
  const closeness = 1 - 2 * Math.min(apart, 1 - apart);
  return COMPANY_WORST_PER_DAY + (COMPANY_BEST_PER_DAY - COMPANY_WORST_PER_DAY) * closeness;
}

/** How well `v` has got to know someone, as how many times as much their company does by now. It goes by the days it remembers with them, `as` a baby or since. */
function knowing(v: Villager, other: Villager, as: 'baby' | 'company'): number {
  const days = v.mind.beliefs.ties.find((t) => t.id === other.id)?.[as]?.count ?? 0;
  return 1 + ((KNOWING_MOST - 1) * days) / (days + KNOWING_HALF_DAYS);
}

/**
 * What a day of `other`'s company does for `v` now, but for their mood: more, good or bad, the better `v` knows them.
 * A baby suits anyone who holds it or sits by it. A child takes people as they come, however well it knows them: other
 * children and babies do it as much good as anyone can on the day they meet, and any grown-up some.
 */
export function companyOf(world: World, v: Villager, other: Villager): number {
  const baby = isBaby(other, world.tick);
  if (isChild(world, v))
    return baby || isChild(world, other)
      ? COMPANY_BEST_PER_DAY
      : Math.max(GROWN_UP_FOR_CHILD_PER_DAY, worthOf(v, other));
  return baby ? COMPANY_BEST_PER_DAY * knowing(v, other, 'baby') : worthOf(v, other) * knowing(v, other, 'company');
}

/** How far a day alone lets it fall: the smaller a child, the further. */
export function alonePerDay(world: World, v: Villager): number {
  const small = (1 - sizeOf(world, v)) / (1 - BABY_SIZE);
  return ALONE_PER_DAY + (CHILD_ALONE_PER_DAY - ALONE_PER_DAY) * small;
}

/** Once a day everyone gets up in some mood: a stream for each day, so nothing has to be kept. */
export function wakeUp(world: World): void {
  if (world.tick % TICKS_PER_DAY !== 0) return;
  for (const v of world.villagers)
    if (v.alive) v.mood = nextRange(deriveRng(world.seed, `mood/${v.id}/${world.tick / TICKS_PER_DAY}`), -1, 1);
}

/** What a villager expects of a day of someone's company: what it has done so far, or else what anyone's has. */
export function expectedCompany(world: World, v: Villager, other: Villager): number {
  if (world.told.includes('company')) return companyOf(world, v, other);
  const { ties, company } = v.mind.beliefs;
  let at = ties.findIndex((t) => t.id === other.id);
  // Headless comparison only: it goes by what it learned of somebody else it knows.
  if (at >= 0 && world.shuffledTies && ties.length > 1) at = (at + 1 + (v.id % (ties.length - 1))) % ties.length;
  // What it was like to have someone about as a baby says nothing of their company later on.
  const own = isBaby(other, world.tick) ? ties[at]?.baby : ties[at]?.company;
  return known(own ?? company.anyone, known(company.anyone));
}

/** Of those near it, whom it turns to: whoever it expects most of, less what it fears from the ill, or nobody if it would rather be alone; now and then anyone, to see. */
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
  // And whom, if nobody were ill.
  let liked: Villager | null = null;
  let likes = most;
  for (const n of near) {
    const does = expectedCompany(world, v, n);
    if (does > likes || (!liked && does === likes)) {
      liked = n;
      likes = does;
    }
    const expected = does - dreadOf(world, v, n);
    if (expected < most || (best && expected === most)) continue;
    best = n;
    most = expected;
  }
  if (liked?.sick && liked !== best) v.shuns = liked.id;
  return best;
}

/** Every COMPANY_INTERVAL_TICKS: whom it is with, and what that does for it. Asleep, nobody is lonely or good company. */
export function keepCompany(world: World, v: Villager): void {
  if (!world.company || (world.tick + v.id) % COMPANY_INTERVAL_TICKS !== 0) return;
  v.companion = null;
  v.shuns = null;
  if (isAsleep(v)) return;
  const other = turnTo(
    world,
    v,
    world.villagers.filter(
      (n) =>
        n.id !== v.id &&
        (inEarshot(world, v, n, COMPANY_RADIUS) ||
          (n.task.kind === 'held' && cellsApart(world.terrain, v, n) <= COMPANY_RADIUS)),
    ),
  );
  v.companion = other?.id ?? null;
  if (other?.sick && !v.sick) sitWithIll(world, v, other, COMPANY_INTERVAL_TICKS / TICKS_PER_DAY);
  const perDay = other ? companyOf(world, v, other) + other.mood * COMPANY_MOOD_PER_DAY : -alonePerDay(world, v);
  const before = v.company;
  const days = COMPANY_INTERVAL_TICKS / TICKS_PER_DAY;
  v.company = Math.min(100, Math.max(0, before + perDay * days));
  // What it is like when it isn't out for company: seeing someone, or a child staying with them, is weighed against this.
  if (v.task.kind !== 'visit' && v.task.kind !== 'follow')
    observe(v.mind.beliefs.company.usual, (v.company - before) / days, days);
  // At either end of the scale it feels nothing, and learns nothing. But a baby does good to those who aren't lonely too.
  if ((v.company <= 0 || v.company >= 100) && !(other && isBaby(other, world.tick))) return;
  learn(world, v, other, perDay, days);
}

function learn(world: World, v: Villager, other: Villager | null, perDay: number, days: number): void {
  const sense = v.mind.beliefs.company;
  if (!other) {
    observe(sense.alone, perDay, days);
    return;
  }
  const kind = isBaby(other, world.tick) ? 'baby' : 'company';
  if (kind === 'company') observe(sense.anyone, perDay, days);
  noteCompany(v, world.tick, other.id, experience(v, other.id, kind, perDay, days));
}

// ── Visits ──────────────────────────────────────────────────────────────────

/** Points of wellbeing being this lonely costs: little at first, more and more the lonelier. */
export function lonelinessCost(company: number): number {
  return (LONELINESS_COST * (100 - company) * (100 - company)) / 100;
}

/** Someone it could go and see: awake and about, and not too far. */
export function canVisit(world: World, v: Villager, host: Villager): boolean {
  return host.id !== v.id && inEarshot(world, v, host, VISIT_MAX_DISTANCE);
}

export interface Visit {
  host: Villager;
  /** What it expects a day of this company to do for it, and the ticks to get there. */
  expected: number;
  walk: number;
}

/** Whom it would go and see: where it expects most for its time, the walk and what it fears from the ill included. Null if there is nobody. */
export function bestVisit(world: World, v: Villager): Visit | null {
  const usual = known(v.mind.beliefs.company.usual);
  let best: Visit | null = null;
  let most = -Infinity;
  for (const host of world.villagers) {
    if (!canVisit(world, v, host)) continue;
    const walk = cellsApart(world.terrain, v, host) / WALK_PER_TICK;
    const expected = expectedCompany(world, v, host);
    const worth = ((expected - dreadOf(world, v, host) - usual) * VISIT_TICKS) / (walk + VISIT_TICKS);
    if (worth <= most) continue;
    best = { host, expected, walk };
    most = worth;
  }
  return best;
}

/** Whom it sets out to see: the one its plan was about, or now and then anyone near enough, to see what they are like. */
export function chooseHost(world: World, v: Villager): Villager | null {
  if (nextFloat(v.companyRng) >= RANDOM_TRY_CHANCE) return bestVisit(world, v)?.host ?? null;
  const all = world.villagers.filter((n) => canVisit(world, v, n));
  return all[nextInt(v.companyRng, Math.max(1, all.length))] ?? null;
}

/** Whoever it is visiting, if they are still up and about. */
export function hostOf(world: World, v: Villager): Villager | null {
  if (v.task.kind !== 'visit') return null;
  const host = villagerById(world, v.task.hostId);
  return host?.alive && !isAsleep(host) ? host : null;
}

// ── Visits to other villages ────────────────────────────────────────────────

export interface Trip extends Visit {
  /** Ticks it means to stay. */
  stay: number;
  /** Points a day it expects of the whole trip, against staying at home. */
  worth: number;
}

/** Whether two people are in the same part of the land. */
export const inSamePart = ({ terrain }: World, a: Villager, b: Villager) =>
  partOf(terrain, cellAt(terrain, a.x, a.z)) === partOf(terrain, cellAt(terrain, b.x, b.z));

/**
 * Whom it would go and see in another village: of those it knows, whoever the trip would do it most good for its days.
 * Until it knows from trips of its own what those come to, it goes by what being alone does to it on the way there and
 * back, and what they do for it in between. Where people live is known; whether they are in, only in their part of the land.
 */
export function bestTrip(world: World, v: Villager): Trip | null {
  const { terrain, villages, tick } = world;
  if (villages.length < 2) return null;
  const own = villageNumber(world, v);
  const { ties, company, mornings, trips } = v.mind.beliefs;
  const usual = lonelinessCost(known(mornings.company, v.company));
  const alone = known(company.alone);
  const sure = Math.min(1, trips.count / FACT_MEMORY);
  const every = TICKS_PER_DAY / 4;
  let best: Trip | null = null;
  for (const { id } of ties) {
    const host = villagerById(world, id);
    if (!host?.alive || isBaby(host, tick) || villageNumber(world, host) === own) continue;
    const door = homeDoor(world, host);
    const here = cellAt(terrain, v.x, v.z);
    if (partOf(terrain, here) === partOf(terrain, door) && !inSamePart(world, v, host)) continue;
    const walk = cellDistance(terrain, here, door) / WALK_PER_TICK;
    // A guess: as long as the way there took.
    const stay = Math.max(VISIT_TICKS, walk);
    const expected = expectedCompany(world, v, host);
    let level = v.company;
    let gained = 0;
    let times = 0;
    for (let t = 0; t < walk + stay + walk; t += every) {
      const perDay = t >= walk && t < walk + stay ? expected : alone;
      level = Math.min(100, Math.max(0, level + (perDay * every) / TICKS_PER_DAY));
      gained += usual - lonelinessCost(level);
      times += 1;
    }
    const worth = (1 - sure) * (gained / times) * v.traits.sociability + sure * trips.mean;
    if (best && worth <= best.worth) continue;
    best = { host, expected, walk, stay, worth };
  }
  return best;
}
