/**
 * What a villager does now: eat, rest, shelter, wander, see someone (here or in another village), feed a child, stay with someone as a child, or work (build, harvest,
 * scout, heal, mend, gather firewood, bury the dead)
 * (docs/BRIEF.md §3, learning to survive). How each is done is a built-in
 * skill (villager.ts); when to do which comes from what the villager has
 * learned.
 *
 * Each villager learns facts from its own experience and from what it sees
 * happen to neighbours (Beliefs): what a food trip brings, how fast hunger
 * rises and rest restores, how long work takes, how much health a storm or a
 * cold spell costs outside, in a tent or in a cottage, how often storms come and
 * how long they last, how often food runs short, what starving and collapsing
 * cost, how filling grain is, what herbs do. Nothing is known at the start; a
 * fact with no observations counts as nothing, except that an untried remedy
 * (a meal, a portion of grain, a dose of herbs) is hoped to work.
 *
 * At each choice it plans with those facts: for every possible activity it
 * predicts its needs a day ahead (hunger, tiredness, health) and adds the
 * longer-term payoff the facts imply (a cottage spares its residents what
 * storms cost in tents; a mended tent, what they cost in torn ones; stored
 * grain, hunger when food runs short), counting what its work does for others
 * by its sociability. It does the best, with an occasional random try;
 * something it has never done counts CURIOSITY_BONUS points more. What a building is for is known;
 * what it is worth is learned.
 *
 * An activity runs until it is done (a meal, a log cut and delivered, rested, the bad
 * weather over); the villager chooses again then, or sooner when the sky
 * changes, an instinct fires or it notices a food drop. Instincts, labelled as
 * such: a starving villager seeks food and an exhausted one rests.
 */
import {
  ACTIVITY_PERSISTENCE,
  ACTIVITY_RANDOM_TRY_CHANCE,
  BODY_SAFE_TICKS,
  BRIDGE_WOOD,
  BUILDING_HORIZON_DAYS,
  BURIAL_CARE,
  COMPANY_ENOUGH,
  CURIOSITY_BONUS,
  DAYS_KEPT,
  DIG_GRAVE_TICKS,
  COTTAGE_CAPACITY,
  COTTAGE_WOOD,
  FACT_MEMORY,
  FATIGUE_COST,
  FEED_TICKS,
  FIRE_LASTS_TICKS,
  FIRE_WOOD_CAPACITY,
  FIRE_WOOD_PER_DAY,
  FIREWOOD_LOAD,
  FIRST_GUESS_TICKS,
  FOOD_UTILITY_PER_HUNGER,
  GRAIN_HUNGER_RELIEF,
  GRANARY_CAPACITY,
  GRANARY_WOOD,
  HARM_TAIL_TICKS,
  HEAL_FROM,
  HERB_DOSES,
  ILLNESS_BANDS,
  ILLNESS_FELT_COST,
  HARVEST_BASKET,
  HEALTH_VALUE,
  INSTINCT_ENERGY,
  INSTINCT_HUNGER,
  LONG_HORIZON_DAYS,
  PLAN_HORIZON_TICKS,
  RECOVERY_MAX_HUNGER,
  REST_AT_HOME_MAX_STEPS,
  REST_UTILITY_PER_FATIGUE,
  RESTED_ENERGY,
  RULE_FIREWOOD,
  SATED_HUNGER,
  SEASON_DAYS,
  SEEN_WEIGHT,
  SHELTER_UTILITY,
  SOCIAL_NOTICE_RADIUS,
  STARVATION_HEALTH_PER_DAY,
  STARVING_HUNGER,
  TASK_PERSISTENCE_BONUS,
  TICKS_PER_DAY,
  TICKS_PER_SECOND,
  TORN_TENT,
  WOOD_LOAD,
  VISIT_TICKS,
  WALK_SPEED_PER_SECOND,
  WANDER_UTILITY,
  WORK_UTILITY,
} from './constants';
import { isBaby } from './ages';
import { babyHeldBy, feedingOf, mealSpares, needsHands, nextToFeed, walkTo } from './babies';
import { expectedCare, isChild, leaderOf, whomToFollow } from './childhood';
import { riskOf } from './catching';
import { bestTrip, bestVisit, createCompanySense, expectedCompany, lonelinessCost } from './company';
import { bridgeTicks, bridgeWorth } from './bridges';
import { freePlot, isSpreading, nextBody } from './burial';
import { noteFoundOut, noteWeather } from './diary';
import { bushChance, createBushSense, isWild, roomFor } from './bushes';
import { canLightFire } from './fire';
import { cellAt, cellDistance } from './grid';
import { foodGrowth } from './food';
import { bedShare, bedsLeft, homeDoor, homeOf, isInside, nextPlot, withWhom } from './homes';
import { isSerious } from './illness';
import { hungerCost } from './learning';
import { moveTicks, moveWorth } from './moving';
import { added, createLeft, createOthers, noteLeft } from './others';
import { cropOf, diggingTicks, diggingWorth, diggingFor } from './planting';
import { villagerById } from './people';
import { deriveRng, nextFloat, nextInt } from './rng';
import { comingSeason, seasonOf, seasonTicksLeft } from './seasons';
import { strengthOf } from './ages';
import { abilityFor, canDo, herbCure } from './skills';
import { careFor, usualCare } from './ties';
import { sameVillage, villageNumber, villageOf } from './village';
import { isAsleep } from './villager';
import {
  SEASONS,
  HERBS,
  WORK_KINDS,
  type ActivityChoice,
  type ActivityKind,
  type ActivityReason,
  type Beliefs,
  type Carried,
  type Fact,
  type HerbKind,
  type FoodKind,
  type GrainChoice,
  type LandFacts,
  type LivedDay,
  type Mind,
  type BerryColour,
  type PortionFacts,
  type Season,
  type Place,
  type PlanValue,
  type Sky,
  type Village,
  type Villager,
  type WorkKind,
  type World,
} from './types';

/** How much a villager with this ability (strength, times skill: abilityFor) carries a trip: logs, portions of grain, or doses of herbs (as many for everyone). */
export function loadOf(ability: number, item: Exclude<Carried, 'body' | 'baby'>): number {
  if (item === 'herbs') return HERB_DOSES;
  const usual = { wood: WOOD_LOAD, firewood: FIREWOOD_LOAD, grain: HARVEST_BASKET }[item];
  return Math.max(1, Math.round(usual * ability));
}

/** How much what a villager sees happen to a neighbour counts among its facts. */
export function seenWeight(v: Villager): number {
  return SEEN_WEIGHT * v.traits.intelligence;
}

const fact = (): Fact => ({ mean: 0, count: 0 });
const portionFacts = (): PortionFacts => ({ relief: fact(), illChance: fact(), illness: fact() });
const places = (): Record<Place, Fact> => ({ outside: fact(), tent: fact(), tornTent: fact(), cottage: fact() });

const seasons = (): Record<Season, Fact> => ({ spring: fact(), summer: fact(), autumn: fact(), winter: fact() });

/** Nothing known of any part of the land. A world with a single one has none to compare. */
export function createLands({ wilds }: Pick<World['terrain'], 'wilds'>): LandFacts[] {
  return wilds.length === 0
    ? []
    : Array.from({ length: wilds.length + 1 }, () => ({ berries: seasons(), days: seasons() }));
}

export function createBeliefs(tick: number, lands: LandFacts[] = []): Beliefs {
  return {
    mealRelief: fact(),
    mealTicks: fact(),
    mealSickness: fact(),
    illnessCost: Array.from({ length: ILLNESS_BANDS }, fact),
    portion: { amber: portionFacts(), violet: portionFacts() },
    bushes: createBushSense(),
    recoverResting: fact(),
    recoverActive: fact(),
    seriousResting: fact(),
    seriousActive: fact(),
    foodShortage: fact(),
    seasonGrowth: seasons(),
    hungerPerTick: fact(),
    restPerTick: fact(),
    restShared: fact(),
    pace: { road: fact(), path: fact(), open: fact() },
    activePerTick: fact(),
    workTicks: {
      buildCottage: fact(),
      buildGranary: fact(),
      buildBridge: fact(),
      harvest: fact(),
      scout: fact(),
      heal: fact(),
      mend: fact(),
      gatherWood: fact(),
      lightFire: fact(),
      bury: fact(),
      clearField: fact(),
      plantBush: fact(),
    },
    helpedPerScout: fact(),
    harm: { cold: places(), storm: places() },
    withFire: { cold: fact(), storm: fact() },
    withoutFire: { cold: fact(), storm: fact() },
    bodyIllness: fact(),
    catching: fact(),
    starvingAt: fact(),
    starvingPerDay: fact(),
    grainRelief: fact(),
    herbRelief: { yarrow: fact(), tansy: fact(), mallow: fact(), borage: fact() },
    brings: { building: fact(), farming: fact(), healing: fact(), foraging: fact() },
    firewood: { brings: fact(), others: fact() },
    others: createOthers(),
    firewoodPerDay: fact(),
    skyTicks: { clouds: fact(), cold: fact(), storm: fact() },
    collapseTicks: fact(),
    company: createCompanySense(),
    feeding: { relief: fact(), cost: fact() },
    childMeal: { relief: fact(), cost: fact() },
    fedAlong: fact(),
    ties: [],
    mornings: { hunger: fact(), energy: fact(), company: fact() },
    trips: fact(),
    planting: { field: fact(), bush: fact() },
    lands,
    sky: { since: tick, changed: null, storms: 0, coldSpells: 0, coldDays: 0, clouds: 0, cloudsThenStorm: 0 },
  };
}

