/**
 * Bridges that people build. Whoever walks over a bridge remembers from where to where (Mind.rounds), and so how much
 * shorter it would have been with one somewhere else. Every few days word of it gets round the village, and the next
 * bridge would go where it would have saved its people most. Whether it is worth the logs everyone weighs for
 * themselves, by the ways they and the others went. Nobody is sent to build, and anyone may cross.
 */
import { homePlace, known, spared, wellbeing, WALK_PER_TICK } from './activity';
import { BRIDGE_WOOD, PART_SIZE, ROUND_NOTICED, ROUNDS_DAYS, ROUNDS_TOLD_DAYS, TICKS_PER_DAY } from './constants';
import { Cell, cellAt, cellDistance, cellI, isTrodden, type Land } from './grid';
import { reachableFrom } from './pathfinding';
import { Region, type Crossing, type Round, type Terrain, type Villager, type World } from './types';
import { usualCare } from './ties';
import { villageNumber, villageOf } from './village';

/** It comes onto a bridge on its way: a way round, if there could be a bridge nearer. */
export function noteRound({ terrain: { cells }, tick }: World, v: Villager, before: number, cell: number): void {
  if (cells[cell] !== Cell.Bridge || cells[before] === Cell.Bridge) return;
  v.mind.rounds.push({ tick, from: v.path[0]!, over: cell, to: v.path.at(-1)! });
}

/** Every bridge there is, from bank to bank. */
export function bridgesOf({ cells }: Land): number[][] {
  const bridges: number[][] = [];
  for (let c = cells.indexOf(Cell.Bridge); c >= 0; c = cells.indexOf(Cell.Bridge, c + 1))
    if (bridges.at(-1)?.at(-1) === c - 1) bridges.at(-1)!.push(c);
    else bridges.push([c]);
  return bridges;
}

const middleOf = (bridge: readonly number[]) => bridge[bridge.length >> 1]!;

/** Which river a cell is by: one runs through every column of the land's parts. */
const riverOf = (terrain: Terrain, cell: number) => Math.floor(cellI(terrain, cell) / PART_SIZE);

/** These walks, and how far they would go over the best of the bridges there are, as far as distances tell. */
export const asTheyGo = (terrain: Terrain, rounds: readonly Round[], bridges: readonly number[]) =>
  rounds.map(({ from, over, to }) => {
    const river = riverOf(terrain, over);
    let goes = Infinity;
    for (const c of bridges) if (riverOf(terrain, c) === river) goes = Math.min(goes, wayOver(terrain, from, c, to));
    return { from, to, river, goes };
  });
const wayOver = (terrain: Terrain, from: number, over: number, to: number) =>
  cellDistance(terrain, from, over) + cellDistance(terrain, over, to);

/** Ticks those would be shorter over a bridge here. Another river is no help, and a few steps nobody notices. */
export function wouldSave(terrain: Terrain, walks: ReturnType<typeof asTheyGo>, bridge: readonly number[]): number {
  const here = middleOf(bridge);
  const river = riverOf(terrain, here);
  let saved = 0;
  for (const walk of walks) {
    if (walk.river !== river) continue;
    const shorter = walk.goes - wayOver(terrain, walk.from, here, walk.to);
    if (shorter >= ROUND_NOTICED) saved += shorter;
  }
  return saved / WALK_PER_TICK;
}

/** Points a tick of walking costs it, by how hungry and tired it usually is, and what being out costs people. */
function walkingCosts(world: World, v: Villager): number {
  const { mornings, hungerPerTick, activePerTick } = v.mind.beliefs;
  const hunger = known(mornings.hunger, v.hunger);
  const energy = known(mornings.energy, v.energy);
  const after = (ticks: number) =>
    wellbeing(
      Math.min(100, hunger + known(hungerPerTick) * ticks),
      Math.max(0, energy - known(activePerTick) * ticks),
      0,
      v.traits.restfulness,
    );
  return (after(0) - after(TICKS_PER_DAY) + spared(world, v, 'outside', homePlace(world, v), 1)) / TICKS_PER_DAY;
}

/** Points the village's next bridge is worth to it: the walking it would have spared it lately, and the others by how much it cares. */
export function bridgeWorth(world: World, v: Villager): number {
  const { crossing } = villageOf(world, v);
  if (!crossing) return 0;
  const own = wouldSave(world.terrain, asTheyGo(world.terrain, v.mind.rounds, crossing.others), crossing.cells);
  return (own + usualCare(world, v) * Math.max(0, crossing.saves - own)) * walkingCosts(world, v);
}

