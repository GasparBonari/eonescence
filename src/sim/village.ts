/**
 * Villages: who belongs to which, and what a new one starts with. Everyone
 * belongs to the village their home is in, so nobody has to keep it; the buried
 * belong to the one whose graveyard they lie in. A village's number is its
 * place in World.villages.
 *
 * Work and word of it are the village's own. Whatever depends on where someone
 * stands (a fire's warmth, what they see and hear) is for everyone alike.
 *
 * A village nobody lives in any more stays, and whoever comes can live there
 * again. After a year its buildings fall. Its graves are kept for good.
 */
import { COTTAGE_WOOD, FIELD_CAPACITY, GRANARY_WOOD, RUIN_TICKS, RUIN_WOOD } from './constants';
import { cellAt } from './grid';
import { partOf } from './terrain';
import {
  WAYS,
  type FieldState,
  type GranaryState,
  type PlotState,
  type Tally,
  type Village,
  type VillagePlaces,
  type Villager,
  type Way,
  type World,
} from './types';

/** A field on fresh ground. */
export const createField = (tick: number, grain: number): FieldState => ({
  grain,
  growth: 0,
  soil: 1,
  worn: false,
  reaped: { since: tick, portions: 0 },
});

/** A plot nobody has brought a log to. */
export const createPlot = (): PlotState => ({ wood: 0, built: false, builtTick: null, builders: [] });

/** Nobody has done anything since. */
export const createTally = (since: number): Tally => ({
  since,
  time: 0,
  done: Object.fromEntries(WAYS.map((way) => [way, 0])) as Record<Way, number>,
});

/** Nothing is built, the fields are ripe and the fire is out. `granaryPatch` is its granary's food site. */
export function createVillage(name: string, places: VillagePlaces, granaryPatch: number, tick = 0): Village {
  return {
    name,
    places,
    granary: { patchId: granaryPatch, wood: 0, built: false, builtTick: null, stored: 0, eaten: 0 },
    fields: places.fields.map(() => createField(0, FIELD_CAPACITY)),
    plots: places.plots.map(createPlot),
    crossing: null,
    digging: { field: null, bush: null },
    campfire: { wood: 0, burning: false, burnsUntil: 0, burnt: 0, brought: 0 },
    gathered: [[]],
    ways: [createTally(tick)],
    empty: null,
  };
}

export const villageNumber = (world: World, v: Villager): number => world.homes[v.home]!.village;

export const villageOf = (world: World, v: Villager): Village => world.villages[villageNumber(world, v)]!;

/** Of one village: word of either gets round to the other. */
export const sameVillage = (world: World, a: Villager, b: Villager): boolean =>
  villageNumber(world, a) === villageNumber(world, b);

/** The name of the village in whose part of the land someone is, or null if there is none. */
export function villageAt({ terrain, villages }: World, v: Villager): string | null {
  const part = partOf(terrain, cellAt(terrain, v.x, v.z));
  return villages.find((o) => partOf(terrain, o.places.plaza) === part)?.name ?? null;
}

/** Notes which villages stand empty. Runs once a tick, after everything that can end or begin a life there. */
export function noteEmpty(world: World): void {
  const livedIn = new Set(world.villagers.filter((v) => v.alive).map((v) => villageNumber(world, v)));
  world.villages.forEach((village, n) => {
    if (livedIn.has(n)) village.empty = null;
    else if (village.empty === null) village.empty = world.tick;
    else if (world.tick - village.empty === RUIN_TICKS) fall(world, n);
  });
}

/** It was built once, and what is left of its wood lies there. */
export const isRuin = ({ built, builtTick }: PlotState | GranaryState) => !built && builtTick !== null;

/** The buildings of a village fall, and what the granary held is gone. */
function fall(world: World, n: number): void {
  const { granary, plots } = world.villages[n]!;
  for (const home of world.homes) if (home.village === n) home.active = false;
  for (const plot of plots)
    if (plot.built) Object.assign(plot, { built: false, wood: COTTAGE_WOOD * RUIN_WOOD, builders: [] });
  if (!granary.built) return;
  Object.assign(granary, { built: false, wood: GRANARY_WOOD * RUIN_WOOD });
  Object.assign(world.patches[granary.patchId]!, { active: false, portions: 0 });
}
