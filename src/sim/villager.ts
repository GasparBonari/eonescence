import {
  CUT_WOOD_TICKS,
  DIG_GRAVE_TICKS,
  DIG_TICKS,
  DECISION_INTERVAL_TICKS,
  HARVEST_TICKS,
  BRIDGE_WOOD,
  COTTAGE_WOOD,
  GRANARY_WOOD,
  EAT_TICKS,
  FEED_TICKS,
  FIRE_WOOD_CAPACITY,
  FIREWOOD_TICKS,
  ELDER_TRUST,
  LIGHT_FIRE_TICKS,
  SEARCH_MAX_DISTANCE,
  SEARCH_MIN_DISTANCE,
  SEARCH_TICKS,
  ENERGY_IDLE_COST_PER_DAY,
  ENERGY_REST_GAIN_PER_DAY,
  ENERGY_WALK_COST_PER_DAY,
  FAR_AWAY,
  FISH_TICKS,
  HEALTH_RECOVERY_PER_DAY,
  HUNGER_PER_DAY,
  LEAN_SEASON,
  MEMORY_SIZE,
  PERCEPTION_RADIUS,
  RECHECK_AFTER_TICKS,
  HEAL_REACH,
  MEND_TICKS,
  PICK_HERBS_TICKS,
  RECOVERY_MAX_HUNGER,
  REST_AT_HOME_MAX_STEPS,
  RESTED_ENERGY,
  SATED_HUNGER,
  SEEN_WEIGHT,
  SHELTER_MIN_TICKS,
  SOCIAL_NOTICE_RADIUS,
  STARVATION_HEALTH_PER_DAY,
  STARVING_HUNGER,
  TICKS_PER_DAY,
  VISIT_REACH,
  VISIT_TICKS,
} from './constants';
import {
  chooseActivity,
  dosesToGive,
  freeGrain,
  herbsToGive,
  isDecisionPoint,
  known,
  starvingToll,
  weighGrain,
  WALK_PER_TICK,
  learnFromIllness,
  learnFromPortion,
  learnFromStarved,
  learnFromStarving,
  learnFromTick,
  loadOf,
  nextPatient,
  noteMealEaten,
  observe,
} from './activity';
import { suspect } from './catching';
import { addToBridge, banksOf, noteRound } from './bridges';
import { finishBurial, freePlot, layDown, moveBody, nextBody, pickUp } from './burial';
import { addLogs, bedShare, homeDoor, homeOf, isInside, moveIn, nextPlot, plotRegion, withWhom } from './homes';
import { updateWarmth } from './weather';
import { noteDanger, noteDeath, record } from './diary';
import { bites, notePool } from './fish';
import { eat, reap } from './food';
import { giveHerbs, holdHerbs, updateIllness } from './illness';
import {
  beginChoice,
  chooseAction,
  endChoice,
  hungerBand,
  noteHealthLost,
  noteMeal,
  resolveChoice,
  valuesNow,
  weighPortion,
} from './learning';
import { fireNeedsLighting, lightCampfire } from './fire';
import { noteGathered } from './gathering';
import {
  cellAt,
  cellDistance,
  cellI,
  cellIndex,
  cellJ,
  cellsApart,
  cellX,
  cellZ,
  inBounds,
  isWalkableType,
  Cell,
} from './grid';
import { BRIDGE, GRANARY, learnFromDelivery, seeDone, wordOfWork } from './others';
import { bushOptions, expectsBerries, expectsToEat, isWild, learnFromTrip, type BushOption } from './bushes';
import { findPath } from './pathfinding';
import { groundAt, PACE, pathCosts, tread } from './paths';
import { villagerById } from './people';
import { nextInt } from './rng';
import { comingSeason, seasonOf } from './seasons';
import { isBaby, isSpent } from './ages';
import {
  babyHeldBy,
  canFeed,
  carryAlong,
  cry,
  feedBaby,
  layBabyDown,
  letGo,
  needsHands,
  nextToFeed,
  takeUp,
} from './babies';
import { leaderOf, noteAlong, whomToFollow } from './childhood';
import { bestTrip, chooseHost, hostOf, inSamePart } from './company';
import { nextStop, settleDown } from './moving';
import { cropOf, dig, diggingFor } from './planting';
import { abilityFor, canDo, noteWork, practise } from './skills';
import { fieldSites } from './terrain';
import { experience, hungerOfWalk } from './ties';
import { sameVillage, villageAt, villageNumber, villageOf } from './village';
import { fell, treeBeside } from './woods';
import {
  Region,
  SENSES,
  WILD_FOODS,
  type ActivityKind,
  type Crop,
  type DeathCause,
  type ForageAction,
  type HerbKind,
  type FoodPatch,
  type GrainChoice,
  type Memory,
  type RegionId,
  type Skill,
  type StillLooking,
  type Task,
  type Villager,
  type WalkTolls,
  type WildFood,
  type World,
} from './types';

function clamp100(value: number): number {
  return value < 0 ? 0 : value > 100 ? 100 : value;
}

export function regionAt(world: World, cell: number): RegionId {
  return (world.terrain.regions[cell] ?? Region.None) as RegionId;
}

export function currentCell(world: World, v: Villager): number {
  return cellAt(world.terrain, v.x, v.z);
}

export function isWalking(v: Villager): boolean {
  return v.alive && v.pathIndex < v.path.length;
}

// ── Needs ───────────────────────────────────────────────────────────────────

export function updateNeeds(world: World, v: Villager): void {
  if (v.task.kind === 'follow') v.task.resting = liesBeside(world, v);
  // Inside or by the fire, sheltering villagers rest too.
  const resting =
    (v.task.kind === 'rest' && v.task.resting) ||
    (v.task.kind === 'shelter' && v.task.inside) ||
    v.task.kind === 'held' ||
    (v.task.kind === 'follow' && v.task.resting);
  if (v.mind.current) v.timeSpent[v.mind.current] += 1;
  if (v.mind.current === 'follow') noteAlong(v);
  if (!isBaby(v, world.tick)) noteWork(world, v);
  const wasStarving = v.hunger >= STARVING_HUNGER;
  const hungerBefore = v.hunger;
  const energyBefore = v.energy;
  v.hunger = clamp100(v.hunger + HUNGER_PER_DAY / TICKS_PER_DAY);
  // In a home with too few beds they take turns.
  const bed = resting && isInside(world, v) ? bedShare(world, withWhom(world, v).home) : 1;
  // Stamina divides the cost of walking and standing; resting recovers at the same rate for everyone.
  const energyChange = resting
    ? ENERGY_REST_GAIN_PER_DAY * bed
    : -(isWalking(v) ? ENERGY_WALK_COST_PER_DAY : ENERGY_IDLE_COST_PER_DAY) / v.traits.stamina;
  v.energy = clamp100(v.energy + energyChange / TICKS_PER_DAY);
  learnFromTick(v, v.hunger - hungerBefore, v.energy - energyBefore, resting, bed < 1);
  if (v.task.kind === 'held') cry(world, v, hungerBefore);

  // Before the rest, so that starving or freezing while ill is named as the cause of death.
  updateIllness(world, v, resting);
  if (v.hunger >= STARVING_HUNGER) {
    if (!wasStarving) record(v, { tick: world.tick, kind: 'starving' });
    const lost = Math.min(v.health, STARVATION_HEALTH_PER_DAY / TICKS_PER_DAY);
    v.health -= lost;
    noteHealthLost(v, lost);
    learnFromStarving(world, v, lost, !wasStarving);
    v.lastHarm = 'starvation';
  } else if (v.hunger < RECOVERY_MAX_HUNGER && !v.sick) {
    v.health = clamp100(v.health + HEALTH_RECOVERY_PER_DAY / TICKS_PER_DAY);
  }
  // Cold harm counts toward the villager's total, not toward what it chose to eat.
  updateWarmth(world, v);
  noteDanger(v, world.tick);
  if (v.health <= 0) die(world, v);
  else if (isSpent(v, world.tick)) die(world, v, 'old age');
}

export function die(world: World, v: Villager, cause: DeathCause = v.lastHarm ?? 'starvation'): void {
  // The choice in progress resolves with the health lost so far; learning stops here.
  resolveChoice(world, v, 'died');
  if (cause === 'starvation') learnFromStarved(world, v);
  if (cause === 'sickness') learnFromIllness(world, v);
  if (v.carrying === 'body') layDown(world, v);
  if (v.carrying === 'baby') layBabyDown(world, v);
  letGo(world, v);
  v.alive = false;
  v.health = 0;
  v.carrying = null;
  v.carryCount = 0;
  v.herbs = [];
  v.task = { kind: 'dead' };
  v.path = [];
  v.pathIndex = 0;
  const partner = v.partner === null ? undefined : villagerById(world, v.partner);
  if (partner) partner.partner = null;
  v.partner = null;
  record(v, { tick: world.tick, kind: 'died', cause });
  noteDeath(world, v, cause, partner?.id ?? null);
  world.deaths.push({
    id: v.id,
    tick: world.tick,
    cause,
    region: regionAt(world, currentCell(world, v)),
    carrier: null,
    grave: null,
    spread: { points: 0, caught: [] },
  });
}

// ── Perception and memory ───────────────────────────────────────────────────

/** Updates memory with every active food site within sight. On a scouting trip that takes a talent. */
export function perceive(world: World, v: Villager): void {
  const here = currentCell(world, v);
  const scouting = v.task.kind === 'scout';
  const sight = PERCEPTION_RADIUS * (scouting ? v.talents.foraging : 1);
  for (const patch of world.patches) {
    if (!patch.active || cellDistance(world.terrain, patch.cell, here) > sight) continue;
    const knew = scouting && v.memory.some((m) => m.patchId === patch.id && m.portionsSeen > 0);
    if (scouting && !knew && patch.portions > 0) v.mind.foundScouting += 1;
    const isNew = remember(world, v, patch, { portionsSeen: patch.portions, tickSeen: world.tick }, scouting);
    if (isNew && patch.portions > 0) {
      record(v, { tick: world.tick, kind: 'found', food: patch.kind, region: regionAt(world, patch.cell) });
    }
  }
}

