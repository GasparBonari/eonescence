/**
 * Homes: the settlers' tents, and the cottages villagers build on marked plots
 * (docs/BRIEF.md §3, learning to survive). Being inside a home keeps out the
 * weather: a whole tent all of a cold spell and part of a storm, a cottage all
 * of both. When a cottage is finished, the villagers who brought the most
 * logs move in first, then tent dwellers in id order, up to COTTAGE_CAPACITY,
 * each with its partner and their children; a tent is taken down once everyone
 * has moved out. Later on people move where they like, if there are beds for
 * all who go (families.ts). A home may come to have more people than beds, as
 * children are born: then all who live there rest more slowly.
 */
import { COTTAGE_CAPACITY, COTTAGE_WOOD, TENT_CAPACITY, TENT_STORM_PROTECTION } from './constants';
import { isUp } from './ages';
import { bearerOf } from './babies';
import { isChild, leaderOf } from './childhood';
import { cellAt, cellX, cellZ } from './grid';
import { villagerById } from './people';
import {
  JOBS,
  Region,
  type Home,
  type RegionId,
  type Village,
  type VillagePlaces,
  type Villager,
  type World,
} from './types';
import { villageNumber, villageOf } from './village';

/** The tents a village starts with. */
export function pitchedTents(village: number, { tents }: VillagePlaces): Home[] {
  return tents.map((_, site) => ({ village, kind: 'tent', site, condition: 1, active: true }));
}

export function homeOf(world: World, v: Villager): Home | undefined {
  return world.homes[v.home];
}

export function doorOf(world: World, home: Home | undefined): number {
  const { places } = world.villages[home?.village ?? 0]!;
  const site = home && (home.kind === 'tent' ? places.tents : places.plots)[home.site];
  return site?.door ?? places.plaza;
}

/** The walkable cell in front of the villager's home, where it goes inside. */
export function homeDoor(world: World, v: Villager): number {
  return doorOf(world, homeOf(world, v));
}

/** Whose home it is in when it is inside: that of whoever holds it, or whom it stays with as a child, or its own. */
export function withWhom(world: World, v: Villager): Villager {
  return bearerOf(world, v) ?? leaderOf(world, v) ?? v;
}

/** Inside a home: sheltering there, or resting at its door. A baby is inside with whoever holds it, and a child with whom it stays. */
export function isInside(world: World, v: Villager): boolean {
  if (!v.alive) return false;
  const bearer = bearerOf(world, v);
  if (bearer) return isInside(world, bearer);
  if (v.task.kind === 'shelter') return v.task.inside && !v.task.fire;
  if (v.task.kind === 'follow') {
    const leader = leaderOf(world, v);
    return (
      !!leader &&
      cellAt(world.terrain, v.x, v.z) === cellAt(world.terrain, leader.x, leader.z) &&
      isInside(world, leader)
    );
  }
  if (v.task.kind === 'rest') return v.task.resting && cellAt(world.terrain, v.x, v.z) === homeDoor(world, v);
  return false;
}

/**
 * How much of the weather gets through to the villager, 0–1: all of it
 * outside; inside a tent, what its condition doesn't keep out; nothing in a
 * cottage.
 */
export function exposure(world: World, v: Villager): number {
  if (!isInside(world, v)) return 1;
  const home = homeOf(world, withWhom(world, v));
  if (!home || home.kind === 'cottage') return 0;
  // The plain cold of winter stays outside any tent; how torn it is sets how fast it warms.
  if (world.sky.kind !== 'storm' && world.sky.kind !== 'cold') return 0;
  const kept = world.sky.kind === 'storm' ? TENT_STORM_PROTECTION * home.condition : home.condition;
  return 1 - kept;
}

export const bedsIn = (home: Home) => (home.kind === 'tent' ? TENT_CAPACITY : COTTAGE_CAPACITY);

/**
 * Beds nobody sleeps in, for each home by its place in World.homes: below 0 where more people live than it has beds
 * for, and none in a tent that has been taken down.
 */
export function bedsLeft(world: World): number[] {
  const left = world.homes.map((h) => (h.active ? bedsIn(h) : 0));
  for (const v of world.villagers) if (v.alive && world.homes[v.home]?.active) left[v.home]! -= 1;
  return left;
}

export const bedsFree = (world: World, index: number): number => bedsLeft(world)[index] ?? 0;

/** How much of a bed everyone has who lives in this home: less than one if there are too few and they take turns. */
export function bedShare(world: World, index: number): number {
  const free = bedsFree(world, index);
  if (free >= 0) return 1;
  const beds = bedsIn(world.homes[index]!);
  return beds / (beds - free);
}

/** Whether `p` is a parent of `v`, or took it in as a baby. */
export const raises = (p: Villager, v: Villager) => v.raisedBy === p.id || v.parents?.includes(p.id) === true;
export const parentsAtHome = (world: World, v: Villager) =>
  world.villagers.filter((p) => p.alive && p.home === v.home && raises(p, v));

/** A child lives where its parents do, as long as one of them is there. */
export function livesWithParents(world: World, v: Villager): boolean {
  return isChild(world, v) && parentsAtHome(world, v).length > 0;
}

/** Who moves when a villager does: itself, its partner, and the children who live with them, unless another parent of theirs stays. */
export function householdOf(world: World, v: Villager): Villager[] {
  const grownUps = world.villagers.filter((p) => p === v || (p.id === v.partner && p.alive && p.home === v.home));
  const children = world.villagers.filter(
    (c) =>
      c.alive &&
      c.home === v.home &&
      !grownUps.includes(c) &&
      livesWithParents(world, c) &&
      parentsAtHome(world, c).every((p) => grownUps.includes(p)),
  );
  return [...grownUps, ...children];
}

