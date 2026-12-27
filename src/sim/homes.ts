/**
 * Homes: the settlers' tents, and the cottages villagers build on marked plots
 * (docs/BRIEF.md §3, learning to survive). Being inside a home keeps out the
 * weather: a whole tent all of a cold spell and part of a storm, a cottage all
 * of both. When a cottage is finished, the villagers who brought the most
 * logs move in first, then tent dwellers in id order, up to COTTAGE_CAPACITY;
 * a tent is taken down once everyone has moved out.
 */
import { COTTAGE_CAPACITY, COTTAGE_WOOD, TENT_CAPACITY, TENT_STORM_PROTECTION } from './constants';
import { cellAt } from './grid';
import { villagerById } from './people';
import { Region, type Home, type PlotState, type RegionId, type Terrain, type Villager, type World } from './types';

export function createHomes(terrain: Terrain): Home[] {
  return terrain.tents.map((_, site) => ({ kind: 'tent', site, condition: 1, active: true }));
}

export function createPlots(terrain: Terrain): PlotState[] {
  return terrain.plots.map(() => ({ wood: 0, built: false, builtTick: null, builders: [] }));
}

/** The tent a generated villager starts in: villagers fill the tents in turn. */
export function startingTent(id: number, terrain: Terrain): number {
  return id % terrain.tents.length;
}

export function homeOf(world: World, v: Villager): Home | undefined {
  return world.homes[v.home];
}

export function doorOf(world: World, home: Home | undefined): number {
  if (!home) return world.terrain.plaza;
  const site = home.kind === 'tent' ? world.terrain.tents[home.site] : world.terrain.plots[home.site];
  return site?.door ?? world.terrain.plaza;
}

/** The walkable cell in front of the villager's home, where it goes inside. */
export function homeDoor(world: World, v: Villager): number {
  return doorOf(world, homeOf(world, v));
}

/** Inside its home: sheltering there, or resting at its door. */
export function isInside(world: World, v: Villager): boolean {
  if (!v.alive) return false;
  if (v.task.kind === 'shelter') return v.task.inside && !v.task.fire;
  if (v.task.kind === 'rest') return v.task.resting && cellAt(v.x, v.z) === homeDoor(world, v);
  return false;
}

/**
 * How much of the weather gets through to the villager, 0–1: all of it
 * outside; inside a tent, what its condition doesn't keep out; nothing in a
 * cottage.
 */
export function exposure(world: World, v: Villager): number {
  if (!isInside(world, v)) return 1;
  const home = homeOf(world, v);
  if (!home || home.kind === 'cottage') return 0;
  // The plain cold of winter stays outside any tent; how torn it is sets how fast it warms.
  if (world.sky.kind !== 'storm' && world.sky.kind !== 'cold') return 0;
  const kept = world.sky.kind === 'storm' ? TENT_STORM_PROTECTION * home.condition : home.condition;
  return 1 - kept;
}

/** The plot builders should bring wood to: the unfinished one with the most wood, ties to the one nearest the plaza. */
export function nextPlot(world: World): number | null {
  let best: number | null = null;
  world.plots.forEach((plot, index) => {
    if (plot.built) return;
    if (best === null || plot.wood > (world.plots[best]?.wood ?? 0)) best = index;
  });
  return best;
}

export function plotRegion(world: World, plot: number): RegionId {
  const site = world.terrain.plots[plot];
  return (site ? (world.terrain.regions[site.door] ?? Region.None) : Region.None) as RegionId;
}

/** Adds one log to a plot. Returns true if it finished the cottage. */
export function addLogs(world: World, v: Villager, plotIndex: number, count: number): boolean {
  const plot = world.plots[plotIndex];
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
 * Moves people into a finished cottage: its builders first (most logs first,
 * then who started first), then tent dwellers in id order. Returns who moved
 * in and whether each helped build it.
 */
export function moveIn(world: World, plotIndex: number): { villager: Villager; built: boolean }[] {
  const plot = world.plots[plotIndex];
  if (!plot) return [];
  const homeIndex = world.homes.length;
  world.homes.push({ kind: 'cottage', site: plotIndex, condition: 1, active: true });
  const inTent = (v: Villager | undefined): v is Villager =>
    v !== undefined && v.alive && world.homes[v.home]?.kind === 'tent';
  const builders = plot.builders
    .map((b, order) => ({ ...b, order }))
    .sort((a, b) => b.logs - a.logs || a.order - b.order)
    .map((b) => villagerById(world, b.id))
    .filter(inTent);
  const others = world.villagers.filter((v) => inTent(v) && !builders.includes(v));
  const residents = [...builders, ...others].slice(0, COTTAGE_CAPACITY);
  const movedOut = new Set<number>();
  for (const v of residents) {
    movedOut.add(v.home);
    v.home = homeIndex;
  }
  for (const index of movedOut) {
    const home = world.homes[index];
    if (home && !world.villagers.some((v) => v.alive && v.home === index)) home.active = false;
  }
  return residents.map((v) => ({ villager: v, built: builders.includes(v) }));
}

/** A home for a villager joining a running world: the active home with the most room. */
export function homeForNewcomer(world: World): number {
  let best = 0;
  let bestRoom = -Infinity;
  world.homes.forEach((home, index) => {
    if (!home.active) return;
    const capacity = home.kind === 'tent' ? TENT_CAPACITY : COTTAGE_CAPACITY;
    const room = capacity - world.villagers.filter((v) => v.alive && v.home === index).length;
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