/** Stores what the villager now knows about a patch: as it is, or as someone last saw it. Returns true if it was new to them. */
export function remember(
  world: World,
  v: Villager,
  patch: FoodPatch,
  seen: Pick<Memory, 'portionsSeen' | 'tickSeen'> = { portionsSeen: patch.portions, tickSeen: world.tick },
  scouted = false,
  by?: number,
): boolean {
  const existing = v.memory.find((m) => m.patchId === patch.id);
  if (existing) {
    existing.portionsSeen = seen.portionsSeen;
    existing.tickSeen = seen.tickSeen;
    if (scouted) existing.scouted = true;
    else if (existing.scouted) delete existing.scouted;
    saidBy(existing, by);
    return false;
  }
  if (v.memory.length >= MEMORY_SIZE) {
    // Forget the stalest memory.
    let oldest = 0;
    for (let i = 1; i < v.memory.length; i++) {
      if ((v.memory[i]?.tickSeen ?? 0) < (v.memory[oldest]?.tickSeen ?? 0)) oldest = i;
    }
    v.memory.splice(oldest, 1);
  }
  const memory: Memory = { patchId: patch.id, portionsSeen: seen.portionsSeen, tickSeen: seen.tickSeen };
  if (scouted) memory.scouted = true;
  saidBy(memory, by);
  v.memory.push(memory);
  return true;
}

/**
 * A villager passes on what it knows to awake neighbours: fresher news of the
 * food sites they know (which are empty, which have food again) and of grain in
 * the granary. It names a new bush only to someone who knows of no food:
 * telling everyone sent them all to the same bushes and cost lives
 * (docs/DECISIONS.md). Its sociability sets how far it reaches.
 */
export function tellNeighbours(world: World, v: Villager): void {
  if (isAsleep(v)) return;
  const reach = SOCIAL_NOTICE_RADIUS * v.traits.sociability;
  // This runs for every pair of neighbours many times a day, and takes most of the time in a crowd.
  // So what it could tell is worked out once, and each neighbour's memory is gone through once.
  const sites = v.memory.filter((m) => world.patches[m.patchId]?.active);
  const news: News = {
    sites,
    siteAt: [],
    withFood: sites.filter((m) => m.portionsSeen > 0).length,
    grain: sites.findIndex((m) => m.portionsSeen > 0 && world.patches[m.patchId]?.kind === 'granary'),
    theirs: [],
    fresher: false,
    changed: false,
    isNew: false,
  };
  sites.forEach((m, i) => (news.siteAt[m.patchId] = i));
  for (const n of world.villagers) {
    if (n.id === v.id || !inEarshot(world, v, n, reach)) continue;
    compare(news, n);
    // Whether the neighbour knows of food is only asked where the answer matters.
    const lost = (news.changed || news.isNew) && !knowsFood(world, n);
    if (!news.changed && !lost) {
      // At most a fresher look at what the neighbour knows already.
      if (news.fresher)
        for (let i = 0; i < sites.length; i++) {
          const theirs = news.theirs[i];
          if (theirs && theirs.tickSeen < sites[i]!.tickSeen) refresh(theirs, sites[i]!);
        }
      continue;
    }
    let told: { patch: FoodPatch; empty: boolean } | null = null;
    let helped = false;
    let scouted = false;
    let places = 0;
    for (let i = 0; i < sites.length; i++) {
      const m = sites[i]!;
      const patch = world.patches[m.patchId]!;
      const theirs = news.theirs[i];
      if (theirs) {
        if (theirs.tickSeen >= m.tickSeen) continue;
        const empty = theirs.portionsSeen > 0 && m.portionsSeen <= 0;
        const full = theirs.portionsSeen <= 0 && m.portionsSeen > 0;
        refresh(theirs, m);
        if (!empty && !full) continue;
        saidBy(theirs, full ? v.id : undefined);
        if (full && m.scouted) places += 1;
        // It was on its way there for nothing.
        if (empty && n.task.kind === 'forage' && n.task.patchId === patch.id) {
          helped = true;
          experience(n, v.id, 'spared', hungerOfWalk(n, n.path.length - n.pathIndex));
          scouted ||= m.scouted === true;
        }
        told ??= { patch, empty };
      } else if (m.portionsSeen > 0 && (lost || patch.kind === 'granary')) {
        remember(world, n, patch, m, false, v.id);
        // It may have forgotten another site to make room.
        compare(news, n);
        if (lost) scouted ||= m.scouted === true;
        if (m.scouted) places += 1;
        told ??= { patch, empty: false };
      }
    }
    if (!told) continue;
    v.mind.newsTold += 1;
    // What a neighbour's scouting turned up, it needn't go and look for.
    if (places > 0) {
      observe(n.mind.beliefs.others.foraging.brings, places);
      seeDone(world, n, v, 'foraging');
    }
    if (helped || (lost && knowsFood(world, n))) {
      v.mind.helped += 1;
      if (scouted) v.mind.helpedSinceScout += 1;
    }
    record(n, {
      tick: world.tick,
      kind: 'told',
      neighbourId: v.id,
      food: told.patch.kind,
      region: regionAt(world, told.patch.cell),
      empty: told.empty,
    });
  }
}

/** What a villager could tell about the food sites it knows, and how that compares with what one neighbour knows. */
interface News {
  sites: readonly Memory[];
  /** Where each site stands in `sites`, by its patch id. */
  siteAt: number[];
  /** How many of the sites have food. */
  withFood: number;
  /** Where the granary stands in `sites`, if it has grain; -1 if not. */
  grain: number;
  /** What the neighbour remembers of each of the sites, if it knows it. */
  theirs: (Memory | undefined)[];
  /** One of the sites was seen later than the neighbour last knew. */
  fresher: boolean;
  /** One of them has food again since then, or none any more. Grain in the granary counts even if it never knew. */
  changed: boolean;
  /** One of them has food, and the neighbour doesn't know it. */
  isNew: boolean;
}

/** Compares what a villager could tell with what `n` remembers. */
function compare(news: News, n: Villager): void {
  const { sites, siteAt, theirs } = news;
  let knowsWithFood = 0;
  news.fresher = false;
  news.changed = false;
  for (let i = 0; i < sites.length; i++) theirs[i] = undefined;
  for (const x of n.memory) {
    const i = siteAt[x.patchId];
    if (i === undefined) continue;
    const m = sites[i]!;
    theirs[i] = x;
    if (m.portionsSeen > 0) knowsWithFood += 1;
    if (x.tickSeen >= m.tickSeen) continue;
    news.fresher = true;
    if (x.portionsSeen > 0 !== m.portionsSeen > 0) news.changed = true;
  }
  news.isNew = knowsWithFood < news.withFood;
  if (news.grain >= 0 && !theirs[news.grain]) news.changed = true;
}

/** Whether `n` is awake and at most `reach` cells from `v`. */
export function inEarshot(world: World, v: Villager, n: Villager, reach: number): boolean {
  // Most are far away: a quick look first.
  if (Math.abs(n.x - v.x) > reach + 1 || Math.abs(n.z - v.z) > reach + 1) return false;
  return n.alive && !isAsleep(n) && cellsApart(world.terrain, v, n) <= reach;
}

/** Whose word it has that there is food at a site: nobody's once it has seen for itself, or heard that it is empty. */
function saidBy(memory: Memory, by: number | undefined): void {
  if (by !== undefined) memory.by = by;
  else if (memory.by !== undefined) delete memory.by;
}

/** It remembers a site as someone else last saw it. */
function refresh(memory: Memory, seen: Memory): void {
  memory.portionsSeen = seen.portionsSeen;
  memory.tickSeen = seen.tickSeen;
  // Only if it's there: taking away what isn't there is slow too.
  if (memory.scouted) delete memory.scouted;
}

/**
 * An elder warns awake neighbours when it remembers the coming season growing
 * clearly less food than this one. Who knows nothing of that season yet believes
 * it part of the way (ELDER_TRUST) from what it sees growing now.
 */
export function tellOfSeason(world: World, v: Villager): void {
  if (isAsleep(v)) return;
  const now = seasonOf(world);
  const season = comingSeason(world);
  const remembered = v.mind.beliefs.seasonGrowth;
  if (known(remembered[season]) >= known(remembered[now]) * LEAN_SEASON) return;
  const here = currentCell(world, v);
  for (const n of world.villagers) {
    if (n.id === v.id || !n.alive || isAsleep(n)) continue;
    const growth = n.mind.beliefs.seasonGrowth;
    if (growth[season].count > 0) continue;
    if (cellDistance(world.terrain, currentCell(world, n), here) > SOCIAL_NOTICE_RADIUS * v.traits.sociability)
      continue;
    const seen = known(growth[now], known(remembered[now]));
    observe(growth[season], seen + ELDER_TRUST * (known(remembered[season]) - seen), SEEN_WEIGHT);
    record(n, { tick: world.tick, kind: 'toldSeason', neighbourId: v.id, season });
  }
}

export function isAsleep(v: Villager): boolean {
  // So is a baby, as far as anyone can talk to it.
  if (v.task.kind === 'held') return true;
  if (v.task.kind === 'follow') return v.task.resting;
  return (v.task.kind === 'rest' && v.task.resting) || (v.task.kind === 'shelter' && v.task.inside && !v.task.fire);
}

function forget(v: Villager, patchId: number): void {
  v.memory = v.memory.filter((m) => m.patchId !== patchId);
}

// ── Decisions ───────────────────────────────────────────────────────────────

/** Is the villager's task part of this activity? */
function taskBelongsTo(v: Villager, kind: ActivityKind): boolean {
  switch (v.task.kind) {
    case 'forage':
    case 'explore':
    case 'eat':
      return kind === 'eat';
    case 'rest':
      return kind === 'rest';
    case 'shelter':
      return kind === 'shelter';
    case 'wander':
      return kind === 'wander';
    case 'chop':
      return kind === 'buildCottage' || kind === 'buildGranary' || kind === 'buildBridge';
    case 'deliver':
      if (v.task.to === 'campfire') return kind === 'gatherWood';
      if (v.task.to === 'bridge') return kind === 'buildBridge';
      return v.task.to === 'granary' ? kind === 'buildGranary' || kind === 'harvest' : kind === 'buildCottage';
    case 'gather':
      return kind === 'gatherWood';
    case 'lightFire':
      return kind === 'lightFire';
    case 'harvest':
      return kind === 'harvest';
    case 'dig':
      return kind === (v.task.crop === 'field' ? 'clearField' : 'plantBush');
    case 'scout':
      return kind === 'scout';
    case 'mend':
      return kind === 'mend';
    case 'visit':
      return kind === (v.task.away ? 'travel' : 'visit');
    case 'feed':
      return kind === 'feed';
    case 'follow':
      return kind === 'follow';
    case 'bringHome':
      return needsHands(kind);
    case 'move':
      return kind === 'move';
    case 'pickHerbs':
    case 'treat':
      return kind === 'heal';
    case 'fetchBody':
    case 'bury':
      return kind === 'bury';
    default:
      return false;
  }
}