/** The bank on either side, where logs are brought. */
export const banksOf = ({ cells }: Crossing): [number, number] => [cells[0]!, cells.at(-1)!];

/** Ticks until it has brought a load: what such trips have taken it, and no less than the way there. */
export function bridgeTicks(world: World, v: Villager): number {
  const { crossing } = villageOf(world, v);
  if (!crossing) return 0;
  const here = cellAt(world.terrain, v.x, v.z);
  const way = Math.min(...banksOf(crossing).map((c) => cellDistance(world.terrain, here, c))) / WALK_PER_TICK;
  return v.carrying === 'wood' ? way : Math.max(way, known(v.mind.beliefs.workTicks.buildBridge));
}

/** Every few days: ways of long ago are forgotten, and word of the others gets round each village. Where its logs lie or are on their way, it goes on building, while that would still save them any walking. */
export function planBridges(world: World): void {
  const { terrain, tick, villages, villagers } = world;
  if (tick % (ROUNDS_TOLD_DAYS * TICKS_PER_DAY) !== 0 || !world.building) return;
  const rounds = villages.map((): Round[] => []);
  for (const v of villagers) {
    v.mind.rounds = v.mind.rounds.filter((r) => tick - r.tick < ROUNDS_DAYS * TICKS_PER_DAY);
    if (v.alive) rounds[villageNumber(world, v)]!.push(...v.mind.rounds);
  }
  const others = bridgesOf(terrain).map(middleOf);
  const narrows = narrowsOf(terrain);
  const fits = fitsHere(world);
  villages.forEach((village, n) => {
    const { crossing } = village;
    const walks = asTheyGo(terrain, rounds[n]!, others);
    const onTheWay = (v: Villager) =>
      v.alive && v.task.kind === 'deliver' && v.task.to === 'bridge' && villageNumber(world, v) === n;
    if (crossing && (crossing.wood > 0 || villagers.some(onTheWay))) {
      Object.assign(crossing, { others, saves: wouldSave(terrain, walks, crossing.cells) });
      if (crossing.saves > 0 && fits(crossing.cells)) return;
    }
    let best: Crossing | null = null;
    for (const cells of walks.length > 0 ? narrows : []) {
      const saves = wouldSave(terrain, walks, cells);
      if (saves > (best?.saves ?? 0) && fits(cells)) best = { cells, others, wood: 0, builders: [], saves };
    }
    village.crossing = best;
  });
}

/** Everywhere a river is as wide as a bridge goes, straight across from bank to bank. */
function narrowsOf({ cells }: Terrain): number[][] {
  const narrows: number[][] = [];
  for (let c = cells.indexOf(Cell.Water); c >= 0; c = cells.indexOf(Cell.Water, c + 1)) {
    let end = c;
    while (cells[end] === Cell.Water) end++;
    if (end - c === RIVER_WIDTH) narrows.push(Array.from({ length: RIVER_WIDTH + 2 }, (_, k) => c - 1 + k));
    c = end;
  }
  return narrows;
}

/** Whether people can get to both of a bridge's banks, and no food is in its way. */
function fitsHere({ terrain, patches, villages }: World): (bridge: readonly number[]) => boolean {
  const { cells } = terrain;
  let reachable: Uint8Array | null = null;
  return (bridge) => {
    reachable ??= reachableFrom(terrain, villages[0]!.places.plaza);
    const [west, east] = [bridge[0]!, bridge.at(-1)!];
    for (const c of [west - 1, west, east, east + 1])
      if (reachable[c] !== 1 || !(cells[c] === Cell.Grass || isTrodden(cells[c]))) return false;
    return !patches.some((p) => p.active && bridge.some((c) => cellDistance(terrain, c, p.cell) < 2));
  };
}
const RIVER_WIDTH = 3;

/** Brings logs to its village's bridge. Returns it if that was the last it needed: it is there from now on. */
export function addToBridge(world: World, v: Villager, count: number): Crossing | null {
  const village = villageOf(world, v);
  const { crossing } = village;
  if (!crossing) return null;
  crossing.wood += count;
  if (!crossing.builders.includes(v.id)) crossing.builders.push(v.id);
  if (crossing.wood < BRIDGE_WOOD) return null;
  layBridge(world.terrain, crossing.cells);
  village.crossing = null;
  return crossing;
}

function layBridge(terrain: Terrain & Land, bridge: readonly number[]): void {
  for (const c of bridge) terrain.cells[c] = Cell.Bridge;
  for (let c = 0; c < terrain.cells.length; c++)
    if (terrain.regions[c] !== Region.Graveyard && bridge.some((b) => cellDistance(terrain, c, b) <= 2))
      terrain.regions[c] = Region.Bridge;
}