/** An elder's beliefs: like anyone's, but it remembers how much food grows in each season, as firmly as one lived through. */
function createElderBeliefs(tick: number, growth: Record<Season, number>, lands?: LandFacts[]): Beliefs {
  const b = createBeliefs(tick, lands);
  for (const season of SEASONS) b.seasonGrowth[season] = { count: FACT_MEMORY, mean: growth[season] };
  return b;
}

export function createMind(
  seed: string,
  id: number,
  tick = 0,
  lands?: LandFacts[],
  remembered?: Record<Season, number>,
): Mind {
  return {
    current: null,
    lastChoice: null,
    beliefs: remembered ? createElderBeliefs(tick, remembered, lands) : createBeliefs(tick, lands),
    started: null,
    spell: null,
    rng: deriveRng(seed, `activities/${id}`),
    choices: 0,
    instincts: 0,
    skySeen: 'clear',
    interrupted: false,
    helpedSinceScout: 0,
    foundScouting: 0,
    helped: 0,
    newsTold: 0,
    factsTold: 0,
    left: createLeft(),
    tried: [],
    move: null,
    settled: null,
    trip: null,
    rounds: [],
    lostBefore: 0,
    along: { ticks: 0, points: 0 },
  };
}

/** Adds an observation: the fact moves toward it by weight / (observations so far, at most FACT_MEMORY). It is no longer only heard. */
export function observe(f: Fact, x: number, weight = 1): void {
  if (f.told) delete f.told;
  add(f, x, weight);
}

function add(f: Pick<Fact, 'mean' | 'count'>, x: number, weight: number): void {
  f.count += weight;
  f.mean += (weight * (x - f.mean)) / Math.min(f.count, FACT_MEMORY);
}

/**
 * The same for what is learned from few experiences: the fact also keeps the days that moved it most, and goes on
 * reckoning what it would be without each of them. No rule reads that (shaping.ts). `of`: see LivedDay.
 */
export function rememberDay(world: World, f: Fact, x: number, weight: number, of: number | null): void {
  const day = Math.floor(world.tick / TICKS_PER_DAY);
  const days = (f.days ??= []);
  let today = days.at(-1);
  if (today?.day !== day) days.push((today = { day, mean: f.mean, count: f.count, of }));
  else if (of === null) today.of = null;
  for (const d of days) if (d !== today) add(d, x, weight);
  observe(f, x, weight);
  if (days.length <= DAYS_KEPT) return;
  const moved = (d: LivedDay) => Math.abs(f.mean - d.mean);
  const least = days.slice(0, -1).reduce((a, d) => (moved(d) < moved(a) ? d : a));
  days.splice(days.indexOf(least), 1);
}

/** A fact's mean, or `otherwise` while it has no observations. */
export function known(f: Fact, otherwise = 0): number {
  return f.count > 0 ? f.mean : otherwise;
}

// ── Learning facts ──────────────────────────────────────────────────────────

/** Where a home keeps the weather off: a cottage, a tent, or a torn tent. */
export function homePlace(world: World, v: Villager): Place {
  const home = homeOf(world, v);
  if (!home) return 'outside';
  if (home.kind === 'cottage') return 'cottage';
  return home.condition >= TORN_TENT ? 'tent' : 'tornTent';
}

/** Where the villager is for the weather: outside, or inside a home. */
export function placeOf(world: World, v: Villager): Place {
  return isInside(world, v) ? homePlace(world, withWhom(world, v)) : 'outside';
}

/** One tick of experience of its body: how fast hunger rises, rest restores (sharing a bed or not) and being up tires. */
export function learnFromTick(
  v: Villager,
  hungerChange: number,
  energyChange: number,
  resting: boolean,
  shared: boolean,
): void {
  const b = v.mind.beliefs;
  // Only ticks where the need could move: nothing is learned about resting from being fully rested.
  if (v.hunger < 100) observe(b.hungerPerTick, hungerChange);
  if (resting && v.energy < 100) observe(shared ? b.restShared : b.restPerTick, energyChange);
  else if (!resting && v.energy > 0) observe(b.activePerTick, -energyChange);
}

/** One tick of starving: at what hunger it began, and how fast it costs health. */
export function learnFromStarving(world: World, v: Villager, healthLost: number, began: boolean): void {
  const b = v.mind.beliefs;
  // A baby that is starving when it sets out finds out only then.
  const first = began || b.starvingPerDay.count === 0;
  if (began) observe(b.starvingAt, v.hunger);
  observe(b.starvingPerDay, healthLost * TICKS_PER_DAY);
  if (first) noteFoundOut(v, world.tick, 'starving', b.starvingPerDay.mean, null);
}

/** It starved to death: whoever sees it learns what starving is. */
export function learnFromStarved(world: World, v: Villager): void {
  const { starvingAt, starvingPerDay } = v.mind.beliefs;
  forWatchers(world, v, (n) => {
    observe(n.mind.beliefs.starvingAt, known(starvingAt), seenWeight(n));
    observe(n.mind.beliefs.starvingPerDay, known(starvingPerDay), seenWeight(n));
    noteFoundOut(n, world.tick, 'starving', known(starvingPerDay), v.id);
  });
}

/**
 * A dose of a herb took `points` of illness away, or none: the healer, the
 * patient and whoever sees it learn what that herb does. One that made the
 * patient well shows only that it takes away at least that much, so it says
 * nothing to someone who expected more.
 */
export function learnFromHerbs(
  world: World,
  healer: Villager,
  patient: Villager,
  herb: HerbKind,
  points: number,
  cured: boolean,
): void {
  const teaches = (expected: number) => !cured || points > expected;
  const { herbRelief, brings } = healer.mind.beliefs;
  if (points > 0 && teaches(known(brings.healing, known(herbRelief[herb])))) observe(brings.healing, points);
  if (teaches(known(herbRelief[herb]))) rememberDay(world, herbRelief[herb], points, 1, null);
  const teach = (n: Villager, weight = 1) => {
    if (n.id === healer.id) return;
    const relief = n.mind.beliefs.herbRelief[herb];
    if (teaches(known(relief))) rememberDay(world, relief, points, weight, n.id === patient.id ? null : healer.id);
    const theirs = n.mind.beliefs.others.healing.brings;
    if (points > 0 && teaches(known(theirs))) observe(theirs, points, weight);
    if (points > 0 && n.id !== patient.id) noteFoundOut(n, world.tick, 'herbs', points, healer.id, herb);
  };
  teach(patient);
  forWatchers(world, patient, (n) => teach(n, seenWeight(n)));
}

/**
 * What one of its trips brings, as far as it knows: what its own have brought.
 * Before the first it expects what it has seen neighbours bring, or else what
 * its strength lets it carry. How good it is at the job it can't know yet.
 */
export function expectedLoad(world: World, v: Villager, item: 'wood' | 'grain' | 'firewood'): number {
  const job = item === 'grain' ? 'farming' : 'building';
  if (world.told.includes('talents')) return loadOf(abilityFor(v, job, world.tick), item);
  const { brings, others, firewood } = v.mind.beliefs;
  const carries = loadOf(strengthOf(v, world.tick), item);
  if (!world.results) return carries;
  if (item === 'firewood') return known(firewood.brings, known(firewood.others, carries));
  return known(brings[job], known(others[job].brings, carries));
}

/**
 * The herbs a healer would give, by what it has learned, and the points of
 * illness it expects a dose to take away: what its own doses did, or else what
 * it has seen or heard that herb does. It gives the one it knows to help
 * most. Knowing none that helps, it would try any it knows nothing about, and
 * hopes that one cures an illness outright, as it hopes a first meal takes away
 * all hunger.
 */
export function herbsToGive(world: World, v: Villager): { herbs: readonly HerbKind[]; cure: number } {
  if (world.told.includes('herbs')) return { herbs: [world.herbs.heals], cure: herbCure(v) };
  const relief = v.mind.beliefs.herbRelief;
  const best = HERBS.reduce((a, h) => (relief[h].mean > relief[a].mean ? h : a));
  if (relief[best].mean > 0) {
    if (world.told.includes('talents')) return { herbs: [best], cure: herbCure(v) };
    return {
      herbs: [best],
      cure: world.results ? known(v.mind.beliefs.brings.healing, relief[best].mean) : relief[best].mean,
    };
  }
  const unknown = HERBS.filter((h) => relief[h].count === 0);
  return unknown.length > 0 ? { herbs: unknown, cure: 100 } : { herbs: HERBS, cure: 0 };
}