/**
 * Looks around and, at a decision point, chooses an activity (activity.ts);
 * then carries on with its task, or starts the activity's next task. Nothing
 * interrupts a meal, its own or a baby's.
 */
export function decide(world: World, v: Villager): void {
  v.nextDecisionTick = world.tick + DECISION_INTERVAL_TICKS;
  perceive(world, v);
  if (world.news && canDo(world, v, 'scout')) tellNeighbours(world, v);
  if (v.elder) tellOfSeason(world, v);
  if (v.task.kind === 'eat' || (v.task.kind === 'feed' && v.task.untilTick !== null)) return;
  // Someone else saw to the fire: nothing left to do there.
  if (v.task.kind === 'lightFire' && !fireNeedsLighting(world, villageOf(world, v))) takeBreak(world, v);
  const kind = isDecisionPoint(world, v) ? chooseActivity(world, v).chosen : v.mind.current;
  if (kind === null) return;
  // It breaks off a burial: the body stays here.
  if (v.carrying === 'body' && kind !== 'bury') layDown(world, v);

  if (kind === 'eat') {
    if (v.task.kind === 'forage') {
      if (v.task.secondHelping) return;
      const onDrop = world.patches[v.task.patchId]?.kind === 'drop';
      const valid = forageTargetStillValid(world, v, v.task.patchId);
      if (valid && (onDrop || !learnedOfDrop(world, v))) return;
      // The food turned out to be gone before arrival: a failed trip. Otherwise it has learned
      // of a drop, and chooses again now that there is one more thing to choose from.
      if (valid) endChoice(world, v);
      else {
        learnFromTrip(world, v, false);
        noteMisled(v);
        resolveChoice(world, v, 'failed', stillLooking(world, v));
      }
    } else if (v.task.kind === 'explore') {
      // A search goes on until it turns up new food, which it then eats as part of the
      // same choice, or until it runs out of time: a failed trip.
      if (goToNearestSite(world, v, (p) => isNewFind(world, v, p))) return;
      if (world.tick < v.task.giveUpTick) return;
      resolveChoice(world, v, 'failed', stillLooking(world, v));
    } else {
      endChoice(world, v);
    }
    startForaging(world, v);
    return;
  }

  // Carrying on: the task already serves the activity.
  if (v.task.kind === 'treat' && kind === 'heal') {
    followPatient(world, v);
    return;
  }
  if (v.task.kind === 'visit' && taskBelongsTo(v, kind)) {
    followHost(world, v);
    return;
  }
  if (v.task.kind === 'feed' && kind === 'feed') {
    followBaby(world, v);
    return;
  }
  if (v.task.kind === 'follow' && kind === 'follow') {
    keepUp(world, v);
    return;
  }
  if (taskBelongsTo(v, kind)) return;
  if (kind === 'wander' && v.task.kind === 'idle' && world.tick < v.task.untilTick) return;

  endChoice(world, v);
  if (v.carrying === 'baby' && needsHands(kind)) startBringHome(world, v, kind);
  else startActivity(world, v, kind);
}

/** The first task of an activity, or the next. */
function startActivity(world: World, v: Villager, kind: ActivityKind): void {
  switch (kind) {
    case 'rest':
      startRest(world, v);
      return;
    case 'shelter':
      startShelter(world, v);
      return;
    case 'wander':
      startWander(world, v);
      return;
    case 'visit':
    case 'travel':
      startVisit(world, v, kind);
      return;
    case 'feed':
      startFeed(world, v);
      return;
    case 'follow':
      startFollow(world, v);
      return;
    case 'scout':
      startScout(world, v);
      return;
    case 'mend':
      startMend(world, v);
      return;
    case 'move':
      startMove(world, v);
      return;
    default:
      startWork(world, v, kind);
  }
}

/**
 * Worth walking to: seen with food, or a bush seen empty long enough ago that
 * it may have regrown. An empty granary only fills when someone stocks it, so
 * it is not rechecked.
 */
function worthVisiting(world: World, m: Memory): boolean {
  const patch = world.patches[m.patchId];
  if (!patch?.active) return false;
  if (m.portionsSeen > 0) return true;
  return patch.kind !== 'granary' && world.tick - m.tickSeen >= RECHECK_AFTER_TICKS;
}

function forageTargetStillValid(world: World, v: Villager, patchId: number): boolean {
  const memory = v.memory.find((m) => m.patchId === patchId);
  if (!memory) return false;
  // It may have set out hoping that an empty bush had grown some: until it sees or hears that it hasn't.
  if (world.judging && isWild(world.patches[patchId]) && v.task.kind === 'forage')
    return memory.portionsSeen > 0 || memory.tickSeen <= v.task.seen.tickSeen;
  return worthVisiting(world, memory);
}

/** Its memory of the nearest food drop it knows to have food left. */
function dropMemory(world: World, v: Villager): Memory | undefined {
  const here = currentCell(world, v);
  const far = (m: Memory) => cellDistance(world.terrain, world.patches[m.patchId]!.cell, here);
  return v.memory
    .filter((m) => world.patches[m.patchId]?.kind === 'drop' && worthVisiting(world, m))
    .sort((a, b) => far(a) - far(b) || a.patchId - b.patchId)[0];
}

/** It knows of a food drop, and didn't when it chose where to go. */
function learnedOfDrop(world: World, v: Villager): boolean {
  const { pending } = v.learning;
  return pending !== null && !pending.decision.valid.includes('drop') && dropMemory(world, v) !== undefined;
}

/** Berry colours the villager knows a site worth visiting for: its valid berry actions. */
export function knownWild(world: World, v: Villager): WildFood[] {
  if (world.judging) return WILD_FOODS.filter((colour) => bushOptions(world, v, colour).length > 0);
  return WILD_FOODS.filter((colour) =>
    v.memory.some((m) => world.patches[m.patchId]?.kind === colour && worthVisiting(world, m)),
  );
}

/** Berry colours it thinks it knows food of. */
function expectedWild(world: World, v: Villager): WildFood[] {
  return world.judging ? WILD_FOODS.filter((food) => expectsBerries(world, v, food)) : knownWild(world, v);
}

/** What the villager senses when it chooses (SENSES order), each 0–1. */
export function sense(world: World, v: Villager): number[] {
  const here = currentCell(world, v);
  const site = (colour: WildFood) => {
    if (world.judging) {
      const best = bushOptions(world, v, colour)[0];
      return best
        ? { near: 1 - Math.min(best.distance, FAR_AWAY) / FAR_AWAY, likely: best.chance }
        : { near: 0, likely: 0 };
    }
    let nearest: Memory | null = null;
    let distance = Infinity;
    for (const m of v.memory) {
      const patch = world.patches[m.patchId];
      if (patch?.kind !== colour || !worthVisiting(world, m)) continue;
      const d = cellDistance(world.terrain, patch.cell, here);
      if (d < distance || (d === distance && m.patchId < (nearest?.patchId ?? Infinity))) {
        nearest = m;
        distance = d;
      }
    }
    if (!nearest) return { near: 0, likely: 0 };
    return { near: 1 - Math.min(distance, FAR_AWAY) / FAR_AWAY, likely: nearest.portionsSeen > 0 ? 1 : 0 };
  };
  const amber = site('amber');
  const violet = site('violet');
  const fish = site('fish');
  const near = (m: Memory | undefined) =>
    m ? 1 - Math.min(cellDistance(world.terrain, world.patches[m.patchId]!.cell, here), FAR_AWAY) / FAR_AWAY : 0;
  const granaryKnown = granaryMemory(world, v);
  return [
    v.hunger / 100,
    Math.max(0, v.hunger - RECOVERY_MAX_HUNGER) / (100 - RECOVERY_MAX_HUNGER),
    v.health / 100,
    v.energy / 100,
    amber.near,
    violet.near,
    amber.likely,
    violet.likely,
    world.droughtLevel,
    v.memory.length / MEMORY_SIZE,
    near(granaryKnown),
    granaryKnown && granaryKnown.portionsSeen > 0 ? 1 : 0,
    near(dropMemory(world, v)),
    fish.near,
    fish.likely,
  ];
}

/** Its memory of the nearest granary that had food when last seen, or else of the nearest it has seen built. Whose it is doesn't matter. */
function granaryMemory(world: World, v: Villager): Memory | undefined {
  const known = v.memory.filter((m) => world.patches[m.patchId]?.kind === 'granary');
  if (known.length < 2) return known[0];
  const here = currentCell(world, v);
  const far = (m: Memory) => cellDistance(world.terrain, world.patches[m.patchId]!.cell, here);
  const stocked = known.filter((m) => worthVisiting(world, m));
  return (stocked.length > 0 ? stocked : known).sort((a, b) => far(a) - far(b) || a.patchId - b.patchId)[0];
}

/**
 * How it weighs the grain it knows of, or null if it knows of none. Unlike a bush, an empty granary is not
 * worth checking again after a while: it fills only when someone stocks it.
 */
export function storedGrain(world: World, v: Villager): GrainChoice | null {
  const m = granaryMemory(world, v);
  if (!m || !worthVisiting(world, m)) return null;
  const choice = weighGrain(world, v, m.portionsSeen);
  return world.weighing && world.policy === 'learning' ? choice : { ...choice, takes: true };
}

/** It knows food worth walking to: a berry site, a drop, or grain in the granary. */
export function knowsFood(world: World, v: Villager): boolean {
  return v.memory.some((m) => {
    const patch = world.patches[m.patchId];
    return world.judging && isWild(patch) ? expectsToEat(world, v, m, patch) : worthVisiting(world, m);
  });
}

