/**
 * Moving away (docs/ROADMAP.md, 3.5). The land has several parts, with room for
 * a village in each. Whoever has come by another one remembers how full the
 * bushes were there, whoever lives somewhere knows what a day of it comes to,
 * and they tell each other. Every morning each grown-up weighs living where it
 * knows something of against staying, by that alone: what the land would do for
 * it, the home it gives up, starving on the way, and the people it would leave
 * or go to. Nobody is sent, and whoever has left weighs coming back in the same
 * way.
 *
 * They talk it over: whoever would only go if a friend came along goes if the
 * friend does. Children go with their parents. On the way everyone still
 * chooses what to do as ever, and they may turn back.
 */
import { homePlace, known, mealTicks, observe, spared, starvingToll, WALK_PER_TICK, wellbeing } from './activity';
import { isBaby, isUp } from './ages';
import { bearerOf } from './babies';
import { bushChance, isBush } from './bushes';
import { isChild } from './childhood';
import { lonelinessCost } from './company';
import {
  BUILDING_HORIZON_DAYS,
  FACT_MEMORY,
  LONG_HORIZON_DAYS,
  LOOKS_TO_TELL,
  PATCH_CAPACITY,
  SEASON_DAYS,
  TICKS_PER_DAY,
  YEAR_DAYS,
} from './constants';
import { record } from './diary';
import { foundVillage, settle } from './founding';
import { cellAt, cellDistance } from './grid';
import { homeDoor, parentsAtHome } from './homes';
import { villagerById } from './people';
import { seasonOf } from './seasons';
import { experienceOf } from './talk';
import { partOf } from './terrain';
import { worthSoFar } from './ties';
import {
  SEASONS,
  type Beliefs,
  type Fact,
  type LandFacts,
  type MoveChoice,
  type Tie,
  type Villager,
  type World,
} from './types';
import { villageNumber, villageOf } from './village';

/** The part of the land its village is in. */
export const homePart = (world: World, v: Villager) => partOf(world.terrain, villageOf(world, v).places.plaza);

export const villageIn = (world: World, part: number) =>
  world.villages.findIndex((o) => partOf(world.terrain, o.places.plaza) === part);

/** Where people live in a part of the land, or would if anybody did. */
function siteIn(world: World, part: number): number {
  const { terrain, villages } = world;
  return (
    villages[villageIn(world, part)]?.places.plaza ?? terrain.wilds.find((w) => partOf(terrain, w.site) === part)!.site
  );
}

/** Points that speak for going, all told. */
export const moveWorth = (m: MoveChoice | null) => (m ? m.land + m.home + m.walk + m.people : 0);

/** Ticks to walk to where it means to live. */
export function moveTicks(world: World, v: Villager): number {
  const { move } = v.mind;
  if (!move) return 0;
  return cellDistance(world.terrain, siteIn(world, move.to), cellAt(world.terrain, v.x, v.z)) / WALK_PER_TICK;
}

// ── What it finds out ───────────────────────────────────────────────────────