/** The doses in its hands that it would still give, now that it knows what it knows. */
export function dosesToGive(world: World, v: Villager): HerbKind[] {
  if (v.herbs.length === 0) return [];
  const { herbs } = herbsToGive(world, v);
  return v.herbs.filter((h) => herbs.includes(h));
}

/** Food eaten (and points of illness it brought on) during the activity in progress. */
export function noteMealEaten(world: World, v: Villager, food: FoodKind, relief: number, sickness: number): void {
  if (food === 'grain') {
    observe(v.mind.beliefs.grainRelief, relief);
    forWatchers(world, v, (n) => observe(n.mind.beliefs.grainRelief, relief, seenWeight(n)));
  }
  const started = v.mind.started;
  if (!started || started.kind !== 'eat') return;
  started.relief += relief;
  started.sickness += sickness;
}

/** A food choice resolved: it came to nothing, or it didn't. */
export function noteFoodOutcome(v: Villager, failed: boolean): void {
  observe(v.mind.beliefs.foodShortage, failed ? 1 : 0);
}

/** Once a day everyone sees how much food is growing, whatever the season and the rain make of it. */
export function learnFromDay(world: World): void {
  if (world.tick % TICKS_PER_DAY !== 0) return;
  const growth = world.villages.map((village) => foodGrowth(world, village));
  for (const v of world.villagers)
    if (v.alive) observe(v.mind.beliefs.seasonGrowth[seasonOf(world)], growth[villageNumber(world, v)]!);
}

/** Awake villagers outside within sight of `v` (SOCIAL_NOTICE_RADIUS × their sociability), in id order. */
export function forWatchers(world: World, v: Villager, fn: (n: Villager) => void): void {
  const here = cellAt(world.terrain, v.x, v.z);
  for (const n of world.villagers) {
    if (n.id === v.id || !n.alive || isAsleep(n) || isInside(world, n)) continue;
    if (
      cellDistance(world.terrain, cellAt(world.terrain, n.x, n.z), here) >
      SOCIAL_NOTICE_RADIUS * n.traits.sociability
    )
      continue;
    fn(n);
  }
}

/** An illness is over: how much health it cost for how bad it got, for whoever had it and whoever sees it well again, or dead. */
export function learnFromIllness(world: World, v: Villager): void {
  if (!v.sick || v.sick.worst <= 0) return;
  const { worst, healthLost } = v.sick;
  const band = illnessBand(worst);
  const learn = (b: Beliefs, w: number, of: number | null) =>
    rememberDay(world, b.illnessCost[band]!, healthLost / worst, w, of);
  learn(v.mind.beliefs, 1, null);
  if (v.health > 0) noteFoundOut(v, world.tick, 'illness', healthLost, null);
  forWatchers(world, v, (n) => {
    learn(n.mind.beliefs, seenWeight(n), v.id);
    noteFoundOut(n, world.tick, 'illness', healthLost, v.id);
  });
}

export function illnessBand(level: number): number {
  return Math.min(ILLNESS_BANDS - 1, Math.floor((level * ILLNESS_BANDS) / 100));
}

/**
 * Health a villager expects an illness this bad to cost, by what it has learned.
 * Of a band it knows nothing about it expects what the nearest one below costs a
 * point, or else the nearest above; knowing none, `guess` a point. It expects a
 * worse illness to cost at least what a milder one would: whoever dies of one
 * early loses little health to it, which would make the worst look cheap.
 */
export function illnessToll(b: Beliefs, level: number, guess = 0): number {
  if (level <= 0) return 0;
  let perPoint = b.illnessCost.find((f) => f.count > 0)?.mean ?? guess;
  let toll = 0;
  for (let band = 0; band <= illnessBand(level); band++) {
    const learned = b.illnessCost[band]!;
    if (learned.count > 0) perPoint = learned.mean;
    toll = Math.max(toll, perPoint * Math.min(level, ((band + 1) * 100) / ILLNESS_BANDS));
  }
  return toll;
}

/** Health a villager this ill expects `points` more illness to cost it: by how bad being ill feels, until it has learned better. */
export function sicknessCost(world: World, v: Villager, level: number, points: number): number {
  if (!world.weighing) return ILLNESS_FELT_COST * points;
  const toll = (l: number) => illnessToll(v.mind.beliefs, l, ILLNESS_FELT_COST);
  return toll(level + points) - toll(level);
}

/** A portion of a berry eaten: the eater and whoever sees it learn how filling it is, and whether and how much it made ill. */
export function learnFromPortion(world: World, v: Villager, food: BerryColour, relief: number, illness: number): void {
  const learn = (b: Beliefs, w: number) => {
    const p = b.portion[food];
    // Down to no hunger at all, there may have been more in it.
    if (v.hunger > 0) observe(p.relief, relief, w);
    observe(p.illChance, illness > 0 ? 1 : 0, w);
    if (illness > 0) observe(p.illness, illness, w);
  };
  learn(v.mind.beliefs, 1);
  if (world.socialLearning) forWatchers(world, v, (n) => learn(n.mind.beliefs, seenWeight(n)));
}

/**
 * After each whole day a body has lain making people ill, whoever fell ill from
 * it and whoever sees it lying there learns how much illness it brought on.
 */
export function learnFromBodies(world: World): void {
  for (const death of world.deaths) {
    const spreadingFor = world.tick - death.tick - BODY_SAFE_TICKS;
    if (spreadingFor <= 0 || spreadingFor % TICKS_PER_DAY !== 0 || !isSpreading(world, death)) continue;
    const body = villagerById(world, death.id);
    if (!body) continue;
    const { points, caught } = death.spread;
    death.spread = { points: 0, caught: [] };
    for (const id of caught) {
      const v = villagerById(world, id);
      if (!v?.alive) continue;
      rememberDay(world, v.mind.beliefs.bodyIllness, points, 1, body.id);
      noteFoundOut(v, world.tick, 'bodies', points, body.id);
    }
    forWatchers(world, body, (n) => {
      if (!caught.includes(n.id)) rememberDay(world, n.mind.beliefs.bodyIllness, points, seenWeight(n), body.id);
      if (points > 0) noteFoundOut(n, world.tick, 'bodies', points, body.id);
    });
  }
}

/**
 * Closes the activity in progress. One it finished is learned from (how long
 * it took, what a meal brought; watchers learn from a meal too); one it broke
 * off says nothing about either.
 */
function finishActivity(world: World, v: Villager, finished: boolean): void {
  const started = v.mind.started;
  v.mind.started = null;
  if (started?.collapsed) {
    rememberDay(world, v.mind.beliefs.collapseTicks, world.tick - started.tick, 1, null);
    noteFoundOut(v, world.tick, 'collapse', world.tick - started.tick, null);
  }
  if (!started || !finished) return;
  const ticks = world.tick - started.tick;
  if (started.kind === 'eat') {
    const learnMeal = (b: Beliefs, w: number) => {
      observe(b.mealRelief, started.relief, w);
      observe(b.mealTicks, ticks, w);
      observe(b.mealSickness, started.sickness, w);
    };
    learnMeal(v.mind.beliefs, 1);
    forWatchers(world, v, (n) => learnMeal(n.mind.beliefs, seenWeight(n)));
  } else if ((WORK_KINDS as readonly string[]).includes(started.kind) && !started.loaded) {
    observe(v.mind.beliefs.workTicks[started.kind as WorkKind], ticks);
    if (started.kind === 'scout') {
      observe(v.mind.beliefs.helpedPerScout, v.mind.helpedSinceScout);
      v.mind.helpedSinceScout = 0;
      observe(v.mind.beliefs.brings.foraging, v.mind.foundScouting);
      v.mind.foundScouting = 0;
    }
  }
}