/** What it chooses between that is somewhere it knows. */
const WALKED_TO = ['amber', 'violet', 'granary', 'drop', 'fish'] as const;

/**
 * What it reckons starving on the way would cost it, in health, for food so far away that its network can't tell how
 * far. It reckons with what it has learned of starving and of its own hunger: knowing nothing of it, it sees no cost.
 */
export function walkTolls(world: World, v: Villager, senses: readonly number[]): WalkTolls {
  const tolls: WalkTolls = {};
  const here = currentCell(world, v);
  for (const action of WALKED_TO) {
    // As near as the network can tell apart, or not known at all.
    if (senses[SENSES.indexOf(`${action}Near`)] !== 0) continue;
    const memory =
      action === 'granary'
        ? granaryMemory(world, v)
        : action === 'drop'
          ? dropMemory(world, v)
          : bushOptions(world, v, action)[0]?.memory;
    const patch = memory && world.patches[memory.patchId];
    if (!patch) continue;
    const toll = starvingToll(world, v, v.hunger, cellDistance(world.terrain, patch.cell, here) / WALK_PER_TICK);
    if (toll > 0) tolls[action] = toll;
  }
  return tolls;
}

/** What it can choose between: searching, and the food it knows of, but for grain it would rather leave in the store. */
export function validActions(world: World, v: Villager, grain = storedGrain(world, v)): ForageAction[] {
  const valid: ForageAction[] = [...knownWild(world, v), 'explore'];
  if (grain?.takes) valid.push('granary');
  if (dropMemory(world, v)) valid.push('drop');
  return valid;
}

/** Where a failed trip leaves it. */
function stillLooking(world: World, v: Villager): StillLooking {
  return { valid: validActions(world, v), senses: sense(world, v), band: hungerBand(v.hunger) };
}

/** Food a search was looking for: of a kind that was no option when the villager chose. */
function isNewFind(world: World, v: Villager, patch: FoodPatch): boolean {
  // The granary is not something a search turns up: whoever looks for new food would only walk back to it (docs/DECISIONS.md).
  if (patch.kind === 'granary') return false;
  const decision = v.learning.pending?.decision;
  const had: readonly ForageAction[] = (isWild(patch) ? decision?.expected : decision?.valid) ?? [];
  if (had.includes(patch.kind)) return false;
  // Food it has come across, or heard of, since it set out searching.
  if (world.judging) {
    const since = decision?.tick ?? 0;
    if (!v.memory.some((m) => m.patchId === patch.id && m.portionsSeen > 0 && m.tickSeen >= since)) return false;
  }
  // One it has learned to think less of than of searching on isn't what it was looking for.
  if (world.judging && world.policy === 'learning') {
    const now = valuesNow(world, v, sense(world, v));
    if (now[patch.kind] < now.explore) return false;
  }
  return true;
}

/** The quickest way from where it is to a cell, as far as it knows how fast it gets on. Null if there is none. */
const wayTo = (world: World, v: Villager, to: number) =>
  findPath(world.terrain, currentCell(world, v), to, ...pathCosts(v));

function setRoute(v: Villager, path: number[]): void {
  v.path = path;
  v.pathIndex = 0;
}

/**
 * Walks to the nearest remembered site that passes `accept`, trying further
 * sites if a route can't be found. Returns false if none could be reached.
 */
function goToNearestSite(world: World, v: Villager, accept: (patch: FoodPatch) => boolean): boolean {
  const here = currentCell(world, v);
  const candidates = v.memory
    .filter((m) => worthVisiting(world, m) && accept(world.patches[m.patchId] as FoodPatch))
    .map((m) => ({ m, distance: cellDistance(world.terrain, world.patches[m.patchId]?.cell ?? here, here) }))
    .sort((a, b) => a.distance - b.distance || a.m.patchId - b.m.patchId);
  return goToFirst(
    world,
    v,
    candidates.map(({ m }) => m),
  );
}

/** Walks to the first of these sites a route can be found to. Returns false if there is none. */
function goToFirst(world: World, v: Villager, sites: readonly Memory[]): boolean {
  for (const m of sites) {
    const patch = world.patches[m.patchId];
    if (!patch) continue;
    const path = wayTo(world, v, patch.cell);
    if (path) {
      v.task = {
        kind: 'forage',
        patchId: patch.id,
        destination: patch.cell,
        secondHelping: false,
        seen: { portionsSeen: m.portionsSeen, tickSeen: m.tickSeen },
        ...(m.by === undefined ? {} : { by: m.by }),
      };
      setRoute(v, path);
      return true;
    }
    record(v, { tick: world.tick, kind: 'unreachable', food: patch.kind, region: regionAt(world, patch.cell) });
    forget(v, patch.id);
  }
  return false;
}

/**
 * Goes looking for food. The villager's learning picks amber, violet, the granary,
 * a food drop or explore among what it knows a site for; of the bushes of that berry
 * it goes to the one where it expects to eat soonest (bushes.ts).
 */
export function startForaging(world: World, v: Villager): void {
  const senses = sense(world, v);
  const tolls = walkTolls(world, v, senses);
  const grain = storedGrain(world, v);
  const valid = validActions(world, v, grain);
  const decision = chooseAction(world, v, valid, senses, expectedWild(world, v), tolls, grain);
  beginChoice(v, decision);
  if (decision.action === 'explore') {
    startExplore(world, v, world.tick + SEARCH_TICKS);
    return;
  }
  const target = decision.action;
  if (target === 'granary' || target === 'drop') {
    if (goToNearestSite(world, v, (p) => p.kind === target)) return;
  } else {
    const options = bushOptions(world, v, target);
    const goes = world.judging
      ? goToFirst(
          world,
          v,
          options.map((o) => o.memory),
        )
      : goToNearestSite(world, v, (p) => p.kind === target);
    if (goes) {
      noteBush(world, v, target, options);
      return;
    }
  }
  // Every known site of that kind turned out to be unreachable.
  resolveChoice(world, v, 'failed', stillLooking(world, v));
  v.task = { kind: 'idle', untilTick: world.tick + 1 };
  setRoute(v, []);
}

/** Keeps why it goes to this bush, for the panel and the headless comparison. */
function noteBush(world: World, v: Villager, food: WildFood, options: readonly BushOption[]): void {
  if (v.task.kind !== 'forage') return;
  const { patchId, destination, seen } = v.task;
  const chosen = options.find((o) => o.memory.patchId === patchId);
  if (!chosen) return;
  const nearest = options.reduce((a, b) => (b.distance < a.distance ? b : a));
  v.learning.lastBush = {
    tick: world.tick,
    food,
    patchId,
    region: regionAt(world, destination),
    portionsSeen: seen.portionsSeen,
    age: world.tick - seen.tickSeen,
    chance: chosen.chance,
    nearer: nearest.distance < chosen.distance ? nearest.chance : null,
    ate: null,
  };
}

function randomReachableCell(world: World, v: Villager, minDistance: number, maxDistance: number): number[] | null {
  const here = currentCell(world, v);
  for (let attempt = 0; attempt < 12; attempt++) {
    const range = Math.round(maxDistance);
    const i = cellI(world.terrain, here) + nextInt(v.rng, range * 2 + 1) - range;
    const j = cellJ(world.terrain, here) + nextInt(v.rng, range * 2 + 1) - range;
    if (!inBounds(world.terrain, i, j)) continue;
    const target = cellIndex(world.terrain, i, j);
    const distance = cellDistance(world.terrain, target, here);
    if (distance < minDistance || distance > maxDistance) continue;
    if (!isWalkableType(world.terrain.cells[target] ?? 2)) continue;
    const path = wayTo(world, v, target);
    if (path) return path;
  }
  return null;
}

/** Searches for food: walks to random places until `giveUpTick`. */
export function startExplore(world: World, v: Villager, giveUpTick: number): void {
  const path = randomReachableCell(world, v, SEARCH_MIN_DISTANCE, SEARCH_MAX_DISTANCE * v.traits.curiosity);
  if (!path || path.length === 0) {
    endChoice(world, v);
    v.task = { kind: 'idle', untilTick: world.tick + DECISION_INTERVAL_TICKS };
    setRoute(v, []);
    return;
  }
  const destination = path[path.length - 1] ?? currentCell(world, v);
  const knewFood = (v.learning.pending?.decision.valid.length ?? 1) > 1;
  const last = v.events[v.events.length - 1];
  if (last?.kind !== 'exploring' || last.knewFood !== knewFood)
    record(v, { tick: world.tick, kind: 'exploring', region: regionAt(world, destination), knewFood });
  v.task = { kind: 'explore', destination, giveUpTick };
  setRoute(v, path);
}

/** Rests at home if it's close, otherwise where they stand. */
export function startRest(world: World, v: Villager): void {
  endChoice(world, v);
  const here = currentCell(world, v);
  const door = homeDoor(world, v);
  const path = wayTo(world, v, door);
  if (!path || path.length > REST_AT_HOME_MAX_STEPS) {
    v.task = { kind: 'rest', destination: here, resting: true };
    setRoute(v, []);
    return;
  }
  v.task = { kind: 'rest', destination: door, resting: path.length === 0 };
  setRoute(v, path);
}

export function startWander(world: World, v: Villager): void {
  endChoice(world, v);
  const path = randomReachableCell(world, v, 2, 7);
  if (!path) {
    v.task = { kind: 'idle', untilTick: world.tick + 20 };
    setRoute(v, []);
    return;
  }
  v.task = { kind: 'wander', destination: path[path.length - 1] ?? currentCell(world, v) };
  setRoute(v, path);
}

/**
 * Goes home, however far, and stays inside; in a cold spell, tent dwellers sit
 * round the campfire instead while it burns and has a free spot. Rests where it
 * is if home can't be reached.
 */
