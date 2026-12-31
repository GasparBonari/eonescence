/**
 * Which bush to walk to. A villager remembers what it last saw on a bush, and
 * learns how likely a trip there is to end with food: a starting chance, plus
 * so much for the berries it saw, plus or minus so much for the time since
 * (BushSense). Three weights for each berry, moved a step after every trip of
 * its own and, by less, every trip it sees a neighbour make.
 *
 * It goes where it expects to eat soonest: the walk, plus the time a food trip
 * usually takes it times the chance that it has to look elsewhere. How fast
 * berries grow, and how many others are after them, it is never told.
 *
 * Only trips count, not what it sees in passing: food on a bush is not yet food
 * for whoever is still on the way (docs/DECISIONS.md).
 */
import { mealTicks, forWatchers, seenWeight, WALK_PER_TICK } from './activity';
import { BUSH_LEARNING_RATE, DECISION_INTERVAL_TICKS, FISH_CAPACITY, PATCH_CAPACITY, TICKS_PER_DAY } from './constants';
import { cellAt, cellDistance } from './grid';
import type { BerryColour, BushSense, FoodPatch, Memory, Villager, WildFood, World } from './types';

export function isBush(patch: FoodPatch | undefined): patch is FoodPatch & { kind: BerryColour } {
  return patch?.kind === 'amber' || patch?.kind === 'violet';
}

/** A bush or a pool. What a villager learns of trips to the one, it learns of trips to the other. */
export function isWild(patch: FoodPatch | undefined): patch is FoodPatch & { kind: WildFood } {
  return isBush(patch) || patch?.kind === 'fish';
}

/** Its plain guess: a full bush has food, an empty one is as likely as not to have grown some, and time makes no difference. */
export function createBushSense(): Record<WildFood, BushSense> {
  const guess = (): BushSense => ({ start: 0.5, berries: 0.5, time: 0, own: 0, seen: 0 });
  return { amber: guess(), violet: guess(), fish: guess() };
}

export const roomFor = (kind: WildFood) => (kind === 'fish' ? FISH_CAPACITY : PATCH_CAPACITY);

/** What it goes by, each 0–1: how full the bush was, and how long ago that was (0.5 after a day, toward 1). */
function signs(portions: number, age: number, room = PATCH_CAPACITY): { full: number; stale: number } {
  return { full: Math.min(1, portions / room), stale: age / (age + TICKS_PER_DAY) };
}

/** The chance (0–1) expected of eating at a bush last seen with `portions`, `age` ticks before it gets there. */
export function bushChance(s: BushSense, portions: number, age: number, room?: number): number {
  const { full, stale } = signs(portions, age, room);
  return Math.max(0, Math.min(1, s.start + s.berries * full + s.time * stale));
}

/** Moves the weights so that the chance expected of such a trip is `rate` of the way nearer to how it ended. */
function learn(s: BushSense, full: number, stale: number, ate: boolean, rate: number): void {
  const expected = s.start + s.berries * full + s.time * stale;
  // Surer than sure, and right: nothing to correct.
  if (ate ? expected >= 1 : expected <= 0) return;
  const step = (rate * ((ate ? 1 : 0) - expected)) / (1 + full * full + stale * stale);
  s.start += step;
  s.berries += step * full;
  s.time += step * stale;
}

/** A trip to a bush is over, with food or without: whoever made it learns from it, and whoever sees it end. */
export function learnFromTrip(world: World, v: Villager, ate: boolean): void {
  if (v.task.kind !== 'forage' || v.task.secondHelping) return;
  const { patchId, seen } = v.task;
  const { lastBush } = v.learning;
  // This trip, not one to the same bush that it broke off before.
  if (lastBush?.patchId === patchId && lastBush.ate === null && lastBush.tick - lastBush.age === seen.tickSeen)
    lastBush.ate = ate;
  if (!world.judging) return;
  const patch = world.patches[patchId];
  if (!isWild(patch)) return;
  const { kind } = patch;
  const { full, stale } = signs(seen.portionsSeen, world.tick - seen.tickSeen, roomFor(kind));
  const own = v.mind.beliefs.bushes[kind];
  learn(own, full, stale, ate, BUSH_LEARNING_RATE);
  own.own += 1;
  if (!world.socialLearning) return;
  forWatchers(world, v, (n) => {
    const theirs = n.mind.beliefs.bushes[kind];
    learn(theirs, full, stale, ate, BUSH_LEARNING_RATE * seenWeight(n));
    theirs.seen += 1;
  });
}

export interface BushOption {
  memory: Memory;
  distance: number;
  /** The chance it expects of eating there. */
  chance: number;
  /** Ticks until it expects to eat if it goes there first. */
  wait: number;
}

/** The bushes of a colour it remembers, the one where it expects to eat soonest first. One it sees empty right now is no option. */
export function bushOptions(world: World, v: Villager, colour: WildFood): BushOption[] {
  const here = cellAt(world.terrain, v.x, v.z);
  const again = mealTicks(v.mind.beliefs);
  const options: BushOption[] = [];
  for (const memory of v.memory) {
    const patch = world.patches[memory.patchId];
    if (patch?.kind !== colour || seesEmpty(world, memory)) continue;
    const distance = cellDistance(world.terrain, patch.cell, here);
    const chance = chanceThere(world, v, colour, memory, distance);
    options.push({ memory, distance, chance, wait: distance / WALK_PER_TICK + (1 - chance) * again });
  }
  return options.sort((x, y) => x.wait - y.wait || x.memory.patchId - y.memory.patchId);
}

/** It thinks it more likely than not that it can eat at one of the bushes of this colour it remembers. */
export function expectsBerries(world: World, v: Villager, colour: WildFood): boolean {
  return v.memory.some((memory) => {
    const patch = world.patches[memory.patchId];
    return isWild(patch) && patch.kind === colour && expectsToEat(world, v, memory, patch);
  });
}

/** The same of one bush it remembers. */
export function expectsToEat(
  world: World,
  v: Villager,
  memory: Memory,
  patch: FoodPatch & { kind: WildFood },
): boolean {
  if (seesEmpty(world, memory)) return false;
  return (
    chanceThere(
      world,
      v,
      patch.kind,
      memory,
      cellDistance(world.terrain, patch.cell, cellAt(world.terrain, v.x, v.z)),
    ) >= 0.5
  );
}

/** It sees right now that the bush is empty. */
function seesEmpty(world: World, memory: Memory): boolean {
  return memory.portionsSeen <= 0 && world.tick - memory.tickSeen < DECISION_INTERVAL_TICKS;
}

/** The chance it expects of eating at a bush it remembers, by the time it has walked there. */
function chanceThere(world: World, v: Villager, colour: WildFood, memory: Memory, distance: number): number {
  const age = world.tick - memory.tickSeen + distance / WALK_PER_TICK;
  return bushChance(v.mind.beliefs.bushes[colour], memory.portionsSeen, age, roomFor(colour));
}