/** The sky changed from `before`: everyone sees it, and starts measuring a cold spell or storm. */
export function learnFromSky(world: World, before: Sky): void {
  const kind = world.sky.kind;
  for (const v of world.villagers) {
    if (!v.alive) continue;
    const { sky, skyTicks } = v.mind.beliefs;
    if (before !== 'clear' && sky.changed !== null) observe(skyTicks[before], world.tick - sky.changed);
    sky.changed = world.tick;
    if (kind === 'clouds') sky.clouds += 1;
    if (kind === 'cold') {
      sky.coldSpells += 1;
      sky.coldDays += 1;
    }
    if (kind === 'storm') {
      sky.storms += 1;
      if (before === 'clouds') sky.cloudsThenStorm += 1;
    }
    if (kind === 'cold' || kind === 'storm') {
      v.mind.spell = {
        kind,
        start: world.tick,
        end: null,
        ticks: { outside: 0, tent: 0, tornTent: 0, cottage: 0 },
        fire: 0,
        burnt: villageOf(world, v).campfire.burnt,
        lost: 0,
      };
    } else if (v.mind.spell && v.mind.spell.end === null) {
      v.mind.spell.end = world.tick;
      // The pile went down while the fire burned: everyone saw how fast.
      const { fire, burnt } = v.mind.spell;
      if (fire > 0)
        observe(v.mind.beliefs.firewoodPerDay, ((villageOf(world, v).campfire.burnt - burnt) / fire) * TICKS_PER_DAY);
      // It counted as one day when it began; now its length is known.
      if (v.mind.spell.kind === 'cold') sky.coldDays += (world.tick - v.mind.spell.start) / TICKS_PER_DAY - 1;
    }
  }
}

/**
 * One tick of a cold spell or storm being measured: where it is and what the
 * cold cost it. HARM_TAIL_TICKS after the end (cold harm lingers while it
 * warms up) it learns the health lost per day of it, for the place it spent
 * most of it, and so do the watchers who see it then.
 */
export function learnFromWeather(world: World, v: Villager, healthLost: number): void {
  const spell = v.mind.spell;
  if (!spell) return;
  spell.lost += healthLost;
  if (spell.end === null) {
    if (villageOf(world, v).campfire.burning) spell.fire += 1;
    spell.ticks[placeOf(world, v)] += 1;
    return;
  }
  if (world.tick < spell.end + HARM_TAIL_TICKS) return;
  v.mind.spell = null;
  const days = (spell.end - spell.start) / TICKS_PER_DAY;
  if (days <= 0) return;
  let place: Place = 'outside';
  for (const p of ['tent', 'tornTent', 'cottage'] as const) if (spell.ticks[p] > spell.ticks[place]) place = p;
  noteWeather(v, world.tick, spell.kind, place, spell.lost);
  const perDay = spell.lost / days;
  const lit = spell.fire * 2 >= spell.end - spell.start;
  const learn = (b: Beliefs, weight: number, of: number | null) => {
    rememberDay(world, b.harm[spell.kind][place], perDay, weight, of);
    observe((lit ? b.withFire : b.withoutFire)[spell.kind], perDay, weight);
  };
  learn(v.mind.beliefs, 1, null);
  forWatchers(world, v, (n) => learn(n.mind.beliefs, seenWeight(n), v.id));
}

// ── Planning ────────────────────────────────────────────────────────────────

/** A villager's wellbeing in points, from its needs alone. */
export function wellbeing(hunger: number, energy: number, health: number, restfulness: number): number {
  return -hungerCost(hunger) - FATIGUE_COST * (100 - energy) * restfulness + HEALTH_VALUE * health;
}

export const WALK_PER_TICK = WALK_SPEED_PER_SECOND / TICKS_PER_SECOND;
const STEP_PER_TICK = WALK_PER_TICK;
const REST_AT_HOME_TICKS = REST_AT_HOME_MAX_STEPS / STEP_PER_TICK;
const clamp100 = (x: number) => (x < 0 ? 0 : x > 100 ? 100 : x);
const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/**
 * Storms, and days of cold spell, per day, from what it has seen of the sky. Until it has
 * watched the sky for LONG_HORIZON_DAYS, it expects as many in the next
 * LONG_HORIZON_DAYS as it has seen so far.
 */
function skyRates(world: World, v: Villager): { storms: number; cold: number } {
  const sky = v.mind.beliefs.sky;
  const days = Math.max(LONG_HORIZON_DAYS, (world.tick - sky.since) / TICKS_PER_DAY);
  return { storms: sky.storms / days, cold: sky.coldDays / days };
}

/** Ticks it expects the clouds, cold spell or storm to last yet: as long as they usually do, less what has passed (at least a quarter of it). A day, the first time. */
function skyLeft(world: World, v: Villager, kind: 'clouds' | 'cold' | 'storm'): number {
  if (world.told.includes('weather')) return world.sky.untilTick - world.tick;
  const { sky, skyTicks } = v.mind.beliefs;
  const usual = known(skyTicks[kind], TICKS_PER_DAY);
  return Math.max(usual - (world.tick - (sky.changed ?? world.tick)), usual / 4);
}

/** Health a resident is spared over LONG_HORIZON_DAYS by living in `to` rather than `from`, by what it has learned. */
export function spared(world: World, v: Villager, from: Place, to: Place, days = LONG_HORIZON_DAYS): number {
  const harm = v.mind.beliefs.harm;
  const rates = skyRates(world, v);
  const diff = (kind: 'cold' | 'storm') => Math.max(0, known(harm[kind][from]) - known(harm[kind][to]));
  // Harm is learned per day; a storm lasts one.
  return days * (rates.storms * diff('storm') + rates.cold * diff('cold'));
}

/** Energy a tick of rest at home gives it, as far as it knows. */
function restRate(world: World, v: Villager): number {
  const { restPerTick, restShared } = v.mind.beliefs;
  return restShared.count > 0 && bedShare(world, v.home) < 1 ? restShared.mean : known(restPerTick);
}

/**
 * Points a day that sharing a bed costs, by what it has found out itself: resting off what being up takes, less comes
 * back. Nothing to whoever has never had to.
 */
export function sharingCosts({ mind, traits }: Villager): number {
  const { restPerTick, restShared, activePerTick } = mind.beliefs;
  const [rest, tires] = [known(restPerTick), known(activePerTick)];
  const less = rest - known(restShared, rest);
  return less > 0 ? less * TICKS_PER_DAY * (tires / (rest + tires)) * FATIGUE_COST * traits.restfulness : 0;
}

/**
 * Points a further cottage is worth to it over BUILDING_HORIZON_DAYS, as it stands for good: what it knows that a tent
 * costs people, or a home with too few beds, for as many as live so, itself and the others by how much it cares.
 */
export function cottageWorth(world: World, v: Villager): number {
  const own = villageNumber(world, v);
  const counted = (among: (x: Villager) => boolean, most = Infinity) => {
    const self = among(v) ? 1 : 0;
    let others = 0;
    for (const x of world.villagers)
      if (x.alive && x.id !== v.id && villageNumber(world, x) === own && among(x)) others += 1;
    return self + usualCare(world, v, among) * Math.min(others, most - self);
  };
  // Who will live in it with it isn't settled yet: some of those still in tents.
  const inTents = counted((x) => homeOf(world, x)?.kind === 'tent', COTTAGE_CAPACITY);
  const left = bedsLeft(world);
  // Whoever is short of a bed moves to a home with one to spare, so then another isn't needed.
  const room = world.homes.some((h, i) => h.village === own && left[i]! > 1);
  const short = room ? 0 : counted((x) => left[x.home]! < 0);
  return (
    spared(world, v, 'tent', 'cottage', BUILDING_HORIZON_DAYS) * inTents +
    sharingCosts(v) * BUILDING_HORIZON_DAYS * short
  );
}

/** How many live in its village, itself included. */
function villageSize(world: World, v: Villager): number {
  const own = villageNumber(world, v);
  let n = 0;
  for (const x of world.villagers) if (x.alive && villageNumber(world, x) === own) n += 1;
  return n;
}

/** What a benefit shared by the whole village counts for: its own share, one in as many as live here, and the others' by how much it cares for each. */
export function villageShare(world: World, v: Villager): number {
  const n = villageSize(world, v);
  return (1 + usualCare(world, v) * (n - 1)) / n;
}

/** Portions the village will lack over the coming season against one like the present, by what it knows: 0 if it knows nothing of it. */
function comingLack(world: World, v: Villager): number {
  const growth = v.mind.beliefs.seasonGrowth;
  const coming = growth[comingSeason(world)];
  if (coming.count === 0) return 0;
  return Math.max(0, known(growth[seasonOf(world)]) - coming.mean) * SEASON_DAYS;
}

/**
 * Points one portion of stored grain is worth to this villager: hunger
 * relieved when food runs short. The granary feeds everyone.
 */
export function grainWorth(world: World, v: Villager): number {
  const usual = known(v.mind.beliefs.foodShortage);
  // Grain keeps, so it also counts what the coming season will lack, if it knows of one.
  const now = known(v.mind.beliefs.seasonGrowth[seasonOf(world)]);
  const shortage = now > 0 ? 1 - (1 - usual) * (1 - comingLack(world, v) / (now * SEASON_DAYS)) : usual;
  // Hunger costs 0.2–1 point a point; grain is eaten by the hungry, so about halfway.
  // Before it has eaten or seen grain eaten, it hopes a portion fills as a meal does.
  const { grainRelief, mealRelief } = v.mind.beliefs;
  const relief = world.told.includes('grain') ? GRAIN_HUNGER_RELIEF : known(grainRelief, known(mealRelief));
  return relief * 0.5 * shortage * villageShare(world, v);
}