export function startShelter(world: World, v: Villager): void {
  const { campfire, places } = villageOf(world, v);
  if (campfire.burning && world.sky.kind === 'cold' && homeOf(world, v)?.kind === 'tent') {
    const taken = new Set<number>();
    for (const o of world.villagers)
      if (o.alive && o.id !== v.id && o.task.kind === 'shelter' && o.task.fire) taken.add(o.task.destination);
    const free = places.campfire.spots.filter((s) => !taken.has(s));
    const seat = routeToNearby(world, v, free, 1);
    if (seat) {
      v.task = {
        kind: 'shelter',
        destination: seat.spot,
        inside: seat.path.length === 0,
        since: world.tick,
        fire: true,
      };
      setRoute(v, seat.path);
      return;
    }
  }
  const door = homeDoor(world, v);
  const path = wayTo(world, v, door);
  if (!path) {
    v.task = { kind: 'rest', destination: currentCell(world, v), resting: true };
    setRoute(v, []);
    return;
  }
  v.task = { kind: 'shelter', destination: door, inside: path.length === 0, since: world.tick, fire: false };
  setRoute(v, path);
}

/** Walks somewhere as far off as a search for food goes, to see what grows there. */
export function startScout(world: World, v: Villager): void {
  const path = randomReachableCell(world, v, SEARCH_MIN_DISTANCE, SEARCH_MAX_DISTANCE * v.traits.curiosity);
  if (!path || path.length === 0) {
    v.task = { kind: 'idle', untilTick: world.tick + DECISION_INTERVAL_TICKS };
    setRoute(v, []);
    return;
  }
  v.task = { kind: 'scout', destination: path[path.length - 1] ?? currentCell(world, v) };
  setRoute(v, path);
}

/** Goes to see someone near it, or in another village (company.ts). */
function startVisit(world: World, v: Villager, kind: 'visit' | 'travel'): void {
  const trip = kind === 'travel' ? bestTrip(world, v) : null;
  const host = trip ? trip.host : kind === 'visit' ? chooseHost(world, v) : null;
  if (!host) {
    v.task = { kind: 'idle', untilTick: world.tick + DECISION_INTERVAL_TICKS };
    setRoute(v, []);
    return;
  }
  v.task = { kind: 'visit', hostId: host.id, destination: currentCell(world, v), untilTick: null };
  if (trip) {
    v.task.away = { village: villageOf(world, host).name, stay: trip.stay };
    v.mind.trip ??= world.tick;
  }
  setRoute(v, []);
  followHost(world, v);
}

/**
 * Walks to whoever it is visiting and stays beside them, wherever they go, until the visit is over or they turn in.
 * Someone in another village it looks for at their home, until people in that part of the land can tell it where they
 * are; and if they are asleep it waits there.
 */
function followHost(world: World, v: Villager): void {
  if (v.task.kind !== 'visit') return;
  const { away, hostId, untilTick } = v.task;
  const onTheWay = away !== undefined && untilTick === null;
  const host = onTheWay ? villagerById(world, hostId) : hostOf(world, v);
  if (!host?.alive || (untilTick !== null && world.tick >= untilTick)) {
    takeBreak(world, v);
    return;
  }
  const found = !onTheWay || (!isAsleep(host) && inSamePart(world, v, host));
  const there = found ? currentCell(world, host) : homeDoor(world, host);
  const apart = cellDistance(world.terrain, there, currentCell(world, v));
  if (apart <= VISIT_REACH) {
    setRoute(v, []);
    if (untilTick !== null) return;
    if (!found) {
      v.task = { kind: 'idle', untilTick: world.tick + VISIT_TICKS / 2 };
      return;
    }
    v.task.untilTick = world.tick + (away?.stay ?? VISIT_TICKS);
    const { name } = villageOf(world, host);
    record(v, {
      tick: world.tick,
      kind: 'visited',
      neighbourId: host.id,
      region: regionAt(world, there),
      ...(!sameVillage(world, v, host) && villageAt(world, host) === name && { village: name }),
    });
    return;
  }
  // From afar it needn't look for a new way at every step they take.
  const moved = cellDistance(world.terrain, there, v.task.destination);
  if (isWalking(v) && moved <= (away ? apart / 4 : 0)) return;
  const path = wayTo(world, v, there);
  if (!path) {
    takeBreak(world, v);
    return;
  }
  v.task.destination = there;
  setRoute(v, path);
}

/** Whoever this child stays with is asleep, and it is right beside them. */
function liesBeside(world: World, v: Villager): boolean {
  const leader = leaderOf(world, v);
  return !!leader && isAsleep(leader) && currentCell(world, leader) === currentCell(world, v);
}

/** A child goes to whoever it wants to stay with. */
function startFollow(world: World, v: Villager): void {
  const leader = whomToFollow(world, v);
  if (!leader) {
    v.task = { kind: 'idle', untilTick: world.tick + DECISION_INTERVAL_TICKS };
    setRoute(v, []);
    return;
  }
  dropCarried(v);
  v.task = { kind: 'follow', leaderId: leader.id, destination: currentCell(world, v), resting: false };
  setRoute(v, []);
  keepUp(world, v);
}

/** Stays beside whoever it goes along with, wherever they are, until it chooses something else or they are gone. */
function keepUp(world: World, v: Villager): void {
  if (v.task.kind !== 'follow') return;
  const leader = leaderOf(world, v);
  if (!leader) {
    takeBreak(world, v);
    return;
  }
  const there = currentCell(world, leader);
  const apart = cellDistance(world.terrain, there, currentCell(world, v));
  // It lies down right beside them, or goes in with them.
  if (apart <= (isAsleep(leader) ? 0 : VISIT_REACH)) {
    setRoute(v, []);
    return;
  }
  // From afar it needn't look for a new way at every step they take.
  if (isWalking(v) && cellDistance(world.terrain, there, v.task.destination) <= apart / 4) return;
  const path = wayTo(world, v, there);
  if (!path) {
    takeBreak(world, v);
    return;
  }
  v.task.destination = there;
  setRoute(v, path);
}

/** Goes to the child it means to feed, with its hands free for a baby. */
function startFeed(world: World, v: Villager): void {
  const baby = nextToFeed(world, v);
  if (!baby) {
    v.task = { kind: 'idle', untilTick: world.tick + DECISION_INTERVAL_TICKS };
    setRoute(v, []);
    return;
  }
  if (v.carrying !== 'baby') dropCarried(v);
  v.task = { kind: 'feed', babyId: baby.id, destination: currentCell(world, v), untilTick: null };
  setRoute(v, []);
  followBaby(world, v);
}

/** On the way to a child: once there it takes up a baby, or has a child stand still, and begins to feed it. It stops if there is no more need. */
function followBaby(world: World, v: Villager): void {
  if (v.task.kind !== 'feed' || v.task.untilTick !== null) return;
  const baby = villagerById(world, v.task.babyId);
  if (!baby || !canFeed(world, v, baby)) {
    takeBreak(world, v);
    return;
  }
  const there = currentCell(world, baby);
  if (cellDistance(world.terrain, there, currentCell(world, v)) <= VISIT_REACH) {
    setRoute(v, []);
    if (isBaby(baby, world.tick)) takeUp(world, v, baby);
    else waitToBeFed(world, v, baby);
    v.task.untilTick = world.tick + FEED_TICKS;
    return;
  }
  if (there === v.task.destination && isWalking(v)) return;
  const path = wayTo(world, v, there);
  if (!path) {
    takeBreak(world, v);
    return;
  }
  v.task.destination = there;
  setRoute(v, path);
}

/** A child stops for whoever has come to feed it, unless it is asleep or staying with them anyway. */
function waitToBeFed(world: World, v: Villager, child: Villager): void {
  if (isAsleep(child) || leaderOf(world, child) === v) return;
  const untilTick = world.tick + FEED_TICKS;
  child.task = { kind: 'idle', untilTick };
  setRoute(child, []);
  child.nextDecisionTick = untilTick;
  child.mind.interrupted = true;
}

/** Brings the baby in its arms home and lays it down there, to have its hands free for what it means to do. */
function startBringHome(world: World, v: Villager, kind: ActivityKind): void {
  const baby = babyHeldBy(world, v);
  const door = homeDoor(world, baby ?? v);
  const path = baby ? wayTo(world, v, door) : null;
  if (path && path.length > 0) {
    v.task = { kind: 'bringHome', destination: door };
    setRoute(v, path);
    return;
  }
  layBabyDown(world, v);
  // How long the work itself takes is counted from here.
  if (v.mind.started) v.mind.started.tick = world.tick;
  startActivity(world, v, kind);
}

/** Sets out for where it wants to live, first to a baby that comes too. Once there, it makes its home there. */
function startMove(world: World, v: Villager): void {
  // They have made up their minds to stay after all.
  if (!v.mind.move?.goes) {
    takeBreak(world, v);
    return;
  }
  const { cell, baby } = nextStop(world, v);
  const path = wayTo(world, v, cell);
  if (path && path.length > 0) {
    v.task = { kind: 'move', destination: cell };
    setRoute(v, path);
    return;
  }
  if (path && baby) {
    if (v.carrying === 'body') layDown(world, v);
    dropCarried(v);
    takeUp(world, v, baby);
    startMove(world, v);
    return;
  }
  if (path && settleDown(world, v)) {
    takeBreak(world, v);
    return;
  }
  // Somebody stands where the fire goes, or there is no way: it tries again.
  v.task = { kind: 'idle', untilTick: world.tick + DECISION_INTERVAL_TICKS };
  setRoute(v, []);
}

/** Goes home and mends its torn tent. */
export function startMend(world: World, v: Villager): void {
  const door = homeDoor(world, v);
  const path = wayTo(world, v, door);
  if (!path) {
    v.task = { kind: 'idle', untilTick: world.tick + DECISION_INTERVAL_TICKS };
    setRoute(v, []);
    return;
  }
  v.task = { kind: 'mend', destination: door, untilTick: path.length === 0 ? world.tick + MEND_TICKS : null };
  setRoute(v, path);
}

// ── Work: wood, cottages and the granary ────────────────────────────────────

/** Ticks this villager needs for a job that takes `ticks` at strength 1 without practice. */
function workTicks(world: World, v: Villager, skill: Skill, ticks: number): number {
  return Math.max(1, Math.round(ticks / abilityFor(v, skill, world.tick)));
}

/** The `count` spots with the least `distance`, nearest first, and the lower cell first where it is the same. */
function nearestFew(spots: readonly number[], count: number, distance: (spot: number) => number): number[] {
  const few: { spot: number; distance: number }[] = [];
  for (const spot of spots) {
    const d = distance(spot);
    let k = few.length;
    while (k > 0 && (d < few[k - 1]!.distance || (d === few[k - 1]!.distance && spot < few[k - 1]!.spot))) k--;
    if (k >= count) continue;
    few.splice(k, 0, { spot, distance: d });
    if (few.length > count) few.pop();
  }
  return few.map((f) => f.spot);
}