/** What everyone learns from yesterday: how they were, what the bushes they had news of held, and how a day went for the people where they live. */
function learnFromYesterday(world: World): void {
  const { tick, terrain, patches } = world;
  const season = seasonOf(world);
  const days = world.villages.map(() => ({ points: 0, people: 0 }));
  const there: Villager[] = [];
  for (const v of world.villagers) {
    if (!v.alive || isBaby(v, tick)) continue;
    const { mornings, lands, trips } = v.mind.beliefs;
    const lost = v.healthLost - v.mind.lostBefore;
    v.mind.lostBefore = v.healthLost;
    const away = partOf(terrain, cellAt(terrain, v.x, v.z)) !== homePart(world, v);
    const today = pointsOf(v, v.hunger, v.energy, v.company, lost);
    if (!away && v.mind.current !== 'travel') v.mind.trip = null;
    if (v.mind.trip === null) {
      observe(mornings.hunger, v.hunger);
      observe(mornings.energy, v.energy);
      observe(mornings.company, v.company);
    } else {
      const { hunger, energy, company } = mornings;
      const usual = pointsOf(v, known(hunger, v.hunger), known(energy, v.energy), known(company, v.company), 0);
      observe(trips, today - usual);
    }
    for (const m of v.memory) {
      const patch = patches[m.patchId]!;
      if (isBush(patch) && tick - m.tickSeen < TICKS_PER_DAY)
        observe(lands[partOf(terrain, patch.cell)]!.berries[season], m.portionsSeen);
    }
    // A day spent somewhere else says nothing of either place, and nor do the first ones after a long walk.
    const { move, settled } = v.mind;
    if (move?.goes || (settled !== null && tick - settled < LONG_HORIZON_DAYS * TICKS_PER_DAY)) continue;
    if (away) continue;
    const day = days[villageNumber(world, v)]!;
    day.points += today;
    day.people += 1;
    there.push(v);
  }
  // As word of who is ill does, word of how everyone is gets round the village.
  for (const v of there) {
    const { points, people } = days[villageNumber(world, v)]!;
    observe(v.mind.beliefs.lands[homePart(world, v)]!.days[season], points / people);
  }
}

/** Points a day of having this much company costs it. */
const lonely = (v: Villager, company: number) => lonelinessCost(company) * v.traits.sociability;

/** What a day comes to that ends like this and cost so much health. */
const pointsOf = (v: Villager, hunger: number, energy: number, company: number, lost: number) =>
  wellbeing(hunger, energy, -lost, v.traits.restfulness) - lonely(v, company);

// ── Weighing it ─────────────────────────────────────────────────────────────

/**
 * Points a day it expects bushes with `there` portions to spare it against bushes with `here`: by what it has learned
 * of how likely a trip is to end with food, it eats that much sooner or later.
 */
function fullerBushes(b: Beliefs, here: number, there: number): number {
  const chance = (portions: number) =>
    Math.max(0.05, (bushChance(b.bushes.amber, portions, 0) + bushChance(b.bushes.violet, portions, 0)) / 2);
  const sooner = mealTicks(b) * (1 - chance(here) / chance(there));
  // Hunger costs 0.2–1 point a point, as in what stored grain is worth.
  return sooner * known(b.hungerPerTick) * 0.5;
}

/** How far it trusts what it knows of two places, from 0 to 1: in full once it, or whoever found it out, has seen each so many times. */
function trust(here: Fact, there: Fact, times: number): number {
  return Math.min(1, experienceOf(here) / times, experienceOf(there) / times);
}

/** What someone has done for it a day since it has known people here, beyond what anyone's company does. */
function worthADay(world: World, v: Villager, tie: Tie): number {
  const { company, sky } = v.mind.beliefs;
  const days = Math.max(1, (world.tick - sky.since) / TICKS_PER_DAY);
  const anyone = (tie.company?.count ?? 0) * known(company.anyone);
  return (worthSoFar(tie) - anyone) / days;
}

/** How many live in each village this morning, and how many of them are grown up. */
function takeCensus(world: World) {
  const census = world.villages.map(() => ({ people: 0, grownUps: 0 }));
  for (const v of world.villagers) {
    if (!v.alive) continue;
    const village = census[villageNumber(world, v)]!;
    village.people += 1;
    if (!isChild(world, v)) village.grownUps += 1;
  }
  return census;
}

/** The grown-ups who mean to go, by id, with the part they go to; and how many of each village go to each part. */
interface Goers {
  to: Map<number, number>;
  from: number[][];
}

/** The children there are, each with whoever brings it up at home. */
const familiesOf = (world: World) =>
  world.villagers
    .filter((c) => c.alive && isChild(world, c))
    .map((child) => ({ child, parents: parentsAtHome(world, child) }));