/**
 * Portions fewer that grow in the leanest season it knows of than in the best one: over all of that season, or over what
 * is left of it if it is this one. 0 as long as it knows of only one.
 */
function leanTimes(world: World, v: Villager): number {
  const growth = v.mind.beliefs.seasonGrowth;
  const lived = SEASONS.filter((s) => growth[s].count > 0);
  const best = Math.max(...lived.map((s) => growth[s].mean));
  const left = seasonTicksLeft(world) / TICKS_PER_DAY;
  return Math.max(0, ...lived.map((s) => (best - growth[s].mean) * (s === seasonOf(world) ? left : SEASON_DAYS)));
}

/**
 * Weighs a portion of the grain it last saw in the store: what it would spare the villager now, against the starving it
 * may spare somebody later. The leaner the times it knows of and the emptier the store, the likelier it is to run out.
 * Everything here is learned: knowing nothing of starving, or of a leaner season, it sees no reason to leave the grain.
 */
export function weighGrain(world: World, v: Villager, stored: number): GrainChoice {
  const { grainRelief, mealRelief, hungerPerTick } = v.mind.beliefs;
  const relief = known(grainRelief, known(mealRelief, v.hunger));
  const cost = (hunger: number) => hungerCost(hunger) + starvingToll(world, v, hunger, mealTicks(v.mind.beliefs));
  const gain = cost(v.hunger) - cost(Math.max(0, v.hunger - relief));
  const lack = leanTimes(world, v);
  const lasts = known(hungerPerTick) > 0 ? relief / known(hungerPerTick) : 0;
  const worth = lack > 0 ? (lack / (lack + stored)) * starvingToll(world, v, 100, lasts) * villageShare(world, v) : 0;
  return { gain, worth, takes: gain > worth };
}

/**
 * Points a day of fire is worth to this villager in a cold spell or a storm: the
 * health such weather has cost people without a fire, more than with one, for
 * itself and the others by how much it cares.
 */
function fireSpares(world: World, v: Villager, sky: 'cold' | 'storm'): number {
  const b = v.mind.beliefs;
  return (
    Math.max(0, known(b.withoutFire[sky]) - known(b.withFire[sky])) *
    (1 + usualCare(world, v) * (villageSize(world, v) - 1))
  );
}

/**
 * Points a piece of firewood is worth to this villager: the health bad weather
 * has cost people without a fire, more than with one, for itself and the
 * others by how much it cares, shared over the wood a day burns. Counts less
 * once the pile, with what others are fetching, holds what the coming LONG_HORIZON_DAYS should burn.
 */
function firewoodWorth(world: World, v: Villager): number {
  const b = v.mind.beliefs;
  const rates = skyRates(world, v);
  const badDays = rates.cold + rates.storms;
  if (badDays === 0) return 0;
  const perDay = (rates.cold * fireSpares(world, v, 'cold') + rates.storms * fireSpares(world, v, 'storm')) / badDays;
  // Before it has seen the fire burn, it guesses that a load lasts a day.
  const burns = world.told.includes('firewood')
    ? FIRE_WOOD_PER_DAY
    : known(b.firewoodPerDay, loadOf(strengthOf(v, world.tick), 'firewood'));
  const needed = Math.min(1, (badDays * LONG_HORIZON_DAYS * burns) / (firewoodComing(world, v) + 1));
  return (perDay / burns) * needed;
}

/** Ticks until the body it carries, or the nearest lying unburied, is in its grave: the walk there and to the graveyard, and the digging. */
function burialTicks(world: World, v: Villager): number {
  const here = cellAt(world.terrain, v.x, v.z);
  const grave = freePlot(world, v)?.at.spot ?? here;
  const body = v.carrying === 'body' ? null : nextBody(world, v);
  const from = body ? cellAt(world.terrain, body.x, body.z) : here;
  return (
    (cellDistance(world.terrain, here, from) + cellDistance(world.terrain, from, grave)) / STEP_PER_TICK +
    DIG_GRAVE_TICKS
  );
}

/**
 * Ticks an activity is expected to take, by what it has learned. With a load
 * in hand that the activity uses, only the walk to deliver it is left.
 */
function durationOf(world: World, v: Villager, kind: ActivityKind, walkHome: number): number {
  const b = v.mind.beliefs;
  if (kind === 'heal' && usesLoad(world, v, kind)) {
    const next = nextPatient(world, v);
    return next
      ? cellDistance(world.terrain, cellAt(world.terrain, next.x, next.z), cellAt(world.terrain, v.x, v.z)) /
          STEP_PER_TICK
      : 0;
  }
  if (kind === 'bury') return burialTicks(world, v);
  if (kind === 'move') return moveTicks(world, v);
  if (kind === 'clearField' || kind === 'plantBush') return diggingTicks(world, v, cropOf(kind));
  if (kind === 'buildBridge') return bridgeTicks(world, v);
  const village = villageOf(world, v);
  const { places } = village;
  if (kind === 'lightFire')
    return cellDistance(world.terrain, places.campfire.cell, cellAt(world.terrain, v.x, v.z)) / STEP_PER_TICK;
  if (usesLoad(world, v, kind)) {
    const door =
      kind === 'buildCottage'
        ? places.plots[nextPlot(village) ?? -1]?.door
        : kind === 'gatherWood'
          ? places.campfire.cell
          : places.granary?.door;
    if (door !== undefined) return cellDistance(world.terrain, door, cellAt(world.terrain, v.x, v.z)) / STEP_PER_TICK;
  }
  // A meal or a work trip under way has only what is left of its usual length to go (at least a quarter of it).
  const started = v.mind.started;
  const elapsed = started && started.kind === kind && v.mind.current === kind ? world.tick - started.tick : 0;
  const left = (usual: number) => Math.max(usual - elapsed, usual / 4);
  switch (kind) {
    case 'eat':
      return left(known(b.mealTicks, FIRST_GUESS_TICKS));
    case 'rest': {
      const rate = restRate(world, v);
      const walk = walkHome <= REST_AT_HOME_TICKS ? walkHome : 0;
      // Ill, it stays resting until it is well: a day, as far as the plan looks.
      if (v.sick) return PLAN_HORIZON_TICKS;
      return rate > 0 ? walk + (RESTED_ENERGY - v.energy) / rate : PLAN_HORIZON_TICKS;
    }
    case 'shelter':
      return PLAN_HORIZON_TICKS;
    case 'wander':
      return FIRST_GUESS_TICKS / 2;
    case 'visit':
      return (bestVisit(world, v)?.walk ?? 0) + VISIT_TICKS;
    case 'travel': {
      const trip = bestTrip(world, v);
      return trip ? trip.walk + trip.stay : 0;
    }
    case 'follow':
      return PLAN_HORIZON_TICKS;
    case 'feed': {
      const baby = nextToFeed(world, v);
      return (baby ? walkTo(world, v, baby) : 0) + FEED_TICKS;
    }
    default:
      return left(known(b.workTicks[kind], FIRST_GUESS_TICKS));
  }
}

/** How long it expects a food trip to take. */
export function mealTicks(b: Beliefs): number {
  return known(b.mealTicks, FIRST_GUESS_TICKS);
}

/**
 * Health it expects starving to cost if its hunger were `hunger` now and its next
 * meal `ticks` away. It fears starving once it has starved or seen a neighbour starve.
 */
export function starvingToll(world: World, v: Villager, hunger: number, ticks: number): number {
  const b = v.mind.beliefs;
  const told = world.told.includes('starving');
  const perDay = told ? STARVATION_HEALTH_PER_DAY : known(b.starvingPerDay);
  const hungerRate = known(b.hungerPerTick);
  if (hungerRate <= 0 || perDay <= 0) return 0;
  const starvingAt = told ? STARVING_HUNGER : known(b.starvingAt);
  const starving = Math.max(0, ticks - Math.max(0, (starvingAt - hunger) / hungerRate));
  return (starving * perDay) / TICKS_PER_DAY;
}

/**
 * The plan for one activity: the change in wellbeing it predicts over the next
 * day from what it has learned (needs), and the longer-term payoff (later).
 * After the activity it expects to go home if the weather is bad.
 */
