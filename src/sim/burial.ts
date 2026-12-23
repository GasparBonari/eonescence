/**
 * The dead (docs/BRIEF.md §3, learning to survive). A body lies where its
 * villager fell until someone carries it to the graveyard and digs a grave.
 * Left lying for BODY_SAFE_TICKS it begins to make people near it ill, so
 * burying it spares the village that. Anyone may do it, whatever their role;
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
import { cellAt, cellDistance } from './grid';
import { catchIllness } from './illness';
import { nextFloat } from './rng';
import type { BodyState, Death, GravePlot, Villager, World } from './types';
import { record } from './villager';

export function deathOf(world: World, id: number): Death | undefined {
  return world.deaths.find((d) => d.id === id);
}

export function bodyState(world: World, death: Death): BodyState {
  if (death.grave) return 'buried';
  if (death.carrier === null) return 'lying';
  const task = world.villagers[death.carrier]?.task;
  return task?.kind === 'bury' && task.untilTick !== null ? 'atGrave' : 'carried';
}

/** A body lying in the open long enough to make people ill. */
export function isSpreading(world: World, death: Death): boolean {
  return world.bodiesSpread && !death.grave && death.carrier === null && world.tick - death.tick >= BODY_SAFE_TICKS;
}

/** One tick of the bodies left lying: anyone well who is near one may fall ill. */
export function spreadFromBodies(world: World): void {
  for (const death of world.deaths) {
    const body = world.villagers[death.id];
    if (!body || !isSpreading(world, death)) continue;
    const here = cellAt(body.x, body.z);
    for (const v of world.villagers) {
      if (!v.alive || v.sick || cellDistance(cellAt(v.x, v.z), here) > BODY_ILLNESS_RADIUS) continue;
      if (nextFloat(world.streams.bodies) >= BODY_ILLNESS_CHANCE_PER_DAY / TICKS_PER_DAY) continue;
      death.spread.points += catchIllness(world, v, ILLNESS_PER_BODY, 'body');
      death.spread.caught.push(v.id);
      record(v, { tick: world.tick, kind: 'caughtFromBody', bodyId: body.id });
    }
  }
}

/** The nearest body lying unburied that nobody else is on the way to. Word of a death gets round the village. */
export function nextBody(world: World, v: Villager): Villager | null {
  const taken = new Set<number>();
  for (const o of world.villagers)
    if (o.alive && o.id !== v.id && o.task.kind === 'fetchBody') taken.add(o.task.bodyId);
  const here = cellAt(v.x, v.z);
  let best: Villager | null = null;
  let distance = Infinity;
  for (const { id, grave, carrier } of world.deaths) {
    const body = world.villagers[id];
    if (!body || grave || carrier !== null || taken.has(id)) continue;
    const d = cellDistance(cellAt(body.x, body.z), here);
    if (d >= distance) continue;
    best = body;
    distance = d;
  }
  return best;
}

/** The first grave that is neither filled nor being dug or walked to by someone else. */
export function freePlot(world: World, v: Villager): { plot: number; at: GravePlot } | null {
  const used = new Set<number>();
  for (const { grave } of world.deaths) if (grave) used.add(grave.plot);
  for (const o of world.villagers) if (o.alive && o.id !== v.id && o.task.kind === 'bury') used.add(o.task.plot);
  const plot = world.terrain.graveyard.graves.findIndex((_, i) => !used.has(i));
  const at = world.terrain.graveyard.graves[plot];
  return at ? { plot, at } : null;
}

/** Takes up a body, if it still lies there. */
export function pickUp(world: World, v: Villager, bodyId: number): void {
  const death = deathOf(world, bodyId);
  if (!death || death.grave || death.carrier !== null) return;
  death.carrier = v.id;
  v.carrying = 'body';
  v.carryCount = 1;
  moveBody(world, v, v);
}

/** Puts the body this villager carries at a point: with it as it walks, or in the grave it digs. */
export function moveBody(world: World, v: Villager, to: { x: number; z: number }): void {
  const death = world.deaths.find((d) => d.carrier === v.id);
  const body = death && world.villagers[death.id];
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
  const body = death && world.villagers[death.id];
  const at = world.terrain.graveyard.graves[plot];
  if (!body || !at) return;
  moveBody(world, v, at);
  death.carrier = null;
  death.grave = { plot, by: v.id, tick: world.tick };
  v.carrying = null;
  v.carryCount = 0;
  record(v, { tick: world.tick, kind: 'buried', bodyId: body.id });
  record(body, { tick: world.tick, kind: 'wasBuried', neighbourId: v.id });
}
