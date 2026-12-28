/**
 * Babies (docs/BRIEF.md §3, newborns). For its first half year someone can do
 * nothing for itself, but it gets hungry, cold and ill like anyone. It is held
 * by somebody, or it sleeps at home. Whoever feeds it gives it some of their own
 * food and takes it up for that. They keep it in their arms, if they live with it, until they need
 * their hands: then they bring it home first. A baby whose parents have both
 * died belongs to whoever feeds it next: they take it in.
 *
 * Nobody is told that a child is theirs to feed. Everyone hears that a baby is
 * hungry, as they hear who is ill, and weighs feeding it like any other thing
 * to do: what it spares the baby, by how much they care for it, against
 * the time and the hunger it costs them. How much that is they find out
 * by doing it. How much they care follows from their tie, and holding a baby
 * does anyone good, which they also find out. So the ones who feed a baby are
 * mostly those who have had it in their arms, and a neglected one may starve.
 */
import { known, observe, forWatchers, seenWeight, starvingToll, WALK_PER_TICK } from './activity';
import { isBaby } from './ages';
import { BABY_MEAL, BABY_SIZE, PLAN_HORIZON_TICKS, SATED_HUNGER } from './constants';
import { record } from './diary';
import { cellAt, cellX, cellZ, cellsApart } from './grid';
import { homeDoor, moveTo, raises } from './homes';
import { hungerCost } from './learning';
import { villagerById } from './people';
import { careFor, experience } from './ties';
import { WORK_KINDS, type ActivityKind, type Villager, type World } from './types';

/** Who holds this baby, if somebody does. */
export function bearerOf(world: World, v: Villager): Villager | undefined {
  return v.task.kind === 'held' ? villagerById(world, v.task.by) : undefined;
}

/** The baby in a villager's arms. */
export function babyHeldBy(world: World, v: Villager): Villager | undefined {
  if (v.carrying !== 'baby') return undefined;
  return world.villagers.find((b) => b.task.kind === 'held' && b.task.by === v.id);
}

/** What nobody can do with a baby in their arms: any work but looking for food. */
export function needsHands(kind: ActivityKind): boolean {
  return kind !== 'scout' && (WORK_KINDS as readonly ActivityKind[]).includes(kind);
}

// ── In someone's arms ───────────────────────────────────────────────────────

/** Whoever holds it doesn't any more. */
export function letGo(world: World, baby: Villager): void {
  const bearer = bearerOf(world, baby);
  if (!bearer) return;
  bearer.carrying = null;
  bearer.carryCount = 0;
}

/** Takes a baby up, out of someone else's arms if it is there. The villager's hands are free. */
export function takeUp(world: World, v: Villager, baby: Villager): void {
  letGo(world, baby);
  baby.task = { kind: 'held', by: v.id };
  v.carrying = 'baby';
  v.carryCount = 1;
  carryAlong(world, v);
}

/** The baby in its arms is where it is. */
export function carryAlong(world: World, v: Villager): void {
  const baby = babyHeldBy(world, v);
  if (!baby) return;
  baby.x = v.x;
  baby.z = v.z;
}

/** Lays the baby in its arms down to sleep, where it stands. */
export function layBabyDown(world: World, v: Villager): void {
  const baby = babyHeldBy(world, v);
  if (!baby) return;
  const cell = cellAt(v.x, v.z);
  letGo(world, baby);
  baby.x = cellX(cell);
  baby.z = cellZ(cell);
  baby.task = { kind: 'rest', destination: cell, resting: true };
}

// ── Whom to feed ────────────────────────────────────────────────────────────

/** Points of hunger it expects to take away from a baby. Before it has fed one or seen it done, it hopes for all. */
function expectedMeal(v: Villager, baby: Villager): number {
  return Math.min(baby.hunger, known(v.mind.beliefs.feeding.relief, baby.hunger));
}

/**
 * What feeding this baby now spares it over the next day, in points: hunger, and
 * what starving costs. A villager expects of a baby's body what it knows of its own.
 */