export function planFor(world: World, v: Villager, kind: ActivityKind): PlanValue {
  const b = v.mind.beliefs;
  // Whoever moves away looks as far ahead as the walk takes: how it will arrive.
  const trip =
    kind === 'move'
      ? moveTicks(world, v)
      : kind === 'clearField' || kind === 'plantBush'
        ? diggingTicks(world, v, cropOf(kind))
        : kind === 'buildBridge'
          ? bridgeTicks(world, v)
          : 0;
  const H = Math.max(PLAN_HORIZON_TICKS, trip);
  const walkHome = isInside(world, v)
    ? 0
    : cellDistance(world.terrain, homeDoor(world, v), cellAt(world.terrain, v.x, v.z)) / STEP_PER_TICK;
  // For anything that takes its hands it brings the baby in its arms home first.
  const held = babyHeldBy(world, v);
  const bringsHome = held !== undefined && needsHands(kind);
  const baby = kind === 'feed' ? nextToFeed(world, v) : null;
  const leader = kind === 'follow' ? (leaderOf(world, v) ?? whomToFollow(world, v)) : null;
  // Whom it stays with is in somewhere, or asleep: there it is in too, and rests until it is rested.
  const goesIn = leader !== null && isInside(world, leader);
  const liesDown = leader !== null && isAsleep(leader);
  const d = Math.min(H, durationOf(world, v, kind, walkHome) + (bringsHome ? walkHome : 0));
  const home = homeOf(world, v);
  const atHome = homePlace(world, v);

  // When it rests, and how long it is outside before it can be home.
  const restsAtHome = kind === 'shelter' || (kind === 'rest' && walkHome <= REST_AT_HOME_TICKS);
  const outsideUntil = goesIn
    ? walkTo(world, v, leader)
    : restsAtHome
      ? walkHome
      : // Whoever moves pitches a tent where it arrives.
        d + (kind === 'move' ? 0 : walkHome);
  const restTicks =
    kind === 'shelter'
      ? Math.max(0, H - walkHome)
      : kind === 'rest'
        ? Math.max(0, d - (restsAtHome ? walkHome : 0))
        : liesDown
          ? Math.min(
              Math.max(0, H - walkTo(world, v, leader)),
              Math.max(0, RESTED_ENERGY - v.energy) / (restRate(world, v) || 1),
            )
          : 0;

  // Hunger and energy a day from now.
  const hungerRate = known(b.hungerPerTick);
  // Before it has finished a meal or seen one, it hopes a meal takes away all its hunger.
  const relief =
    kind === 'eat'
      ? Math.min(known(b.mealRelief, v.hunger), v.hunger)
      : leader
        ? Math.min(expectedCare(v), v.hunger)
        : 0;
  const given = baby ? known(feedingOf(world, v, baby).cost) : 0;
  const hunger = v.hunger + hungerRate * H - relief + given;
  const energy = clamp100(v.energy + restRate(world, v) * restTicks - known(b.activePerTick) * (H - restTicks));

  // Health: illness, the weather now or the storm clouds promise, and starving.
  // What is left of its illness a day from now, and what the meal may add, will cost it what a point usually has.
  const [resting, active] = isSerious(v) ? [b.seriousResting, b.seriousActive] : [b.recoverResting, b.recoverActive];
  const recovered = known(resting) * restTicks + known(active) * (H - restTicks);
  const ill = Math.max(0, (v.sick?.level ?? 0) - recovered) + (kind === 'eat' ? known(b.mealSickness) : 0);
  let health = v.health - illnessToll(b, ill);
  const sky = world.sky;
  let weather: 'cold' | 'storm' | null = null;
  let from = 0;
  let to = 0;
  let chance = 1;
  if (sky.kind === 'cold' || sky.kind === 'storm') {
    weather = sky.kind;
    to = skyLeft(world, v, sky.kind);
  } else if (sky.kind === 'clouds' && b.sky.clouds > 0) {
    weather = 'storm';
    from = skyLeft(world, v, 'clouds');
    to = from + (world.told.includes('weather') ? TICKS_PER_DAY : known(b.skyTicks.storm, TICKS_PER_DAY));
    chance = b.sky.cloudsThenStorm / b.sky.clouds;
  }
  let inArms = 0;
  // The bad weather counts to its end, past the day if need be: clouds warn of a storm a day ahead.
  if (weather) {
    const harm = b.harm[weather];
    const costs = (until: number) =>
      (chance *
        (known(harm.outside) * overlap(0, until, from, to) + known(harm[atHome]) * overlap(until, to, from, to))) /
      TICKS_PER_DAY;
    health -= costs(outsideUntil);
    // The baby in its arms is out in it too.
    if (held) inArms = costs(bringsHome ? walkHome : outsideUntil) * careFor(world, v, held.id);
  }
  // Starving before the next meal can be had: after this activity and a food trip, or after this trip.
  health -= starvingToll(world, v, v.hunger + given, (kind === 'eat' ? 0 : Math.min(d, H)) + mealTicks(b));

  const now = wellbeing(v.hunger, v.energy, v.health, v.traits.restfulness);
  let needs = wellbeing(clamp100(hunger), energy, clamp100(health), v.traits.restfulness) - now - inArms;
  // Exhaustion forces a rest: the hunger it adds counts against this option, once it knows how long that takes.
  if (energy <= INSTINCT_ENERGY && kind !== 'rest' && kind !== 'shelter') {
    const after = clamp100(hunger);
    needs -=
      hungerCost(
        clamp100(after + hungerRate * (world.told.includes('collapse') ? TICKS_PER_DAY : known(b.collapseTicks))),
      ) - hungerCost(after);
  }

  // Company: as it usually changes, but not asleep, and with whom it means to see, or the baby in its arms.
  if (world.company) {
    // A neighbour's baby stays where it lives.
    const inHand = bringsHome ? undefined : baby && isBaby(baby, world.tick) && baby.home === v.home ? baby : held;
    const beside = leader ?? inHand;
    const usual = Math.max(known(b.company.usual), beside ? expectedCompany(world, v, beside) : -Infinity);
    const visit = kind === 'visit' ? bestVisit(world, v) : null;
    const together = visit ? Math.min(VISIT_TICKS, Math.max(0, H - visit.walk)) : 0;
    const change = usual * (H - restTicks - together) + (visit?.expected ?? 0) * together;
    const company = clamp100(v.company + change / TICKS_PER_DAY);
    needs += (lonelinessCost(v.company) - lonelinessCost(company)) * v.traits.sociability;
    // And what being with them may cost it, if they are ill.
    if (visit) needs -= (riskOf(world, v, visit.host) * together) / TICKS_PER_DAY;
  }

  // Longer-term payoffs.
  let later = 0;
  // What a trip brings: what it already carries, or what it expects its own to add to what others would bring.
  const load = (item: 'wood' | 'grain') =>
    v.carrying === item
      ? v.carryCount
      : added(world, v, item === 'wood' ? 'building' : 'farming', expectedLoad(world, v, item), (n) => n);
  if (kind === 'buildCottage') {
    later = (cottageWorth(world, v) * load('wood')) / COTTAGE_WOOD;
  } else if (kind === 'mend' && home?.kind === 'tent') {
    let care = 0;
    for (const x of world.villagers) if (x.alive && x.id !== v.id && x.home === v.home) care += careFor(world, v, x.id);
    const torn = Math.min(1, (1 - home.condition) / (1 - TORN_TENT));
    later = spared(world, v, 'tornTent', 'tent') * torn * (1 + care);
  } else if (kind === 'buildGranary') {
    later = (grainWorth(world, v) * GRANARY_CAPACITY * load('wood')) / GRANARY_WOOD;
  } else if (kind === 'buildBridge') {
    later = (bridgeWorth(world, v) * load('wood')) / BRIDGE_WOOD / (H / PLAN_HORIZON_TICKS);
  } else if (kind === 'harvest') {
    // The fuller the granary, the less another portion is likely to be eaten, unless a lean season will need it all.
    const site = world.patches[villageOf(world, v).granary.patchId];
    const room = !site ? 0 : site.portions < comingLack(world, v) ? 1 : 1 - site.portions / site.capacity;
    later = grainWorth(world, v) * load('grain') * room;
  } else if (kind === 'clearField' || kind === 'plantBush') {
    later = diggingWorth(world, v, cropOf(kind)) / (H / PLAN_HORIZON_TICKS);
  } else if (kind === 'gatherWood') {
    later = firewoodWorth(world, v) * (v.carrying === 'firewood' ? v.carryCount : expectedLoad(world, v, 'firewood'));
  } else if (kind === 'lightFire' && weather) {
    // Lit when it gets there, it burns for a day: what counts is how much of the bad weather that covers.
    later = (chance * fireSpares(world, v, weather) * overlap(d, d + FIRE_LASTS_TICKS, from, to)) / TICKS_PER_DAY;
  } else if (kind === 'bury') {
    // The illness the body would bring on if it stayed, at what one that bad has been seen to cost; and the neighbour's due.
    // Other trips take about a day, and this one several: what it is worth is spread over them.
    later =
      (illnessToll(b, known(b.bodyIllness)) * LONG_HORIZON_DAYS * villageShare(world, v) +
        (world.told.includes('graves') ? BURIAL_CARE * v.traits.sociability : 0)) /
      Math.max(1, burialTicks(world, v) / H);
  } else if (kind === 'travel') {
    // Being alone on the way and their company there, over all its days.
    later = bestTrip(world, v)?.worth ?? 0;
  } else if (kind === 'move') {
    // What it goes for, spread over the days it takes to get there.
    later = moveWorth(v.mind.move) / (H / PLAN_HORIZON_TICKS);
  } else if (kind === 'scout') {
    // Knowing where food is saves a trip that comes to nothing. For itself, one more site matters less the more it
    // knows; for others, it counts those it saved from such a trip.
    let sites = 0;
    for (const m of v.memory) {
      const patch = world.patches[m.patchId];
      if (world.judging && isWild(patch))
        sites += bushChance(b.bushes[patch.kind], m.portionsSeen, world.tick - m.tickSeen, roomFor(patch.kind));
      else if (m.portionsSeen > 0) sites += 1;
    }
    const trip = known(b.foodShortage) * known(b.mealRelief) * 0.5;
    // Before its first trip it hopes to turn up one.
    const finds = added(world, v, 'foraging', world.results ? known(b.brings.foraging, 1) : 1, (n) => n);
    later = trip * (finds / (1 + sites) + usualCare(world, v) * known(b.helpedPerScout));
  }
  // What the meal spares the baby, by how much it cares for it.
  if (baby) later = careFor(world, v, baby.id) * mealSpares(world, v, baby);
  if (kind === 'heal') {
    // What the illness its herbs would take away has been seen to cost, where they spare the most.
    const { cure } = herbsToGive(world, v);
    later = patientsFor(world, v)
      .map((p) => {
        const level = p.sick?.level ?? 0;
        const spares = (dose: number) => illnessToll(b, level) - illnessToll(b, level - dose);
        const adds = v.carrying === 'herbs' ? spares(cure) : added(world, v, 'healing', cure, spares);
        return adds * careFor(world, v, p.id);
      })
      .sort((x, y) => y - x)
      .slice(0, v.carrying === 'herbs' ? v.carryCount : HERB_DOSES)
      .reduce((sum, spared) => sum + spared, 0);
  }
  return { needs, later };
}