/** One of the `count` spots nearest `here`, chosen with the villager's stream so workers spread out, and a route to it. */
function routeToNearby(world: World, v: Villager, spots: readonly number[], count: number) {
  const here = currentCell(world, v);
  const nearest = nearestFew(spots, count, (spot) => cellDistance(world.terrain, spot, here));
  const first = nextInt(v.rng, nearest.length);
  for (let k = 0; k < nearest.length; k++) {
    const spot = nearest[(first + k) % nearest.length]!;
    const path = wayTo(world, v, spot);
    if (path) return { spot, path };
  }
  return null;
}

type DeliverTo = Extract<Task, { kind: 'deliver' }>['to'];

function startDelivery(world: World, v: Villager, to: DeliverTo): boolean {
  const { places, crossing } = villageOf(world, v);
  if (to === 'campfire' || to === 'bridge') {
    // Any side of the fire will do, and either bank.
    const spots = to === 'campfire' ? places.campfire.spots : crossing ? banksOf(crossing) : [];
    const route = routeToNearby(world, v, spots, 1);
    if (!route) return false;
    v.task = { kind: 'deliver', destination: route.spot, to };
    setRoute(v, route.path);
    if (route.path.length === 0) deliver(world, v);
    return true;
  }
  const door = to === 'granary' ? places.granary?.door : places.plots[to]?.door;
  if (door === undefined) return false;
  const path = wayTo(world, v, door);
  if (!path) return false;
  v.task = { kind: 'deliver', destination: door, to };
  setRoute(v, path);
  if (path.length === 0) deliver(world, v);
  return true;
}

/** Not to a tree that somebody else is felling, or on the way to: it is gone before a second one is done. */
function startChop(world: World, v: Villager): boolean {
  const { terrain } = world;
  const taken = new Set<number | undefined>();
  for (const o of world.villagers)
    if (o.alive && o.id !== v.id && o.task.kind === 'chop') taken.add(treeBeside(terrain, o.task.destination));
  const free = terrain.woodcuts.filter((spot) => !taken.has(treeBeside(terrain, spot)));
  const route = routeToNearby(world, v, free, 4);
  if (!route) return false;
  const untilTick = route.path.length === 0 ? world.tick + workTicks(world, v, 'building', CUT_WOOD_TICKS) : null;
  v.task = { kind: 'chop', destination: route.spot, untilTick };
  setRoute(v, route.path);
  return true;
}

/** Fallen branches lie by the trees and stumps: it goes to a spot that makes a short way round to the fire. */
function startGather(world: World, v: Villager): boolean {
  const here = currentCell(world, v);
  const fire = villageOf(world, v).places.campfire.cell;
  const way = (c: number) => cellDistance(world.terrain, c, here) + cellDistance(world.terrain, c, fire);
  const nearest = nearestFew(world.terrain.undergrowth, 4, way);
  const route = routeToNearby(world, v, nearest, 4);
  if (!route) return false;
  const untilTick = route.path.length === 0 ? world.tick + workTicks(world, v, 'building', FIREWOOD_TICKS) : null;
  v.task = { kind: 'gather', destination: route.spot, untilTick };
  setRoute(v, route.path);
  return true;
}

/** Goes to the campfire to light it, or to put more wood on: any side of it will do. */
function startLightFire(world: World, v: Villager): boolean {
  const route = routeToNearby(world, v, villageOf(world, v).places.campfire.spots, 1);
  if (!route) return false;
  const untilTick = route.path.length === 0 ? world.tick + LIGHT_FIRE_TICKS : null;
  v.task = { kind: 'lightFire', destination: route.spot, untilTick };
  setRoute(v, route.path);
  return true;
}

/** The doses a healer picks: all of the herb it knows to help, or else of different ones it knows nothing about, to try. */
function chooseHerbs(world: World, v: Villager): HerbKind[] {
  const { herbs } = herbsToGive(world, v);
  const first = herbs.length > 1 ? nextInt(world.herbs.picks, herbs.length) : 0;
  return Array.from({ length: loadOf(1, 'herbs') }, (_, i) => herbs[(first + i) % herbs.length]!);
}

/** Herbs of every kind grow beside the trees, and go on growing where one was felled. */
function startPickHerbs(world: World, v: Villager): boolean {
  const route = routeToNearby(world, v, world.terrain.undergrowth, 4);
  if (!route) return false;
  const untilTick = route.path.length === 0 ? world.tick + PICK_HERBS_TICKS : null;
  v.task = { kind: 'pickHerbs', herbs: chooseHerbs(world, v), destination: route.spot, untilTick };
  setRoute(v, route.path);
  return true;
}

/** Takes its herbs to the nearest villager who needs them. */
function startTreat(world: World, v: Villager): boolean {
  const patient = nextPatient(world, v);
  if (!patient) return false;
  const destination = currentCell(world, patient);
  const path = wayTo(world, v, destination);
  if (!path) return false;
  v.task = { kind: 'treat', patientId: patient.id, destination };
  setRoute(v, path);
  if (cellDistance(world.terrain, destination, currentCell(world, v)) <= HEAL_REACH) treat(world, v, patient);
  return true;
}

function treat(world: World, v: Villager, patient: Villager): void {
  takeBreak(world, v);
  giveHerbs(world, v, patient);
}

/** On the way to a patient: gives the herbs once close, follows if it moved, and stops if it no longer needs them. */
function followPatient(world: World, v: Villager): void {
  if (v.task.kind !== 'treat') return;
  const patient = villagerById(world, v.task.patientId);
  if (!patient?.alive || !patient.sick) {
    takeBreak(world, v);
    return;
  }
  const there = currentCell(world, patient);
  if (cellDistance(world.terrain, there, currentCell(world, v)) <= HEAL_REACH) {
    treat(world, v, patient);
    return;
  }
  if (there === v.task.destination && isWalking(v)) return;
  const path = wayTo(world, v, there);
  if (!path) {
    takeBreak(world, v);
    return;
  }
  v.task.destination = there;
  setRoute(v, path);
}

/** Walks to the nearest body that needs burying. */
function startFetchBody(world: World, v: Villager): boolean {
  const body = nextBody(world, v);
  if (!body) return false;
  const destination = currentCell(world, body);
  const path = wayTo(world, v, destination);
  if (!path) return false;
  v.task = { kind: 'fetchBody', bodyId: body.id, destination };
  setRoute(v, path);
  if (path.length === 0) arrive(world, v);
  return true;
}

/** Carries the body to a free grave and digs there. */
function startBurial(world: World, v: Villager): boolean {
  const grave = freePlot(world, v);
  if (!grave) return false;
  const path = wayTo(world, v, grave.at.spot);
  if (!path) return false;
  v.task = { kind: 'bury', plot: grave.plot, destination: grave.at.spot, untilTick: null };
  setRoute(v, path);
  if (path.length === 0) arrive(world, v);
  return true;
}

/** Goes to where its village digs: for a field anywhere on it, so that they don't stand in each other's way. */
function startDig(world: World, v: Villager, crop: Crop): boolean {
  const { terrain } = world;
  const digging = diggingFor(world, v, crop);
  if (!digging) return false;
  const { cell } = digging;
  const { plaza } = villageOf(world, v).places;
  const spots = crop === 'bush' ? [cell] : (fieldSites(terrain, plaza).find((s) => s.cell === cell)?.cells ?? []);
  const open = spots.filter((c) => isWalkableType(terrain.cells[c] ?? Cell.Water));
  const route = routeToNearby(world, v, open, 8);
  if (!route) return false;
  const untilTick = route.path.length === 0 ? world.tick + workTicks(world, v, 'farming', DIG_TICKS) : null;
  v.task = { kind: 'dig', crop, cell, destination: route.spot, untilTick };
  setRoute(v, route.path);
  return true;
}

/** The nearest field of its village with ripe grain. */
function startHarvest(world: World, v: Villager): boolean {
  const here = currentCell(world, v);
  const fields = villageOf(world, v)
    .places.fields.map((f, index) => ({ index, f, distance: cellDistance(world.terrain, f.cell, here) }))
    .filter(({ index }) => freeGrain(world, index, v) >= 1)
    .sort((a, b) => a.distance - b.distance || a.index - b.index);
  for (const { index, f } of fields) {
    const route = routeToNearby(world, v, f.edges, 4);
    if (!route) continue;
    const untilTick = route.path.length === 0 ? world.tick + workTicks(world, v, 'farming', HARVEST_TICKS) : null;
    v.task = { kind: 'harvest', field: index, destination: route.spot, untilTick };
    setRoute(v, route.path);
    return true;
  }
  return false;
}

/**
 * The next task of a work activity: deliver what it carries if the activity
 * uses it, otherwise cut wood or reap grain. Something the activity can't use
 * is left behind.
 */
export function startWork(world: World, v: Villager, kind: ActivityKind): void {
  let started = false;
  if (kind === 'buildGranary' || kind === 'buildCottage' || kind === 'buildBridge') {
    const to = kind === 'buildGranary' ? 'granary' : kind === 'buildBridge' ? 'bridge' : nextPlot(villageOf(world, v));
    if (v.carrying !== null && v.carrying !== 'wood') dropCarried(v);
    if (v.carrying === 'wood') started = to !== null && startDelivery(world, v, to);
    else started = startChop(world, v);
  } else if (kind === 'gatherWood') {
    if (v.carrying !== null && v.carrying !== 'firewood') dropCarried(v);
    started = v.carrying === 'firewood' ? startDelivery(world, v, 'campfire') : startGather(world, v);
  } else if (kind === 'lightFire') {
    started = startLightFire(world, v);
  } else if (kind === 'heal') {
    if (v.carrying !== null && v.carrying !== 'herbs') dropCarried(v);
    // It may have heard since that some are no use.
    if (v.carrying === 'herbs') holdHerbs(v, dosesToGive(world, v));
    started = v.carrying === 'herbs' ? startTreat(world, v) : startPickHerbs(world, v);
  } else if (kind === 'harvest') {
    if (v.carrying !== null && v.carrying !== 'grain') dropCarried(v);
    started = v.carrying === 'grain' ? startDelivery(world, v, 'granary') : startHarvest(world, v);
  } else if (kind === 'bury') {
    if (v.carrying !== null && v.carrying !== 'body') dropCarried(v);
    started = v.carrying === 'body' ? startBurial(world, v) : startFetchBody(world, v);
  } else if (kind === 'clearField' || kind === 'plantBush') {
    if (v.carrying !== null) dropCarried(v);
    started = startDig(world, v, cropOf(kind));
  }
  if (started) return;
  v.task = { kind: 'idle', untilTick: world.tick + DECISION_INTERVAL_TICKS };
  setRoute(v, []);
}