export function mealSpares(world: World, v: Villager, baby: Villager): number {
  const given = expectedMeal(v, baby);
  const tomorrow = Math.min(100, baby.hunger + known(v.mind.beliefs.hungerPerTick) * PLAN_HORIZON_TICKS);
  const starving = (hunger: number) => starvingToll(world, v, hunger, PLAN_HORIZON_TICKS);
  return (
    hungerCost(tomorrow) -
    hungerCost(Math.max(0, tomorrow - given)) +
    starving(baby.hunger) -
    starving(baby.hunger - given)
  );
}

export const walkTo = (v: Villager, other: Villager) => cellsApart(v, other) / WALK_PER_TICK;

const isHungry = (world: World, b: Villager) => b.alive && isBaby(b, world.tick) && b.hunger >= SATED_HUNGER;

/** Somebody else is feeding it, or on the way to and nearer. Someone about to set out leaves it to anyone as near, too. */
function isSeenTo(world: World, v: Villager, baby: Villager): boolean {
  const distance = cellsApart(v, baby);
  const going = v.task.kind === 'feed' && v.task.babyId === baby.id;
  return world.villagers.some((o) => {
    if (o.id === v.id || o.task.kind !== 'feed' || o.task.babyId !== baby.id) return false;
    const theirs = cellsApart(o, baby);
    return o.task.untilTick !== null || theirs < distance || (theirs === distance && !going);
  });
}

/** Whether a villager may still feed this baby. In somebody's arms, it can only be handed to those it lives with. */
export function canFeed(world: World, v: Villager, baby: Villager): boolean {
  const bearer = bearerOf(world, baby);
  return isHungry(world, baby) && (!bearer || bearer.id === v.id || baby.home === v.home) && !isSeenTo(world, v, baby);
}

/** The baby it would feed: the one in its arms, or else where it does most good for the time, by how much it cares. */
export function nextBaby(world: World, v: Villager): Villager | null {
  const held = babyHeldBy(world, v);
  if (held) return canFeed(world, v, held) ? held : null;
  let best: Villager | null = null;
  let most = 0;
  for (const b of world.villagers) {
    if (!isHungry(world, b) || !canFeed(world, v, b)) continue;
    const matters = (careFor(world, v, b.id) * mealSpares(world, v, b)) / (PLAN_HORIZON_TICKS + walkTo(v, b));
    if (matters <= most) continue;
    best = b;
    most = matters;
  }
  return best;
}

// ── Feeding ─────────────────────────────────────────────────────────────────

/** It has fed the baby in its arms: the baby is less hungry, and it is hungrier itself. */
export function feedBaby(world: World, v: Villager): void {
  const baby = babyHeldBy(world, v);
  if (!baby) return;
  const { tick } = world;
  const points = Math.min(baby.hunger, BABY_MEAL, (100 - v.hunger) / BABY_SIZE);
  baby.hunger -= points;
  v.hunger += points * BABY_SIZE;
  const { relief, cost } = v.mind.beliefs.feeding;
  observe(relief, points);
  observe(cost, points * BABY_SIZE);
  forWatchers(world, v, (n) => observe(n.mind.beliefs.feeding.relief, points, seenWeight(n)));
  experience(baby, v.id, 'nursed', points);
  record(v, { tick, kind: 'fedBaby', babyId: baby.id, points });
  record(baby, { tick, kind: 'wasFed', neighbourId: v.id, points });
  if (!world.villagers.some((p) => p.alive && raises(p, baby))) takeIn(world, v, baby);
  // A neighbour's child stays where it lives.
  if (baby.home !== v.home && cellAt(v.x, v.z) === homeDoor(world, baby)) layBabyDown(world, v);
}

/** Nobody is left who looks after this baby: it belongs with whoever feeds it now. */
function takeIn(world: World, v: Villager, baby: Villager): void {
  const { tick } = world;
  baby.raisedBy = v.id;
  if (baby.home !== v.home) moveTo(world, [baby], v.home);
  record(v, { tick, kind: 'tookIn', babyId: baby.id });
  record(baby, { tick, kind: 'takenIn', neighbourId: v.id });
}