type Families = ReturnType<typeof familiesOf>;

/** The children who go with it: those it brings up, unless another parent at home stays. */
const childrenWith = (families: Families, v: Villager, goes: (p: Villager) => boolean) =>
  families
    .filter(({ parents }) => parents.includes(v) && parents.every((p) => p === v || goes(p)))
    .map(({ child }) => child);

/**
 * Weighs living in another part of the land, for each lot of people who might go there. What doesn't depend on the part
 * or on them is reckoned once. Without `goers`, everyone it likes comes along, and it doesn't think of having to share
 * the bushes.
 */
function weigherOf(world: World, v: Villager, census: ReturnType<typeof takeCensus>, families: Families) {
  const b = v.mind.beliefs;
  const { hunger: hungers, energy: energies, company: companies } = b.mornings;
  const here = b.lands[homePart(world, v)]!;
  const own = villageNumber(world, v);
  const { people, grownUps } = census[own]!;
  const everyoneElse = census.reduce((n, c) => n + c.grownUps, -1);
  const place = homePlace(world, v);
  const at = cellAt(world.terrain, v.x, v.z);
  const hunger = known(hungers, v.hunger);
  const energy = known(energies, v.energy);
  const usual = known(companies, v.company);
  const rested = wellbeing(hunger, energy, 0, v.traits.restfulness);
  const outside = spared(world, v, 'outside', place, 1);
  // On the way it gets hungry and tired, which takes as long to make up for, and it is out in whatever weather comes.
  const walkTo = (cell: number) => {
    const ticks = cellDistance(world.terrain, cell, at) / WALK_PER_TICK;
    const wornOut = wellbeing(
      Math.min(100, hunger + known(b.hungerPerTick) * ticks),
      Math.max(0, energy - known(b.activePerTick) * ticks),
      0,
      v.traits.restfulness,
    );
    return (ticks / TICKS_PER_DAY) * (rested - wornOut + outside) + starvingToll(world, v, hunger, ticks);
  };
  // Once it has set out, going home is a walk too.
  const walkHome = walkTo(homeDoor(world, v));
  const friends = b.ties.flatMap((tie) => {
    const x = villagerById(world, tie.id);
    if (!x?.alive) return [];
    // A child comes along if whoever brings it up does.
    const parents = families.find((f) => f.child === x)?.parents ?? [];
    return [
      { goesWith: parents.length > 0 ? parents : [x], village: villageNumber(world, x), day: worthADay(world, v, tie) },
    ];
  });

  return (to: number) => {
    const there = b.lands[to]!;
    const village = villageIn(world, to);
    const settled = census[village]?.grownUps ?? 0;
    let unlived = 0;
    // Land stays what it is: the whole coming year counts.
    const seasons = SEASONS.map((season) => {
      // What living there is like counts for more than what it looks like, once it is known well enough. Of a season it
      // knows nothing of, it expects no difference.
      const lived = trust(here.days[season], there.days[season], FACT_MEMORY);
      const seen = trust(here.berries[season], there.berries[season], LOOKS_TO_TELL) * (1 - lived);
      unlived += (1 - lived) / SEASONS.length;
      return {
        days: SEASON_DAYS * lived * (there.days[season].mean - here.days[season].mean),
        seen: SEASON_DAYS * seen,
        here: here.berries[season].mean,
        there: there.berries[season].mean,
        // It knows what so many people leave on the bushes at home.
        eaten: (PATCH_CAPACITY - here.berries[season].mean) / people,
      };
    });
    // Another cottage takes a while, and so do new friends.
    const home = place === 'cottage' ? -spared(world, v, 'tent', place, BUILDING_HORIZON_DAYS * unlived) : 0;
    const walk = walkHome - walkTo(siteIn(world, to));

    return (goers?: Goers): MoveChoice => {
      const self = goers?.to.get(v.id) === to ? 1 : 0;
      const going = goers ? goers.from.reduce((n, from) => n + (from[to] ?? 0), 0) - self : 0;
      const neighboursGoing = goers ? (goers.from[own]?.[to] ?? 0) - self : 0;
      const others = goers ? going + settled : everyoneElse;
      let land = 0;
      for (const season of seasons) {
        land += season.days;
        if (season.seen === 0) continue;
        // The more go, the less is left there, and the more here.
        const left = season.here + (goers ? season.eaten * neighboursGoing : 0);
        const found = Math.max(0, season.there - (goers ? season.eaten * (going + 1) : 0));
        land += season.seen * fullerBushes(b, left, found);
      }
      // Until it has lived there, it expects less company the fewer people there are, and none at all with nobody there.
      const expected = Math.min(100, usual * Math.sqrt(others / Math.max(1, grownUps - 1)));
      const company = (lonely(v, usual) - lonely(v, expected)) * unlived * YEAR_DAYS;
      // And what a day without those it leaves, and with those it goes to, would do to it.
      let change = 0;
      for (const friend of friends) {
        if (friend.village === village) change += friend.day;
        else if (friend.village === own && goers && !friend.goesWith.every((p) => p === v || goers.to.get(p.id) === to))
          change -= friend.day;
      }
      const withFriends = Math.min(100, Math.max(0, usual + change));
      const people = company + (lonely(v, usual) - lonely(v, withFriends)) * BUILDING_HORIZON_DAYS;
      return { tick: world.tick, to, land, home, walk, people, others, goes: false };
    };
  };
}