/** It leaves what it carries and what it was doing, and chooses again. */
export function emptyHands(world: World, v: Villager): void {
  if (v.carrying === 'body') layDown(world, v);
  dropCarried(v);
  takeBreak(world, v);
  v.mind.interrupted = true;
}

function dropCarried(v: Villager): void {
  v.carrying = null;
  v.carryCount = 0;
  v.herbs = [];
}

/**
 * Hands over what it carries: wood to the granary (GRANARY_WOOD logs build it)
 * or to a cottage plot (COTTAGE_WOOD logs build it, and people move in), grain
 * into the granary. What the building has no use for is left behind; if it was
 * finished meanwhile, the villager keeps its logs.
 */
function deliver(world: World, v: Villager): void {
  if (v.task.kind !== 'deliver') return;
  const to = v.task.to;
  const village = villageOf(world, v);
  const { granary: g, campfire } = village;
  const site = world.patches[g.patchId] as FoodPatch;
  const item = v.carrying;
  const count = v.carryCount;
  takeBreak(world, v);
  if (to === 'campfire') {
    if (item !== 'firewood') return;
    // What doesn't fit on the pile is left behind.
    const pieces = Math.min(count, FIRE_WOOD_CAPACITY - campfire.wood);
    dropCarried(v);
    campfire.wood += pieces;
    campfire.brought += pieces;
    recordDelivery(world, v, item, pieces, count, 'campfire');
    return;
  }
  if (to === 'bridge') {
    const { crossing } = village;
    // It may be finished by now, or be meant to go somewhere else.
    if (item !== 'wood' || !crossing || !banksOf(crossing).includes(currentCell(world, v))) return;
    dropCarried(v);
    const logs = Math.min(count, BRIDGE_WOOD - crossing.wood);
    recordDelivery(world, v, item, logs, count, 'bridge');
    const bridge = addToBridge(world, v, logs);
    if (!bridge) return;
    const cell = bridge.cells[bridge.cells.length >> 1]!;
    record(v, { tick: world.tick, kind: 'builtBridge', cell, others: bridge.builders.length - 1 });
    wordOfWork(world, v, 'building', BRIDGE);
    return;
  }
  if (item === 'wood' && to !== 'granary') {
    const plot = to;
    const site = village.plots[plot];
    if (!site || site.built) return;
    dropCarried(v);
    const logs = Math.min(count, COTTAGE_WOOD - site.wood);
    recordDelivery(world, v, item, logs, count, 'cottage');
    if (addLogs(world, v, plot, logs)) {
      const region = plotRegion(world, village, plot);
      record(v, { tick: world.tick, kind: 'builtCottage', region });
      wordOfWork(world, v, 'building', plot);
      for (const { villager, built } of moveIn(world, villageNumber(world, v), plot)) {
        record(villager, { tick: world.tick, kind: 'movedIn', region, built });
        leaveOldHome(world, villager);
      }
    }
  } else if (item === 'wood' && !g.built) {
    dropCarried(v);
    const logs = Math.min(count, GRANARY_WOOD - g.wood);
    g.wood += logs;
    recordDelivery(world, v, item, logs, count);
    if (g.wood >= GRANARY_WOOD) {
      g.built = true;
      g.builtTick = world.tick;
      site.active = true;
      record(v, { tick: world.tick, kind: 'builtGranary' });
      wordOfWork(world, v, 'building', GRANARY);
    }
  } else if (item === 'grain' && g.built && site.portions < site.capacity) {
    dropCarried(v);
    // What doesn't fit is left behind.
    const added = Math.min(count, site.capacity - site.portions);
    g.stored += added;
    site.portions += added;
    recordDelivery(world, v, item, added, count);
    if (site.portions >= site.capacity) wordOfWork(world, v, 'farming');
  } else if (item === 'grain') {
    dropCarried(v);
  }
  if (g.built) remember(world, v, site);
}

/** Its home is another now: if it was inside the old one, or on the way there, it goes to the new one at its next choice. */
export function leaveOldHome(world: World, v: Villager): void {
  const { kind } = v.task;
  if (!isBaby(v, world.tick) && (kind === 'shelter' || kind === 'rest' || kind === 'mend')) takeBreak(world, v);
}

/** Done with a job: decide again on the next tick. */
function takeBreak(world: World, v: Villager): void {
  v.task = { kind: 'idle', untilTick: world.tick };
  v.nextDecisionTick = Math.min(v.nextDecisionTick, world.tick + 1);
  setRoute(v, []);
}

/**
 * The land changed in these cells. Whoever was about to walk there finds another way, and whoever was after a tree that
 * is gone, or can't get where it was going any more, thinks again.
 */
export function findNewWays(world: World, changed: readonly number[]): void {
  const { terrain } = world;
  // Beside a changed cell as well: people don't squeeze past the corner of what stands there.
  const near = new Set(
    changed.flatMap((c) => [-1, 0, 1].flatMap((di) => [-1, 0, 1].map((dj) => c + di + dj * terrain.size))),
  );
  for (const v of world.villagers) {
    if (!v.alive) continue;
    const { task } = v;
    const { woodcuts, undergrowth } = terrain;
    const gone =
      (task.kind === 'chop' && !woodcuts.includes(task.destination)) ||
      ((task.kind === 'gather' || task.kind === 'pickHerbs') && !undergrowth.includes(task.destination));
    if (gone) {
      takeBreak(world, v);
      continue;
    }
    const ahead = v.path.slice(v.pathIndex);
    if (!ahead.some((c) => near.has(c))) continue;
    const goal = ahead[ahead.length - 1]!;
    const path = wayTo(world, v, goal);
    if (path) setRoute(v, path.length > 0 ? path : [goal]);
    else {
      endChoice(world, v);
      takeBreak(world, v);
    }
  }
}

/** `count` of the `load` it carried went in; the rest didn't fit. */
function recordDelivery(
  world: World,
  v: Villager,
  item: 'wood' | 'grain' | 'firewood',
  count: number,
  load: number,
  to: 'granary' | 'cottage' | 'campfire' | 'bridge' = 'granary',
): void {
  // Handling wood is one skill, and one talent, whatever the wood is for.
  practise(world, v, item === 'grain' ? 'farming' : 'building');
  learnFromDelivery(world, v, item, load);
  const last = v.events[v.events.length - 1];
  if (last?.kind === 'delivered' && last.item === item && last.to === to) {
    last.count += count;
    last.tick = world.tick;
    return;
  }
  record(v, { tick: world.tick, kind: 'delivered', item, count, to });
}

// ── Movement and arrival ────────────────────────────────────────────────────

/** A tick of walking. What is left of it at the middle of a cell goes on towards the next. */
export function move(world: World, v: Villager): void {
  const { terrain } = world;
  let left = 1;
  while (left > 0 && isWalking(v)) {
    const here = currentCell(world, v);
    const target = v.path[v.pathIndex]!;
    const ground = groundAt(terrain.cells[here]);
    const pace = WALK_PER_TICK * PACE[ground];
    const dx = cellX(terrain, target) - v.x;
    const dz = cellZ(terrain, target) - v.z;
    const ticks = Math.sqrt(dx * dx + dz * dz) / pace;
    const spent = Math.min(left, ticks);
    if (spent > 0) observe(v.mind.beliefs.pace[ground], pace, spent);
    if (ticks > left) {
      v.x += (dx * left) / ticks;
      v.z += (dz * left) / ticks;
    } else {
      v.x = cellX(terrain, target);
      v.z = cellZ(terrain, target);
      const before = v.path[v.pathIndex - 1] ?? here;
      tread(world, before, target);
      noteRound(world, v, before, target);
      v.pathIndex += 1;
    }
    left -= spent;
    if (v.carrying === 'body') moveBody(world, v, v);
    if (v.carrying === 'baby') carryAlong(world, v);
    if (v.pathIndex >= v.path.length) return arrive(world, v);
  }
}

function arrive(world: World, v: Villager): void {
  switch (v.task.kind) {
    case 'rest':
      v.task.resting = true;
      break;
    case 'shelter':
      v.task.inside = true;
      break;
    case 'mend':
      v.task.untilTick = world.tick + MEND_TICKS;
      break;
    case 'pickHerbs':
      v.task.untilTick = world.tick + PICK_HERBS_TICKS;
      break;
    case 'gather':
      v.task.untilTick = world.tick + workTicks(world, v, 'building', FIREWOOD_TICKS);
      break;
    case 'lightFire':
      v.task.untilTick = world.tick + LIGHT_FIRE_TICKS;
      break;
    case 'treat':
      followPatient(world, v);
      break;
    case 'visit':
      followHost(world, v);
      break;
    case 'feed':
      followBaby(world, v);
      break;
    case 'follow':
      keepUp(world, v);
      break;
    case 'bringHome':
      // Its home may have become another on the way.
      if (v.mind.current) startBringHome(world, v, v.mind.current);
      break;
    case 'move':
      startMove(world, v);
      break;
    case 'chop':
      v.task.untilTick = world.tick + workTicks(world, v, 'building', CUT_WOOD_TICKS);
      break;
    case 'harvest':
      v.task.untilTick = world.tick + workTicks(world, v, 'farming', HARVEST_TICKS);
      break;
    case 'dig':
      v.task.untilTick = world.tick + workTicks(world, v, 'farming', DIG_TICKS);
      break;
    case 'deliver':
      deliver(world, v);
      break;
    case 'fetchBody':
      pickUp(world, v, v.task.bodyId);
      takeBreak(world, v);
      break;
    case 'bury': {
      const grave = villageOf(world, v).places.graveyard.graves[v.task.plot];
      if (grave) moveBody(world, v, grave);
      v.task.untilTick = world.tick + DIG_GRAVE_TICKS;
      break;
    }
    case 'explore':
      // Nothing new found here yet: search on somewhere else until the time runs out.
      if (world.tick < v.task.giveUpTick) {
        startExplore(world, v, v.task.giveUpTick);
      } else {
        resolveChoice(world, v, 'failed', stillLooking(world, v));
        v.task = { kind: 'idle', untilTick: world.tick };
        v.nextDecisionTick = world.tick + 1;
      }
      break;
    case 'scout':
      perceive(world, v);
      takeBreak(world, v);
      break;
    case 'wander':
      v.task = { kind: 'idle', untilTick: world.tick + 20 + nextInt(v.rng, 40) };
      break;
    default:
      // Foraging arrivals are resolved together in seeded order (resolveClaims).
      break;
  }
}