export function planValues(
  world: World,
  v: Villager,
  valid: readonly ActivityKind[],
): Partial<Record<ActivityKind, PlanValue>> {
  const values: Partial<Record<ActivityKind, PlanValue>> = {};
  for (const kind of valid) values[kind] = planFor(world, v, kind);
  return values;
}

// ── Options ─────────────────────────────────────────────────────────────────

/** Ripe grain in a field of its village that nobody else is already on the way to reap, by how much they expect to. */
export function freeGrain(world: World, field: number, v: Villager): number {
  let grain = villageOf(world, v).fields[field]?.grain ?? 0;
  for (const o of world.villagers)
    if (o.alive && o.id !== v.id && o.task.kind === 'harvest' && o.task.field === field && sameVillage(world, o, v))
      grain -= expectedLoad(world, o, 'grain');
  return grain;
}

/**
 * Everyone of its village ill enough to need herbs that no other healer is on the way to, in
 * id order, itself included. Word of who is ill gets round the village.
 */
export function patientsFor(world: World, v: Villager): Villager[] {
  const taken = new Set<number>();
  for (const o of world.villagers) if (o.alive && o.id !== v.id && o.task.kind === 'treat') taken.add(o.task.patientId);
  return world.villagers.filter(
    (p) => p.alive && (p.sick?.level ?? 0) >= HEAL_FROM && !taken.has(p.id) && sameVillage(world, p, v),
  );
}

/**
 * Whom it takes its herbs to: one of those seriously ill, who won't get well
 * without them, if there are any. Of these, whoever it cares for most for the
 * time it takes, reckoned as a day and the walk there: a friend comes before a
 * stranger, unless the stranger is much nearer.
 */
export function nextPatient(world: World, v: Villager): Villager | null {
  const here = cellAt(world.terrain, v.x, v.z);
  const patients = patientsFor(world, v);
  const serious = patients.filter(isSerious);
  let best: Villager | null = null;
  let most = -1;
  for (const p of serious.length > 0 ? serious : patients) {
    const walk = cellDistance(world.terrain, cellAt(world.terrain, p.x, p.z), here) / STEP_PER_TICK;
    const matters = careFor(world, v, p.id) / (PLAN_HORIZON_TICKS + walk);
    if (matters <= most) continue;
    best = p;
    most = matters;
  }
  return best;
}

const granaryToBuild = ({ places, granary }: Village) => places.granary !== null && !granary.built;

/** The granary has room for grain. */
function harvestPossible(world: World, { granary }: Village): boolean {
  const site = world.patches[granary.patchId];
  return Boolean(granary.built && site && site.portions < site.capacity);
}

/** Firewood on the pile and what others are already fetching, by how much they expect to. */
function firewoodComing(world: World, v: Villager): number {
  let wood = villageOf(world, v).campfire.wood;
  for (const o of world.villagers) {
    if (!o.alive || o.id === v.id || o.mind.current !== 'gatherWood' || !sameVillage(world, o, v)) continue;
    wood += o.carrying === 'firewood' ? o.carryCount : expectedLoad(world, o, 'firewood');
  }
  return wood;
}

/** The campfire's pile has room. */
function firewoodFits(world: World, { campfire }: Village): boolean {
  return world.fire && campfire.wood <= FIRE_WOOD_CAPACITY - 1;
}

/** It carries something this activity can still use: firewood for a pile with room, wood for a building still going up, grain for a granary with room. */
function usesLoad(world: World, v: Villager, kind: ActivityKind): boolean {
  const village = villageOf(world, v);
  if (v.carrying === 'wood') {
    if (kind === 'buildGranary') return granaryToBuild(village);
    if (kind === 'buildCottage') return nextPlot(village) !== null;
    if (kind === 'buildBridge') return village.crossing !== null;
  }
  if (v.carrying === 'firewood') return kind === 'gatherWood' && firewoodFits(world, village);
  if (v.carrying === 'body') return kind === 'bury';
  if (v.carrying === 'herbs')
    return kind === 'heal' && dosesToGive(world, v).length > 0 && patientsFor(world, v).length > 0;
  return v.carrying === 'grain' && kind === 'harvest' && harvestPossible(world, village);
}

/** The activities possible for this villager now. */
export function validActivities(world: World, v: Villager): ActivityKind[] {
  const village = villageOf(world, v);
  // It can't eat when full, rest when rested, or shelter or light a fire against weather that isn't there.
  const valid: ActivityKind[] = ['wander'];
  if (v.hunger >= SATED_HUNGER) valid.push('eat');
  if (v.energy < RESTED_ENERGY || v.sick) valid.push('rest');
  if (world.sky.kind !== 'clear') valid.push('shelter');
  if (world.company && v.company < COMPANY_ENOUGH) {
    if (bestVisit(world, v)) valid.push('visit');
    if (bestTrip(world, v)) valid.push('travel');
  }
  // Whoever is starving itself has nothing to give, and a child is too small to look after another.
  if (isChild(world, v)) {
    if (whomToFollow(world, v)) valid.push('follow');
  } else if (v.hunger < INSTINCT_HUNGER && nextToFeed(world, v)) valid.push('feed');
  const canGather = world.terrain.undergrowth.length > 0 && firewoodComing(world, v) <= FIRE_WOOD_CAPACITY - 1;
  if (firewoodFits(world, village) && (v.carrying === 'firewood' || canGather)) valid.push('gatherWood');
  if (world.sky.kind !== 'clear' && canLightFire(world, v)) valid.push('lightFire');
  if (world.burial && (v.carrying === 'body' || nextBody(world, v)) && freePlot(world, v)) valid.push('bury');
  if (canDo(world, v, 'scout')) valid.push('scout');
  if (
    world.healing &&
    canDo(world, v, 'heal') &&
    (v.carrying === 'herbs' || world.terrain.undergrowth.length > 0) &&
    patientsFor(world, v).length > 0
  )
    valid.push('heal');
  if (world.building) {
    const canCut = v.carrying === 'wood' || world.terrain.woodcuts.length > 0;
    if (canCut && canDo(world, v, 'buildCottage') && nextPlot(village) !== null) valid.push('buildCottage');
    if (canCut && canDo(world, v, 'buildGranary') && granaryToBuild(village)) valid.push('buildGranary');
    if (canCut && canDo(world, v, 'buildBridge') && village.crossing) valid.push('buildBridge');
    if (
      canDo(world, v, 'harvest') &&
      harvestPossible(world, village) &&
      (v.carrying === 'grain' || village.fields.some((_, i) => freeGrain(world, i, v) >= 1))
    )
      valid.push('harvest');
  }
  if (world.planting) {
    if (world.building && diggingFor(world, v, 'field')) valid.push('clearField');
    if (diggingFor(world, v, 'bush')) valid.push('plantBush');
  }
  const home = homeOf(world, v);
  if (home?.kind === 'tent' && home.condition < 1 && world.sky.kind !== 'storm') valid.push('mend');
  if (v.mind.move?.goes) valid.push('move');
  return valid;
}