const knowsOf = ({ berries, days }: LandFacts) => SEASONS.some((s) => berries[s].count > 0 || days[s].count > 0);

/** Every morning, before anyone gets up: what yesterday was like, and who wants to live elsewhere. */
export function thinkOfLeaving(world: World): void {
  const { tick, terrain, villagers, villages } = world;
  if (tick % TICKS_PER_DAY !== 0 || terrain.wilds.length === 0 || world.activityPolicy !== 'learning') return;
  learnFromYesterday(world);

  const census = takeCensus(world);
  const families = familiesOf(world);
  const babies = families.filter(({ child }) => isBaby(child, tick));
  // Each part someone knows anything of, but its own.
  const minds = villagers
    .filter((v) => isUp(v, tick) && !isChild(world, v))
    .map((v) => {
      const home = homePart(world, v);
      const { lands } = v.mind.beliefs;
      const known = lands.map((_, to) => to).filter((to) => to !== home && knowsOf(lands[to]!));
      const weigher = known.length > 0 ? weigherOf(world, v, census, families) : null;
      const parts = known.map((to) => ({ to, weigh: weigher!(to) }));
      const own = babies.filter(({ parents }) => parents.includes(v)).length;
      return { v, village: villageNumber(world, v), parts, babies: own, worth: 0 };
    });
  const best = (parts: (typeof minds)[number]['parts'], goers?: Goers) => {
    const choices = parts.map(({ weigh }) => weigh(goers));
    return choices.reduce<MoveChoice | null>((a, c) => (!a || moveWorth(c) > moveWorth(a) ? c : a), null);
  };

  // First each thinks of whoever it likes as coming along. Then they talk it over: whoever cares least to go with just
  // those who do drops out, until everyone left wants to.
  const goers: Goers = { to: new Map(), from: villages.map(() => []) };
  const meansToGo = (v: Villager, village: number, to: number, goes: boolean) => {
    const from = goers.from[village]!;
    from[to] = (from[to] ?? 0) + (goes ? 1 : -1);
    if (goes) goers.to.set(v.id, to);
    else goers.to.delete(v.id);
  };
  for (const { v, village, parts } of minds) {
    const choice = best(parts);
    if (choice && moveWorth(choice) > 0) meansToGo(v, village, choice.to, true);
  }
  const goesTo = (to: number) => (p: Villager) => goers.to.get(p.id) === to;
  let changed: number | null = null;
  for (;;) {
    let least: (typeof minds)[number] | null = null;
    for (const m of minds) {
      const to = goers.to.get(m.v.id);
      if (to === undefined) continue;
      if (changed === null || changed === to) {
        // Nobody can carry two babies.
        const tooMany = m.babies > 1 && childrenWith(babies, m.v, goesTo(to)).length > 1;
        m.worth = tooMany ? -Infinity : moveWorth(m.parts.find((p) => p.to === to)!.weigh(goers));
      }
      if (m.worth <= (least?.worth ?? 0)) least = m;
    }
    if (!least) break;
    changed = goers.to.get(least.v.id)!;
    meansToGo(least.v, least.village, changed, false);
  }

  const nameIn = (part: number) => villages[villageIn(world, part)]?.name ?? null;
  const children = new Map<number, MoveChoice>();
  for (const { v, parts } of minds) {
    const to = goers.to.get(v.id);
    const choice = best(to === undefined ? parts : parts.filter((p) => p.to === to), goers);
    if (choice) choice.goes = to !== undefined;
    const before = v.mind.move;
    v.mind.move = choice;
    if (choice?.goes) for (const c of childrenWith(families, v, goesTo(choice.to))) children.set(c.id, choice);
    if (choice?.goes === before?.goes && (!choice?.goes || choice.to === before?.to)) continue;
    if (choice?.goes) {
      record(v, { tick, kind: 'leaving', village: nameIn(choice.to), others: choice.others });
    } else if (before?.goes) record(v, { tick, kind: 'staying', village: nameIn(before.to) });
    else continue;
    v.mind.interrupted = true;
  }
  for (const c of villagers) {
    if (!c.alive || minds.some((m) => m.v === c)) continue;
    // Its home may be there already, while it is still on the way.
    if (c.mind.move?.goes && homePart(world, c) === c.mind.move.to) continue;
    const move = children.get(c.id);
    c.mind.move = move ? { ...move } : null;
  }
}