/** Shuffles in place with the world's claims stream. */
function shuffle<T>(items: T[], world: World): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = nextInt(world.streams.claims, i + 1);
    const t = items[i] as T;
    items[i] = items[j] as T;
    items[j] = t;
  }
  return items;
}

/** It went by someone's word that there was food, and there is none: the walk so far was for nothing. */
function noteMisled(v: Villager): void {
  if (v.task.kind === 'forage' && v.task.by !== undefined)
    experience(v, v.task.by, 'misled', -hungerOfWalk(v, v.pathIndex));
}

/**
 * Villagers who reached their food this tick claim a portion in a seeded order.
 * A portion can be eaten only once; anyone left over has made a failed trip.
 */
export function resolveClaims(world: World): void {
  const arrived = world.villagers.filter((v) => v.alive && v.task.kind === 'forage' && v.pathIndex >= v.path.length);
  for (const v of shuffle(arrived, world)) {
    if (v.task.kind !== 'forage') continue;
    const patch = world.patches[v.task.patchId];
    if (!patch) continue;
    // A fish has to be caught first, if it bites.
    if (patch.kind === 'fish' && patch.portions >= 1) {
      const untilTick = (v.task.untilTick ??= world.tick + FISH_TICKS);
      if (world.tick < untilTick) continue;
    }
    const region = regionAt(world, patch.cell);
    if (patch.active && patch.portions >= 1 && (patch.kind !== 'fish' || bites(world, v, patch))) {
      learnFromTrip(world, v, true);
      patch.portions -= 1;
      if (patch.kind !== 'granary' && patch.kind !== 'drop' && !v.task.secondHelping) noteGathered(world, v);
      if (patch.planted) patch.planted.brought += 1;
      if (patch.caught) {
        patch.caught.portions += 1;
        notePool(world, patch);
      }
      if (patch.kind === 'drop' && patch.portions === 0) patch.active = false;
      if (patch.kind === 'granary') world.villages.find((o) => o.granary.patchId === patch.id)!.granary.eaten += 1;
      const food = patch.kind === 'granary' ? 'grain' : patch.kind;
      const effect = eat(world, v, food);
      noteMeal(v, food, effect.illness);
      noteMealEaten(world, v, food, effect.hungerRelief, effect.illness);
      const { by } = v.task;
      if (by !== undefined) experience(v, by, 'fed', effect.hungerRelief);
      if (food === 'amber' || food === 'violet') {
        suspect(v, food, effect.illness);
        learnFromPortion(world, v, food, effect.hungerRelief, effect.illness);
      }
      record(v, {
        tick: world.tick,
        kind: 'ate',
        food,
        region,
        ...effect,
        ...(patch.kind === 'granary' ? { stored: true } : {}),
      });
      remember(world, v, patch);
      v.task = {
        kind: 'eat',
        patchId: patch.id,
        untilTick: world.tick + EAT_TICKS,
        ...(by === undefined ? {} : { by }),
      };
    } else {
      // It sees that there is nothing left before it judges the trip by what it can do next.
      remember(world, v, patch);
      // Someone else took the last portion. Mid-meal, what was eaten still counts.
      if (v.task.secondHelping) {
        resolveChoice(world, v, 'ate');
      } else {
        learnFromTrip(world, v, false);
        noteMisled(v);
        record(v, { tick: world.tick, kind: 'emptyPatch', food: patch.kind, region });
        resolveChoice(world, v, 'failed', stillLooking(world, v));
      }
      v.task = { kind: 'idle', untilTick: world.tick };
      v.nextDecisionTick = world.tick + 1;
    }
  }
}

/** Whether a villager still hungry has another portion: of a berry, if that is worth the illness it may bring on. */
function wantsMore(world: World, v: Villager, patch: FoodPatch): boolean {
  const { kind } = patch;
  if (kind === 'drop' || kind === 'granary' || kind === 'fish' || !world.weighing || world.policy !== 'learning')
    return true;
  if (weighPortion(world, v, kind).ate) return true;
  record(v, { tick: world.tick, kind: 'leftBerries', food: kind, region: regionAt(world, patch.cell) });
  return false;
}

/**
 * Ends eating and idling when their time is up. A villager who is still hungry
 * and wants more claims another portion from the same food (through resolveClaims
 * next tick).
 */
export function finishTimedTasks(world: World, v: Villager): void {
  // Rested (and well), or the bad weather over: the activity is done.
  if (
    (v.task.kind === 'rest' && v.task.resting && v.energy >= RESTED_ENERGY && !v.sick) ||
    (v.task.kind === 'shelter' &&
      v.task.inside &&
      world.sky.kind === 'clear' &&
      world.tick >= v.task.since + SHELTER_MIN_TICKS)
  ) {
    takeBreak(world, v);
    return;
  }
  // The fire it sat by went out.
  if (v.task.kind === 'shelter' && v.task.fire && !villageOf(world, v).campfire.burning) {
    takeBreak(world, v);
    return;
  }
  // Beside whoever it is visiting, it goes along when they walk on.
  if (v.task.kind === 'visit') {
    if (!isWalking(v)) followHost(world, v);
    return;
  }
  if (v.task.kind === 'follow') {
    if (!isWalking(v)) keepUp(world, v);
    return;
  }
  if (v.task.kind === 'feed') {
    if (v.task.untilTick === null) {
      if (!isWalking(v)) followBaby(world, v);
    } else if (world.tick >= v.task.untilTick) {
      feedBaby(world, v, v.task.babyId);
      takeBreak(world, v);
    }
    return;
  }
  if (v.task.kind === 'mend') {
    if (v.task.untilTick === null || world.tick < v.task.untilTick) return;
    const home = homeOf(world, v);
    if (home?.kind === 'tent') home.condition = 1;
    record(v, { tick: world.tick, kind: 'mended' });
    takeBreak(world, v);
    return;
  }
  if (v.task.kind === 'pickHerbs') {
    if (v.task.untilTick === null || world.tick < v.task.untilTick) return;
    noteGathered(world, v);
    holdHerbs(v, v.task.herbs);
    // Every kind grows here: if it learned better on the way, it picks that.
    if (dosesToGive(world, v).length < v.herbs.length) holdHerbs(v, chooseHerbs(world, v));
    takeBreak(world, v);
    return;
  }
  if (v.task.kind === 'bury') {
    if (v.task.untilTick === null || world.tick < v.task.untilTick) return;
    finishBurial(world, v, v.task.plot);
    takeBreak(world, v);
    return;
  }
  if (v.task.kind === 'lightFire') {
    if (v.task.untilTick === null || world.tick < v.task.untilTick) return;
    const village = villageOf(world, v);
    if (fireNeedsLighting(world, village)) {
      record(v, { tick: world.tick, kind: 'litFire', fed: village.campfire.burning });
      lightCampfire(world, village);
    }
    takeBreak(world, v);
    return;
  }
  if (v.task.kind === 'gather') {
    if (v.task.untilTick === null || world.tick < v.task.untilTick) return;
    noteGathered(world, v);
    v.carrying = 'firewood';
    v.carryCount = loadOf(abilityFor(v, 'building', world.tick), 'firewood');
    takeBreak(world, v);
    return;
  }
  if (v.task.kind === 'chop') {
    if (v.task.untilTick === null || world.tick < v.task.untilTick) return;
    noteGathered(world, v);
    v.carrying = 'wood';
    v.carryCount = loadOf(abilityFor(v, 'building', world.tick), 'wood');
    takeBreak(world, v);
    fell(world, currentCell(world, v));
    return;
  }
  if (v.task.kind === 'harvest') {
    if (v.task.untilTick === null || world.tick < v.task.untilTick) return;
    // Villagers finish in id order; whoever comes after the grain runs out gets nothing.
    const { fields } = villageOf(world, v);
    const field = fields[v.task.field];
    const taken = field ? Math.min(loadOf(abilityFor(v, 'farming', world.tick), 'grain'), field.grain) : 0;
    if (field && taken > 0) {
      noteGathered(world, v);
      reap(world, villageOf(world, v), v.task.field, taken);
      v.carrying = 'grain';
      v.carryCount = taken;
      if (fields.every((f) => f.grain < 1)) wordOfWork(world, v, 'farming');
    }
    takeBreak(world, v);
    return;
  }
  if (v.task.kind === 'dig') {
    if (v.task.untilTick === null || world.tick < v.task.untilTick) return;
    dig(world, v, v.task.crop, v.task.cell);
    practise(world, v, 'farming');
    takeBreak(world, v);
    return;
  }
  if ((v.task.kind !== 'eat' && v.task.kind !== 'idle') || world.tick < v.task.untilTick) return;
  if (v.task.kind === 'eat') {
    const patch = world.patches[v.task.patchId];
    if (patch?.active && patch.portions >= 1 && v.hunger >= SATED_HUNGER && wantsMore(world, v, patch)) {
      v.task = {
        kind: 'forage',
        patchId: patch.id,
        destination: patch.cell,
        secondHelping: true,
        seen: { portionsSeen: patch.portions, tickSeen: world.tick },
        ...(v.task.by === undefined ? {} : { by: v.task.by }),
      };
      setRoute(v, []);
      return;
    }
    resolveChoice(world, v, 'ate');
    v.task = { kind: 'idle', untilTick: world.tick };
  }
  v.nextDecisionTick = Math.min(v.nextDecisionTick, world.tick + 1);
}
