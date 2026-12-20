import {
  DECISION_INTERVAL_TICKS,
  EAT_TICKS,
  SEARCH_MAX_DISTANCE,
  SEARCH_MIN_DISTANCE,
  SEARCH_TICKS,
  ENERGY_IDLE_COST_PER_DAY,
  ENERGY_REST_GAIN_PER_DAY,
  ENERGY_WALK_COST_PER_DAY,
  FOOD_UTILITY_PER_HUNGER,
  GRID_SIZE,
  HEALTH_RECOVERY_PER_DAY,
  HUNGER_PER_DAY,
  MEMORY_SIZE,
  PERCEPTION_RADIUS,
  RECENT_EVENTS,
  RECHECK_AFTER_TICKS,
  RECOVERY_MAX_HUNGER,
  REST_UTILITY_PER_FATIGUE,
  REST_AT_HOME_MAX_STEPS,
  RESTED_ENERGY,
  SATED_HUNGER,
  STARVATION_HEALTH_PER_DAY,
  STARVING_HUNGER,
  TASK_PERSISTENCE_BONUS,
  TICKS_PER_DAY,
  TICKS_PER_SECOND,
  WALK_SPEED_PER_SECOND,
  WANDER_UTILITY,
} from './constants';
import { eat } from './food';
import { beginChoice, chooseAction, endChoice, noteHealthLost, noteMeal, resolveChoice } from './learning';
import { cellAt, cellDistance, cellI, cellIndex, cellJ, cellX, cellZ, inBounds, isWalkableType } from './grid';
import { findPath } from './pathfinding';
import { nextInt } from './rng';
import {
  Region,
  type BerryColour,
  type ForageAction,
  type FoodPatch,
  type Memory,
  type RegionId,
  type Scores,
  type Villager,
  type VillagerEvent,
  type World,
} from './types';

const STEP_DISTANCE = WALK_SPEED_PER_SECOND / TICKS_PER_SECOND;

function clamp100(value: number): number {
  return value < 0 ? 0 : value > 100 ? 100 : value;
}

export function regionAt(world: World, cell: number): RegionId {
  return (world.terrain.regions[cell] ?? Region.None) as RegionId;
}

export function currentCell(v: Villager): number {
  return cellAt(v.x, v.z);
}

export function isWalking(v: Villager): boolean {
  return v.alive && v.pathIndex < v.path.length;
}

export function record(v: Villager, event: VillagerEvent): void {
  v.events.push(event);
  if (v.events.length > RECENT_EVENTS) v.events.shift();
}

// ── Needs ───────────────────────────────────────────────────────────────────

export function updateNeeds(world: World, v: Villager): void {
  const resting = v.task.kind === 'rest' && v.task.resting;
  const wasStarving = v.hunger >= STARVING_HUNGER;
  v.hunger = clamp100(v.hunger + HUNGER_PER_DAY / TICKS_PER_DAY);
  // Stamina divides the cost of walking and standing; resting recovers at the same rate for everyone.
  const energyChange = resting
    ? ENERGY_REST_GAIN_PER_DAY
    : -(isWalking(v) ? ENERGY_WALK_COST_PER_DAY : ENERGY_IDLE_COST_PER_DAY) / v.traits.stamina;
  v.energy = clamp100(v.energy + energyChange / TICKS_PER_DAY);

  if (v.hunger >= STARVING_HUNGER) {
    if (!wasStarving) record(v, { tick: world.tick, kind: 'starving' });
    const lost = Math.min(v.health, STARVATION_HEALTH_PER_DAY / TICKS_PER_DAY);
    v.health -= lost;
    noteHealthLost(v, lost);
    v.lastHarm = 'starvation';
  } else if (v.hunger < RECOVERY_MAX_HUNGER) {
    v.health = clamp100(v.health + HEALTH_RECOVERY_PER_DAY / TICKS_PER_DAY);
  }
  if (v.health <= 0) die(world, v);
}

export function die(world: World, v: Villager): void {
  const cause = v.lastHarm ?? 'starvation';
  // The choice in progress resolves with the health lost so far; learning stops here.
  resolveChoice(world, v, 'died');
  v.alive = false;
  v.health = 0;
  v.task = { kind: 'dead' };
  v.path = [];
  v.pathIndex = 0;
  record(v, { tick: world.tick, kind: 'died', cause });
  world.deaths.push({ id: v.id, tick: world.tick, cause });
}