// ── Going ───────────────────────────────────────────────────────────────────

/** Where it goes next: to a baby of its home that comes too and that nobody who goes has in their arms, or else to where it will live. */
export function nextStop(world: World, v: Villager): { cell: number; baby: Villager | null } {
  const move = v.mind.move!;
  const baby = isChild(world, v)
    ? undefined
    : world.villagers.find(
        (b) =>
          b.alive &&
          isBaby(b, world.tick) &&
          b.home === v.home &&
          b.mind.move?.goes &&
          b.mind.move.to === move.to &&
          !bearerOf(world, b)?.mind.move?.goes,
      );
  if (baby && v.carrying !== 'baby') return { cell: cellAt(world.terrain, baby.x, baby.z), baby };
  return { cell: siteIn(world, move.to), baby: null };
}

/** It is where it wants to live: it makes its home there, with the children who go with it, or founds a village if there is none. False if it can't right now. */
export function settleDown(world: World, v: Villager): boolean {
  const { move } = v.mind;
  if (!move) return false;
  if (homePart(world, v) !== move.to) {
    const goes = (x: Villager) => x.mind.move?.goes === true && x.mind.move.to === move.to;
    const children = isChild(world, v) ? [] : childrenWith(familiesOf(world), v, goes).filter(goes);
    const household = [v, ...children];
    const village = villageIn(world, move.to);
    const coming = world.villagers.filter((x) => x.alive && goes(x) && !household.includes(x)).length;
    const done =
      village >= 0
        ? settle(world, household, village)
        : foundVillage(world, [household], siteIn(world, move.to), coming) !== null;
    if (!done) return false;
    for (const c of children) {
      c.mind.settled = world.tick;
      if (bearerOf(world, c)) c.mind.move = null;
    }
  }
  v.mind.move = null;
  v.mind.settled = world.tick;
  return true;
}