// ── Rules: a headless baseline the learning is measured against ─────────────

const RULE_GOAL: Record<ActivityKind, 'food' | 'rest' | 'shelter' | 'wander' | 'work'> = {
  eat: 'food',
  rest: 'rest',
  shelter: 'shelter',
  wander: 'wander',
  visit: 'wander',
  travel: 'wander',
  feed: 'work',
  follow: 'wander',
  buildCottage: 'work',
  buildGranary: 'work',
  buildBridge: 'work',
  harvest: 'work',
  scout: 'work',
  heal: 'work',
  mend: 'work',
  gatherWood: 'work',
  lightFire: 'shelter',
  bury: 'work',
  move: 'wander',
  clearField: 'work',
  plantBush: 'work',
};

/** The work a rule-following villager does, in a fixed order. */
function ruleJob(world: World, v: Villager, valid: readonly ActivityKind[]): ActivityKind | null {
  if (v.carrying === 'wood')
    return valid.includes('buildGranary') ? 'buildGranary' : valid.includes('buildCottage') ? 'buildCottage' : null;
  if (v.carrying === 'body') return 'bury';
  if (v.carrying === 'grain' && valid.includes('harvest')) return 'harvest';
  if (valid.includes('feed') && nextToFeed(world, v)!.hunger >= RECOVERY_MAX_HUNGER) return 'feed';
  if (valid.includes('gatherWood') && villageOf(world, v).campfire.wood < RULE_FIREWOOD) return 'gatherWood';
  for (const kind of [
    'heal',
    'bury',
    'mend',
    'buildGranary',
    'harvest',
    'buildCottage',
    'plantBush',
    'clearField',
    'scout',
  ] as const)
    if (valid.includes(kind)) return kind;
  return null;
}

/** Fixed utility scores, as before villagers learned what to do, plus going inside when the weather turns. */
function ruleChoice(world: World, v: Villager, valid: readonly ActivityKind[], current: ActivityKind | null) {
  const job = ruleJob(world, v, valid);
  // Home as soon as clouds gather: from the far side of the river, the walk takes most of a day.
  const bad = world.sky.kind !== 'clear';
  const scores = {
    food: v.hunger * FOOD_UTILITY_PER_HUNGER,
    rest: (100 - v.energy) * REST_UTILITY_PER_FATIGUE * v.traits.restfulness + (v.sick?.level ?? 0),
    shelter: bad ? SHELTER_UTILITY : 0,
    wander: WANDER_UTILITY,
    work: job ? WORK_UTILITY : 0,
  };
  if (current) scores[RULE_GOAL[current]] += TASK_PERSISTENCE_BONUS;
  const order = ['food', 'shelter', 'rest', 'work', 'wander'] as const;
  let goal: (typeof order)[number] = 'food';
  for (const g of order) if (scores[g] > scores[goal]) goal = g;
  // Whoever turns in first, near the fire, lights it on the way.
  const shelter = valid.includes('lightFire') ? 'lightFire' : 'shelter';
  const chosen: ActivityKind =
    goal === 'food' ? 'eat' : goal === 'work' ? (job as ActivityKind) : goal === 'shelter' ? shelter : goal;
  const values: Partial<Record<ActivityKind, PlanValue>> = {};
  for (const kind of valid) {
    const score =
      kind === chosen && goal === 'work' ? scores.work : RULE_GOAL[kind] === 'work' ? 0 : scores[RULE_GOAL[kind]];
    values[kind] = { needs: score, later: 0 };
  }
  return { chosen, values };
}

// ── Choosing ────────────────────────────────────────────────────────────────

function pick(mind: Mind, options: readonly ActivityKind[]): ActivityKind {
  return options.length === 1
    ? (options[0] as ActivityKind)
    : (options[nextInt(mind.rng, options.length)] as ActivityKind);
}

/**
 * Done with its task (or before its first choice): nothing to carry on with.
 * A food trip is done when it has eaten: food gone before it got there means
 * looking elsewhere. A work trip is done when what it cut or reaped is delivered.
 */
function isFree(world: World, v: Villager): boolean {
  const mind = v.mind;
  if (mind.current === null) return true;
  if (v.task.kind !== 'idle' || world.tick < v.task.untilTick) return false;
  if (usesLoad(world, v, mind.current)) return false;
  return mind.current !== 'eat' || (mind.started?.relief ?? 0) > 0 || v.hunger < SATED_HUNGER;
}

/**
 * A moment to choose: its activity is done, the sky has changed, an instinct
 * fires, it noticed something (a food drop), or a day has passed since it
 * last chose (its plan looks a day ahead) and it has no load to deliver. Otherwise it carries on.
 */
export function isDecisionPoint(world: World, v: Villager): boolean {
  const mind = v.mind;
  if (isFree(world, v) || mind.interrupted || world.sky.kind !== mind.skySeen) return true;
  // With a load in hand it delivers first, and lays a baby down that it is bringing home: dropping trips half-way
  // wasted most working time (docs/DECISIONS.md).
  const delivering = (mind.current !== null && usesLoad(world, v, mind.current)) || v.task.kind === 'bringHome';
  if (
    !delivering &&
    mind.lastChoice &&
    world.tick - mind.lastChoice.tick >= PLAN_HORIZON_TICKS &&
    v.energy > INSTINCT_ENERGY
  )
    return true;
  if (v.hunger >= INSTINCT_HUNGER && mind.current !== 'eat') return true;
  return v.energy <= INSTINCT_ENERGY && mind.current !== 'rest' && mind.current !== 'shelter';
}

/**
 * Chooses what to do now. Call at a decision point; the caller starts or
 * continues the activity. When it turns to something new, the activity it
 * leaves is closed and learned from (how long it took, what a meal brought).
 */
export function chooseActivity(world: World, v: Villager): ActivityChoice {
  const mind = v.mind;
  const valid = validActivities(world, v);
  const free = isFree(world, v);
  const current = mind.current !== null && valid.includes(mind.current) ? mind.current : null;
  const policy = world.activityPolicy;

  let values: Partial<Record<ActivityKind, PlanValue>> = policy === 'learning' ? planValues(world, v, valid) : {};
  let chosen: ActivityKind;
  let reason: ActivityReason;

  if (v.hunger >= INSTINCT_HUNGER) {
    chosen = 'eat';
    reason = 'instinct';
  } else if (v.energy <= INSTINCT_ENERGY && current !== 'shelter') {
    chosen = 'rest';
    reason = 'instinct';
  } else if (policy === 'rules') {
    const rule = ruleChoice(world, v, valid, free ? null : current);
    values = rule.values;
    chosen = rule.chosen;
    reason = chosen === current && !free ? 'kept' : 'rule';
  } else if (policy === 'random') {
    if (!free && current) {
      chosen = current;
      reason = 'kept';
    } else {
      chosen = pick(mind, valid);
      reason = 'random';
    }
  } else if (free && nextFloat(mind.rng) < ACTIVITY_RANDOM_TRY_CHANCE) {
    // Trying something new or at random is for when an activity is done, not in the middle of one.
    chosen = pick(mind, valid);
    reason = 'random';
  } else {
    let best = -Infinity;
    const scored = valid.map((kind) => {
      const plan = values[kind] as PlanValue;
      const score =
        plan.needs +
        plan.later +
        (!free && kind === current ? ACTIVITY_PERSISTENCE : 0) +
        (free && !mind.tried.includes(kind) ? CURIOSITY_BONUS : 0);
      if (score > best) best = score;
      return { kind, score };
    });
    chosen = pick(
      mind,
      scored.filter((s) => s.score === best).map((s) => s.kind),
    );
    const plan = values[chosen] as PlanValue;
    const curious =
      free &&
      !mind.tried.includes(chosen) &&
      scored.some((s) => s.kind !== chosen && s.score > plan.needs + plan.later);
    reason = !free && chosen === current ? 'kept' : curious ? 'curious' : 'learned';
  }

  if (!mind.tried.includes(chosen)) mind.tried.push(chosen);
  if (free || chosen !== mind.current) {
    finishActivity(world, v, free);
    // What a trip it broke off turned up says nothing about the next one.
    mind.foundScouting = 0;
    mind.started = {
      kind: chosen,
      tick: world.tick,
      relief: 0,
      sickness: 0,
      loaded: usesLoad(world, v, chosen),
      collapsed: reason === 'instinct' && chosen === 'rest',
    };
  }
  if (world.leaving) noteLeft(world, v, valid, chosen);
  mind.choices += 1;
  if (reason === 'instinct') mind.instincts += 1;
  const choice: ActivityChoice = { tick: world.tick, values, chosen, reason };
  mind.lastChoice = choice;
  mind.current = chosen;
  mind.skySeen = world.sky.kind;
  mind.interrupted = false;
  return choice;
}