// ── Perception and memory ───────────────────────────────────────────────────

/** Updates memory with every active food site within sight. */
export function perceive(world: World, v: Villager): void {
  const here = currentCell(v);
  for (const patch of world.patches) {
    if (!patch.active || cellDistance(patch.cell, here) > PERCEPTION_RADIUS) continue;
    const isNew = remember(world, v, patch);
    if (isNew && patch.portions > 0) {
      record(v, { tick: world.tick, kind: 'found', food: patch.kind, region: regionAt(world, patch.cell) });
    }
  }
}

/** Stores what the villager now knows about a patch. Returns true if it was new to them. */
export function remember(world: World, v: Villager, patch: FoodPatch): boolean {
  const existing = v.memory.find((m) => m.patchId === patch.id);
  if (existing) {
    existing.portionsSeen = patch.portions;
    existing.tickSeen = world.tick;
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
  v.memory.push({ patchId: patch.id, portionsSeen: patch.portions, tickSeen: world.tick });
  return true;
}

function forget(v: Villager, patchId: number): void {
  v.memory = v.memory.filter((m) => m.patchId !== patchId);
}

// ── Decisions ───────────────────────────────────────────────────────────────

type Goal = keyof Scores;

function goalOf(v: Villager): Goal {
  switch (v.task.kind) {
    case 'forage':
    case 'explore':
    case 'eat':
      return 'food';
    case 'rest':
      return 'rest';
    default:
      return 'wander';
  }
}

/** Utility scores: urgency of each goal from current needs, plus a bonus for the current goal. */
export function scoreGoals(v: Villager): Scores {
  const scores: Scores = {
    food: v.hunger * FOOD_UTILITY_PER_HUNGER,
    rest: (100 - v.energy) * REST_UTILITY_PER_FATIGUE * v.traits.restfulness,
    wander: WANDER_UTILITY,
  };
  scores[goalOf(v)] += TASK_PERSISTENCE_BONUS;
  return scores;
}

function bestGoal(scores: Scores): Goal {
  // Ties favour food, then rest.
  if (scores.food >= scores.rest && scores.food >= scores.wander) return 'food';
  if (scores.rest >= scores.wander) return 'rest';
  return 'wander';
}

/** Reconsiders goals. Keeps the current task until it completes or becomes invalid. */
export function decide(world: World, v: Villager): void {
  v.nextDecisionTick = world.tick + DECISION_INTERVAL_TICKS;
  perceive(world, v);
  v.scores = scoreGoals(v);
  if (v.task.kind === 'eat') return;

  const goal = bestGoal(v.scores);
  const current = goalOf(v);

  if (goal === 'food') {
    if (v.task.kind === 'forage') {
      if (v.task.secondHelping) return;
      const onDrop = world.patches[v.task.patchId]?.kind === 'drop';
      const valid = forageTargetStillValid(world, v, v.task.patchId);
      if (valid && (onDrop || !knowsDrop(world, v))) return;
      // The food turned out to be gone before arrival: a failed trip. Otherwise a drop
      // appeared, and the villager drops its plan for it.
      if (valid) endChoice(world, v);
      else resolveChoice(world, v, 'failed');
    } else if (v.task.kind === 'explore') {
      // A search goes on until it turns up new food, which it then eats as part of the
      // same choice, or until it runs out of time: a failed trip.
      if (goToNearestSite(world, v, (p) => isNewFind(v, p))) return;
      if (world.tick < v.task.giveUpTick) return;
      resolveChoice(world, v, 'failed');
    } else {
      endChoice(world, v);
    }
    startForaging(world, v);
    return;
  }

  // Resting continues until rested, unless hunger takes over (handled above).
  if (current === 'rest' && v.energy < RESTED_ENERGY) return;

  if (goal === 'rest') {
    startRest(world, v);
    return;
  }

  if (v.task.kind === 'wander') return;
  if (v.task.kind === 'idle' && world.tick < v.task.untilTick) return;
  startWander(world, v);
}

/** Worth walking to: seen with food, or seen empty long enough ago that it may have regrown. */
function worthVisiting(world: World, m: Memory): boolean {
  if (!world.patches[m.patchId]?.active) return false;
  return m.portionsSeen > 0 || world.tick - m.tickSeen >= RECHECK_AFTER_TICKS;
}

function forageTargetStillValid(world: World, v: Villager, patchId: number): boolean {
  const memory = v.memory.find((m) => m.patchId === patchId);
  return Boolean(memory && worthVisiting(world, memory));
}

function knowsDrop(world: World, v: Villager): boolean {
  return v.memory.some((m) => world.patches[m.patchId]?.kind === 'drop' && worthVisiting(world, m));
}

/** Berry colours the villager knows a site worth visiting for: its valid berry actions. */
export function knownColours(world: World, v: Villager): BerryColour[] {
  return (['amber', 'violet'] as const).filter((colour) =>
    v.memory.some((m) => world.patches[m.patchId]?.kind === colour && worthVisiting(world, m)),
  );
}

/** What the villager senses when it chooses (SENSES order), each 0–1. */
export function sense(world: World, v: Villager): number[] {
  const here = currentCell(v);
  const site = (colour: BerryColour) => {
    let nearest: Memory | null = null;
    let distance = Infinity;
    for (const m of v.memory) {
      const patch = world.patches[m.patchId];
      if (patch?.kind !== colour || !worthVisiting(world, m)) continue;
      const d = cellDistance(patch.cell, here);
      if (d < distance || (d === distance && m.patchId < (nearest?.patchId ?? Infinity))) {
        nearest = m;
        distance = d;
      }
    }
    if (!nearest) return { near: 0, hadFood: 0 };
    return { near: 1 - Math.min(distance, GRID_SIZE) / GRID_SIZE, hadFood: nearest.portionsSeen > 0 ? 1 : 0 };
  };
  const amber = site('amber');
  const violet = site('violet');
  return [
    v.hunger / 100,
    Math.max(0, v.hunger - RECOVERY_MAX_HUNGER) / (100 - RECOVERY_MAX_HUNGER),
    v.health / 100,
    v.energy / 100,
    amber.near,
    violet.near,
    amber.hadFood,
    violet.hadFood,
    world.droughtLevel,
    v.memory.length / MEMORY_SIZE,
  ];
}

export function validActions(world: World, v: Villager): ForageAction[] {
  return [...knownColours(world, v), 'explore'];
}

/** Food a search was looking for: a drop, or a berry colour the villager had no site for when it chose. */
function isNewFind(v: Villager, patch: FoodPatch): boolean {
  if (patch.kind === 'drop') return true;
  const chosenFrom = v.learning.pending?.decision.valid ?? ['explore'];
  return !chosenFrom.includes(patch.kind);
}

function setRoute(v: Villager, path: number[]): void {
  v.path = path;
  v.pathIndex = 0;
}

/**
 * Walks to the nearest remembered site that passes `accept`, trying further
 * sites if a route can't be found. Returns false if none could be reached.
 */
function goToNearestSite(world: World, v: Villager, accept: (patch: FoodPatch) => boolean): boolean {
  const here = currentCell(v);
  const candidates = v.memory
    .filter((m) => worthVisiting(world, m) && accept(world.patches[m.patchId] as FoodPatch))
    .map((m) => ({ m, distance: cellDistance(world.patches[m.patchId]?.cell ?? here, here) }))
    .sort((a, b) => a.distance - b.distance || a.m.patchId - b.m.patchId);

  for (const { m } of candidates) {
    const patch = world.patches[m.patchId];
    if (!patch) continue;
    const path = findPath(world.terrain.cells, here, patch.cell);
    if (path) {
      v.task = { kind: 'forage', patchId: patch.id, destination: patch.cell, secondHelping: false };
      setRoute(v, path);
      return true;
    }
    record(v, { tick: world.tick, kind: 'unreachable', food: patch.kind, region: regionAt(world, patch.cell) });
    forget(v, patch.id);
  }
  return false;
}

/**
 * Goes looking for food. A known food drop is always taken (a rule, not
 * learned). Otherwise the villager's learning picks amber, violet or explore
 * among the colours it knows a site for, and walks to the nearest such site.
 */
export function startForaging(world: World, v: Villager): void {
  if (goToNearestSite(world, v, (p) => p.kind === 'drop')) return;

  const decision = chooseAction(world, v, validActions(world, v), sense(world, v));
  beginChoice(v, decision);
  if (decision.action === 'explore') {
    startExplore(world, v, world.tick + SEARCH_TICKS);
    return;
  }
  const colour = decision.action;
  if (goToNearestSite(world, v, (p) => p.kind === colour)) return;
  // Every known site of that colour turned out to be unreachable.
  resolveChoice(world, v, 'failed');
  v.task = { kind: 'idle', untilTick: world.tick + 1 };
  setRoute(v, []);
}

function randomReachableCell(world: World, v: Villager, minDistance: number, maxDistance: number): number[] | null {
  const here = currentCell(v);
  for (let attempt = 0; attempt < 12; attempt++) {
    const range = Math.round(maxDistance);
    const i = cellI(here) + nextInt(v.rng, range * 2 + 1) - range;
    const j = cellJ(here) + nextInt(v.rng, range * 2 + 1) - range;
    if (!inBounds(i, j)) continue;
    const target = cellIndex(i, j);
    const distance = cellDistance(target, here);
    if (distance < minDistance || distance > maxDistance) continue;
    if (!isWalkableType(world.terrain.cells[target] ?? 2)) continue;
    const path = findPath(world.terrain.cells, here, target);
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
  const destination = path[path.length - 1] ?? currentCell(v);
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
  const here = currentCell(v);
  const door = world.terrain.cottages[v.home]?.door ?? world.terrain.plaza;
  const path = findPath(world.terrain.cells, here, door);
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
  v.task = { kind: 'wander', destination: path[path.length - 1] ?? currentCell(v) };
  setRoute(v, path);
}

// ── Movement and arrival ────────────────────────────────────────────────────

export function move(world: World, v: Villager): void {
  if (!isWalking(v)) return;
  const target = v.path[v.pathIndex] ?? currentCell(v);
  const tx = cellX(target);
  const tz = cellZ(target);
  const dx = tx - v.x;
  const dz = tz - v.z;
  const distance = Math.sqrt(dx * dx + dz * dz);
  if (distance <= STEP_DISTANCE) {
    v.x = tx;
    v.z = tz;
    v.pathIndex += 1;
    if (v.pathIndex >= v.path.length) arrive(world, v);
    return;
  }
  v.x += (dx / distance) * STEP_DISTANCE;
  v.z += (dz / distance) * STEP_DISTANCE;
}

function arrive(world: World, v: Villager): void {
  switch (v.task.kind) {
    case 'rest':
      v.task.resting = true;
      break;
    case 'explore':
      // Nothing new found here yet: search on somewhere else until the time runs out.
      if (world.tick < v.task.giveUpTick) {
        startExplore(world, v, v.task.giveUpTick);
      } else {
        resolveChoice(world, v, 'failed');
        v.task = { kind: 'idle', untilTick: world.tick };
        v.nextDecisionTick = world.tick + 1;
      }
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
    const region = regionAt(world, patch.cell);
    if (patch.active && patch.portions >= 1) {
      patch.portions -= 1;
      if (patch.kind === 'drop' && patch.portions === 0) patch.active = false;
      const effect = eat(world, v, patch.kind);
      noteMeal(v, patch.kind, effect.healthLost);
      record(v, { tick: world.tick, kind: 'ate', food: patch.kind, region, ...effect });
      remember(world, v, patch);
      v.task = { kind: 'eat', patchId: patch.id, untilTick: world.tick + EAT_TICKS };
      if (v.health <= 0) die(world, v);
    } else {
      // Someone else took the last portion. Mid-meal, what was eaten still counts.
      if (v.task.secondHelping) {
        resolveChoice(world, v, 'ate');
      } else {
        record(v, { tick: world.tick, kind: 'emptyPatch', food: patch.kind, region });
        resolveChoice(world, v, 'failed');
      }
      remember(world, v, patch);
      v.task = { kind: 'idle', untilTick: world.tick };
      v.nextDecisionTick = world.tick + 1;
    }
  }
}

/**
 * Ends eating and idling when their time is up. A villager who is still hungry
 * claims another portion from the same food (through resolveClaims next tick).
 */
export function finishTimedTasks(world: World, v: Villager): void {
  if ((v.task.kind !== 'eat' && v.task.kind !== 'idle') || world.tick < v.task.untilTick) return;
  if (v.task.kind === 'eat') {
    const patch = world.patches[v.task.patchId];
    if (patch?.active && patch.portions >= 1 && v.hunger >= SATED_HUNGER) {
      v.task = { kind: 'forage', patchId: patch.id, destination: patch.cell, secondHelping: true };
      setRoute(v, []);
      return;
    }
    resolveChoice(world, v, 'ate');
    v.task = { kind: 'idle', untilTick: world.tick };
  }
  v.nextDecisionTick = Math.min(v.nextDecisionTick, world.tick + 1);
}