/** What it was finding out about the village it leaves goes on without it: how fast the fire burns there, and who does the work it left. */
function leaveBehind(v: Villager, from: Village, to: Village): void {
  if (from === to) return;
  if (v.mind.spell) v.mind.spell.burnt += to.campfire.burnt - from.campfire.burnt;
  for (const job of JOBS) v.mind.left[job].open = null;
  v.mind.trip = null;
}

/** Gives people another home. A baby asleep in the old one is carried there, and a tent left empty is taken down. */
export function moveTo(world: World, movers: readonly Villager[], index: number): void {
  const left = new Set(movers.map((v) => v.home));
  for (const v of movers) {
    const asleep = !isUp(v, world.tick) && isInside(world, v) && !bearerOf(world, v);
    const from = villageOf(world, v);
    v.home = index;
    leaveBehind(v, from, villageOf(world, v));
    if (!asleep) continue;
    const door = homeDoor(world, v);
    v.x = cellX(world.terrain, door);
    v.z = cellZ(world.terrain, door);
    v.task = { kind: 'rest', destination: door, resting: true };
  }
  for (const i of left) {
    const home = world.homes[i];
    if (home?.kind === 'tent' && !world.villagers.some((v) => v.alive && v.home === i)) home.active = false;
  }
}

/** The plot builders should bring wood to: the unfinished one with the most wood, ties to the one nearest the plaza. */
export function nextPlot({ plots }: Village): number | null {
  let best: number | null = null;
  plots.forEach((plot, index) => {
    if (plot.built) return;
    if (best === null || plot.wood > (plots[best]?.wood ?? 0)) best = index;
  });
  return best;
}

export function plotRegion(world: World, village: Village, plot: number): RegionId {
  const site = village.places.plots[plot];
  return (site ? (world.terrain.regions[site.door] ?? Region.None) : Region.None) as RegionId;
}

/** Adds logs to a plot of the villager's village. Returns true if they finished the cottage. */
export function addLogs(world: World, v: Villager, plotIndex: number, count: number): boolean {
  const plot = villageOf(world, v).plots[plotIndex];
  if (!plot || plot.built) return false;
  plot.wood += count;
  const builder = plot.builders.find((b) => b.id === v.id);
  if (builder) builder.logs += count;
  else plot.builders.push({ id: v.id, logs: count });
  if (plot.wood < COTTAGE_WOOD) return false;
  plot.built = true;
  plot.builtTick = world.tick;
  return true;
}

/**
 * Moves people of the village into its finished cottage: its builders first (most logs first,
 * then who started first), then tent dwellers in id order, each with its
 * household if that still fits. Returns who moved
 * in and whether each helped build it.
 */
export function moveIn(world: World, village: number, plotIndex: number): { villager: Villager; built: boolean }[] {
  const plot = world.villages[village]?.plots[plotIndex];
  if (!plot) return [];
  // Where one fell before, it takes its place.
  const fallen = world.homes.findIndex((h) => h.village === village && h.kind === 'cottage' && h.site === plotIndex);
  const homeIndex = fallen >= 0 ? fallen : world.homes.length;
  world.homes[homeIndex] = { village, kind: 'cottage', site: plotIndex, condition: 1, active: true };
  // Babies come with whoever looks after them.
  const inTent = (v: Villager | undefined): v is Villager =>
    v !== undefined && isUp(v, world.tick) && homeOf(world, v)?.kind === 'tent' && villageNumber(world, v) === village;
  const builders = plot.builders
    .map((b, order) => ({ ...b, order }))
    .sort((a, b) => b.logs - a.logs || a.order - b.order)
    .map((b) => villagerById(world, b.id))
    .filter(inTent);
  const others = world.villagers.filter((v) => inTent(v) && !builders.includes(v));
  const residents: Villager[] = [];
  for (const v of [...builders, ...others]) {
    if (residents.includes(v) || livesWithParents(world, v)) continue;
    const household = householdOf(world, v);
    if (residents.length + household.length <= COTTAGE_CAPACITY) residents.push(...household);
  }
  moveTo(world, residents, homeIndex);
  return residents.map((v) => ({ villager: v, built: builders.includes(v) }));
}

/** A home for a villager joining a running world: the one with the most room where people live, or anywhere if nobody is left. */
export function homeForNewcomer(world: World): number {
  const deserted = world.villages.every((v) => v.empty !== null);
  // With everything in ruins, the first tent is pitched again.
  if (!world.homes.some((h) => h.active)) Object.assign(world.homes[0]!, { active: true, condition: 1 });
  let best = 0;
  let bestRoom = -Infinity;
  world.homes.forEach((home, index) => {
    if (!home.active || (!deserted && world.villages[home.village]!.empty !== null)) return;
    const room = bedsFree(world, index);
    if (room > bestRoom) {
      best = index;
      bestRoom = room;
    }
  });
  return best;
}

/** Share of the living who live in a cottage, 0–1. */
export function housedShare(world: World): number {
  let living = 0;
  let housed = 0;
  for (const v of world.villagers) {
    if (!v.alive) continue;
    living += 1;
    if (world.homes[v.home]?.kind === 'cottage') housed += 1;
  }
  return living ? housed / living : 0;
}
