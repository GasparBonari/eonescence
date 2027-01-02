/**
 * How the people of a village live: what its grown-ups eat and what they work at. It is only measured, for the page,
 * which compares villages by it (customs.ts). No villager knows of it and no rule reads it.
 */
import { stageOf, yearsOld } from './ages';
import { ADULT_YEARS, EAT_TICKS, SEASON_DAYS, TICKS_PER_DAY } from './constants';
import { knowing } from './talk';
import { TOPICS, WAYS, type ActivityKind, type Tally, type Topic, type Villager, type Way, type World } from './types';
import { createTally, villageOf } from './village';

/** The work that isn't here is none: seeking food, resting, company and children. */
const WORK_WAY: Partial<Record<ActivityKind, Way>> = {
  buildCottage: 'cottages',
  buildGranary: 'shared',
  buildBridge: 'shared',
  clearField: 'fields',
  harvest: 'fields',
  plantBush: 'bushes',
  gatherWood: 'fire',
  lightFire: 'fire',
  mend: 'mending',
  heal: 'healing',
  bury: 'burying',
  scout: 'scouting',
};

/** The seasons kept: the last four, and the one that is going on. */
const TALLIES_KEPT = 5;

export const isGrown = ({ tick }: World, v: Villager): boolean =>
  v.alive && stageOf(yearsOld(v, tick) ?? ADULT_YEARS) !== 'child';

/** Counts what someone did in the step of `tick`, once everything in it has happened. */
export function countStep(tally: Tally, { patches }: World, v: Villager, tick: number): void {
  tally.time += 1;
  const work = v.mind.current && WORK_WAY[v.mind.current];
  if (work) tally.done[work] += 1;
  // A portion counts in the step it is begun.
  if (v.task.kind !== 'eat' || v.task.untilTick !== tick + EAT_TICKS) return;
  const { kind } = patches[v.task.patchId]!;
  if (kind !== 'drop') tally.done[kind === 'granary' ? 'grain' : kind] += 1;
}

/** Runs at the end of every step. */
export function noteWays(world: World): void {
  const { tick, villages } = world;
  if (tick > 0 && tick % (SEASON_DAYS * TICKS_PER_DAY) === 0)
    for (const { ways } of villages) {
      ways.push(createTally(tick));
      if (ways.length > TALLIES_KEPT) ways.shift();
    }
  for (const v of world.villagers) if (isGrown(world, v)) countStep(villageOf(world, v).ways.at(-1)!, world, v, tick);
}

/** A village's way of living: what its grown-ups did since the oldest day it kept, and how many of them there are and know each thing. */
export interface VillageWays extends Tally {
  grown: number;
  knows: Record<Topic, number>;
}

/** In World.villages order. */
export function waysOf(world: World): VillageWays[] {
  return world.villages.map((village) => {
    const grown = world.villagers.filter((v) => isGrown(world, v) && villageOf(world, v) === village);
    const sum = createTally(village.ways[0]!.since);
    for (const { time, done } of village.ways) {
      sum.time += time;
      for (const way of WAYS) sum.done[way] += done[way];
    }
    const knows = Object.fromEntries(TOPICS.map((topic) => [topic, knowing(world, grown, topic)]));
    return { ...sum, grown: grown.length, knows: knows as Record<Topic, number> };
  });
}
