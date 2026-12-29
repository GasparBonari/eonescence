/**
 * The dead (docs/BRIEF.md §3, learning to survive). A body lies where its
 * villager fell until someone carries it to the graveyard and digs a grave.
 * Left lying for BODY_SAFE_TICKS it begins to make people near it ill, so
 * burying it spares the village that. After a year nothing is left of a body nobody buried. The graveyard never fills up: once every
 * grave is taken, the oldest makes room. Anyone may do it, whatever their role;
 * how much illness a body brings is learned (learnFromBodies in activity.ts),
 * and with it what burying one is worth.
 */
import {
  BODY_ILLNESS_CHANCE_PER_DAY,
  BODY_ILLNESS_RADIUS,
  BODY_SAFE_TICKS,
  ILLNESS_PER_BODY,
  TICKS_PER_DAY,
} from './constants';
import { record } from './diary';
import { cellAt, cellDistance } from './grid';
import { catchIllness } from './illness';
import { villagerById } from './people';
import { nextFloat } from './rng';
import type { BodyState, Death, GravePlot, Villager, World } from './types';
import { sameVillage, villageNumber, villageOf } from './village';

export function deathOf(world: World, id: number): Death | undefined {
  return world.deaths.find((d) => d.id === id) ?? world.ancestors.find((a) => a.id === id)?.death;
}

/** Every death there has been: of the buried, in the order they were, then of those who aren't yet. */
export function everyDeath(world: World): Death[] {
  return [...world.ancestors.map((a) => a.death), ...world.deaths];
}

/** Whoever lies in each grave now, by village and plot: the last to be buried there. */
export function gravesNow(world: World): Map<number, Death>[] {
  const graves = world.villages.map(() => new Map<number, Death>());
  for (const death of everyDeath(world)) if (death.grave) graves[death.grave.village]!.set(death.grave.plot, death);
  return graves;
}

export function bodyState(world: World, death: Death, graves = gravesNow(world)): BodyState {
  if (death.grave) return graves[death.grave.village]!.get(death.grave.plot) === death ? 'buried' : 'madeRoom';
  if (death.gone) return 'gone';
  if (death.carrier === null) return 'lying';
  const task = villagerById(world, death.carrier)?.task;
  return task?.kind === 'bury' && task.untilTick !== null ? 'atGrave' : 'carried';
}

/** A body lying in the open long enough to make people ill. */
export function isSpreading(world: World, death: Death): boolean {
  return world.bodiesSpread && !death.grave && death.carrier === null && world.tick - death.tick >= BODY_SAFE_TICKS;
}

/** One tick of the bodies left lying: anyone well who is near one may fall ill. */
export function spreadFromBodies(world: World): void {
  for (const death of world.deaths) {
    if (!isSpreading(world, death)) continue;
    const body = villagerById(world, death.id);
    if (!body) continue;
    const here = cellAt(world.terrain, body.x, body.z);
    for (const v of world.villagers) {
      if (
        !v.alive ||
        v.sick ||
        cellDistance(world.terrain, cellAt(world.terrain, v.x, v.z), here) > BODY_ILLNESS_RADIUS
      )
        continue;
      if (nextFloat(world.streams.bodies) >= BODY_ILLNESS_CHANCE_PER_DAY / TICKS_PER_DAY) continue;
      death.spread.points += catchIllness(world, v, ILLNESS_PER_BODY, 'body');
      death.spread.caught.push(v.id);
      record(v, { tick: world.tick, kind: 'caughtFromBody', bodyId: body.id });
    }
  }
}

/** The nearest body of its village lying unburied that nobody else is on the way to. Word of a death gets round the village. */
export function nextBody(world: World, v: Villager): Villager | null {
  const taken = new Set<number>();
  for (const o of world.villagers)
    if (o.alive && o.id !== v.id && o.task.kind === 'fetchBody') taken.add(o.task.bodyId);
  const here = cellAt(world.terrain, v.x, v.z);
  let best: Villager | null = null;
  let distance = Infinity;
  for (const { id, grave, carrier } of world.deaths) {
    if (grave || carrier !== null || taken.has(id)) continue;
    const body = villagerById(world, id);
    if (!body || !sameVillage(world, body, v)) continue;
    const d = cellDistance(world.terrain, cellAt(world.terrain, body.x, body.z), here);
    if (d >= distance) continue;
    best = body;
    distance = d;
  }
  return best;
}

/** Where to dig in its village: the first empty grave or, once all are taken, the oldest. Never one somebody else is digging or on the way to. */
export function freePlot(world: World, v: Villager): { plot: number; at: GravePlot } | null {
  const taken = new Set<number>();
  for (const o of world.villagers)
    if (o.alive && o.id !== v.id && o.task.kind === 'bury' && sameVillage(world, o, v)) taken.add(o.task.plot);
  const graves = gravesNow(world)[villageNumber(world, v)]!;
  const since = (plot: number) => graves.get(plot)?.grave?.tick ?? -1;
  let best: { plot: number; at: GravePlot } | null = null;
  villageOf(world, v).places.graveyard.graves.forEach((at, plot) => {
    if (!taken.has(plot) && (!best || since(plot) < since(best.plot))) best = { plot, at };
  });
  return best;
}

/** Takes up a body, if it still lies there. */
export function pickUp(world: World, v: Villager, bodyId: number): void {
  const death = deathOf(world, bodyId);
  if (!death || death.grave || death.gone || death.carrier !== null) return;
  death.carrier = v.id;
  v.carrying = 'body';
  v.carryCount = 1;
  moveBody(world, v, v);
}

/** Puts the body this villager carries at a point: with it as it walks, or in the grave it digs. */
export function moveBody(world: World, v: Villager, to: { x: number; z: number }): void {
  const death = world.deaths.find((d) => d.carrier === v.id);
  const body = death && villagerById(world, death.id);
  if (!body) return;
  body.x = to.x;
  body.z = to.z;
}

/** Leaves the body it was seeing to on the ground where it stands. */
export function layDown(world: World, v: Villager): void {
  const death = world.deaths.find((d) => d.carrier === v.id);
  if (!death) return;
  moveBody(world, v, v);
  death.carrier = null;
  v.carrying = null;
  v.carryCount = 0;
}

/** The grave is filled in. */
export function finishBurial(world: World, v: Villager, plot: number): void {
  const death = world.deaths.find((d) => d.carrier === v.id);
  const body = death && villagerById(world, death.id);
  const at = villageOf(world, v).places.graveyard.graves[plot];
  if (!body || !at) return;
  moveBody(world, v, at);
  death.carrier = null;
  death.grave = { village: villageNumber(world, v), plot, by: v.id, tick: world.tick };
  v.carrying = null;
  v.carryCount = 0;
  record(v, { tick: world.tick, kind: 'buried', bodyId: body.id });
  record(body, { tick: world.tick, kind: 'wasBuried', neighbourId: v.id });
}
