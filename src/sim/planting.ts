/**
 * What villagers dig ground for: a field of grain, or a berry bush. Either takes many trips, and ground that nobody works
 * grows over again. Where the next field and bush of a village would go is a matter of room. Whether they are worth the
 * digging is learned: from how often food runs short, and from what those they made before have brought.
 */
import { grainWorth, illnessToll, known, observe, villageShare, WALK_PER_TICK } from './activity';
import {
  BUSH_APART,
  BUSH_FROM_PLAZA,
  BUSH_GROWS_DAYS,
  BUSH_REACH,
  DIG_TICKS,
  DIG_TRIPS,
  GRANARY_CAPACITY,
  GROUND_HOLDS_DAYS,
  PATCH_CAPACITY,
  PLANTING_HORIZON_SEASONS,
  PLOTS_MOST,
  SEASON_DAYS,
  TICKS_PER_DAY,
} from './constants';
import { record } from './diary';
import { isBush } from './bushes';
import { regrowthMultiplier } from './food';
import { Cell, cellAt, cellDistance, cellI, cellIndex, cellJ, inBounds, isWoodType } from './grid';
import { changeLand } from './land';
import { findPath, reachableFrom } from './pathfinding';
import { villagerById } from './people';
import { deriveRng, nextFloat } from './rng';
import { buildingSites, fieldSites, keptGround, trodden, type BuildingSite, type FieldSite } from './terrain';
import {
  BERRY_COLOURS,
  CROPS,
  Region,
  type BerryColour,
  type Building,
  type Crop,
  type Digging,
  type FoodPatch,
  type Planted,
  type Village,
  type Villager,
  type World,
} from './types';
import { createField, createPlot, villageOf } from './village';

export const cropOf = (kind: 'clearField' | 'plantBush'): Crop => (kind === 'clearField' ? 'field' : 'bush');

// ── What it is worth ────────────────────────────────────────────────────────

/** Points a portion of this berry is worth to it: the hunger it takes away, less what the illness it may bring on costs. */
function berryWorth({ mind: { beliefs: b } }: Villager, colour: BerryColour): number {
  const { relief, illChance, illness } = b.portion[colour];
  return known(relief, known(b.mealRelief)) * 0.5 - known(illChance) * illnessToll(b, known(illness));
}

/** It plants the berry it thinks more of. If it knows of no difference, either. */
function berryToPlant({ seed, tick }: World, v: Villager): BerryColour {
  const more = berryWorth(v, 'amber') - berryWorth(v, 'violet');
  if (more === 0) return nextFloat(deriveRng(seed, `planting/${v.id}/${tick}`)) < 0.5 ? 'amber' : 'violet';
  return more > 0 ? 'amber' : 'violet';
}

/**
 * Points a trip to dig is worth to this villager: what the field or bush will bring, as food runs short as often as it
 * has, by the trips it takes. Before it knows what one brings, it hopes for as much as one person eats.
 */
export function diggingWorth(world: World, v: Villager, crop: Crop): number {
  const { hungerPerTick, foodShortage, mealRelief, planting } = v.mind.beliefs;
  const relief = known(mealRelief);
  const eats = relief > 0 ? (known(hungerPerTick) * SEASON_DAYS * TICKS_PER_DAY) / relief : 0;
  const portion =
    crop === 'field'
      ? grainWorth(world, v)
      : Math.max(0, ...BERRY_COLOURS.map((c) => berryWorth(v, c))) * known(foodShortage) * villageShare(world, v);
  return (known(planting[crop], eats) * PLANTING_HORIZON_SEASONS * portion) / DIG_TRIPS[crop];
}

/** Ticks until it has walked to where its village digs, and dug there. */
export function diggingTicks(world: World, v: Villager, crop: Crop): number {
  const { terrain } = world;
  const digging = villageOf(world, v).digging[crop];
  const here = cellAt(terrain, v.x, v.z);
  return (digging ? cellDistance(terrain, digging.cell, here) / WALK_PER_TICK : 0) + DIG_TICKS;
}

// ── Digging ─────────────────────────────────────────────────────────────────

/** Where its village digs for this, if there is work left that nobody else is on the way to do. */
export function diggingFor(world: World, v: Villager, crop: Crop): Digging | null {
  const digging = villageOf(world, v).digging[crop];
  if (!digging) return null;
  let left = DIG_TRIPS[crop] - digging.work;
  for (const o of world.villagers)
    if (o.alive && o.id !== v.id && o.task.kind === 'dig' && o.task.cell === digging.cell) left -= 1;
  return left > 0 ? digging : null;
}

/** It has dug there. Whoever is the first to dig for a bush chooses the berry. */
export function dig(world: World, v: Villager, crop: Crop, cell: number): void {
  const digging = villageOf(world, v).digging[crop];
  if (digging?.cell !== cell || digging.work >= DIG_TRIPS[crop]) return;
  if (crop === 'bush') digging.berry ??= berryToPlant(world, v);
  digging.work += 1;
  digging.tick = world.tick;
  if (!digging.by.includes(v.id)) digging.by.push(v.id);
}

// ── Once a day ──────────────────────────────────────────────────────────────

/** Fields and bushes that were dug for are there from this morning, ground nobody works grows over, and young bushes grow. A village whose plots all have a cottage gets another. */
export function tendGround(world: World): void {
  if (world.tick % TICKS_PER_DAY !== 0) return;
  for (const village of world.villages) markPlot(world, village);
  if (!world.planting) return;
  for (const patch of world.patches) grow(world, patch);
  for (const village of world.villages) {
    for (const { planted } of village.fields) learnFromCrop(world, 'field', planted);
    for (const crop of CROPS) tend(world, village, crop);
    if (village.fields.length > 0 && !village.places.granary) markGranary(world, village);
  }
}

function tend(world: World, village: Village, crop: Crop): void {
  const { digging } = village;
  const now = digging[crop];
  if (now && now.work >= DIG_TRIPS[crop]) {
    // Somebody may stand in the way: then it is done another morning.
    if ((crop === 'field' ? makeField : plantBush)(world, village, now)) digging[crop] = null;
  } else if (now && now.work > 0 && world.tick - now.tick >= GROUND_HOLDS_DAYS * TICKS_PER_DAY) {
    now.work -= 1;
    if (now.work === 0) digging[crop] = null;
  }
  const fits = crop === 'field' ? fieldFits : bushFits;
  if (digging[crop] && fits(world, village, digging[crop].cell)) return;
  const cell = (crop === 'field' ? nextField : nextBush)(world, village);
  digging[crop] = cell === undefined ? null : { cell, work: 0, tick: world.tick, berry: null, by: [] };
}

/** False if it has to wait. Whatever has come to be there meanwhile stays, and the work was for nothing. */
function plantBush(world: World, village: Village, { cell, berry, by }: Digging): boolean {
  const { patches, terrain, tick } = world;
  if (!bushFits(world, village, cell) || !findPath(terrain, village.places.plaza, cell)) return true;
  const { length: id } = patches;
  const bush = { id, kind: berry!, cell, portions: 0, capacity: 1, regrowth: 0, active: true, young: 0 };
  patches.push({ ...bush, planted: { tick, by, brought: 0 } });
  noteMade(world, village, 'bush', by, berry);
  return true;
}

function makeField(world: World, village: Village, { cell, by }: Digging): boolean {
  const { terrain, patches, tick } = world;
  if (!fieldFits(world, village, cell)) return true;
  const { width, depth, cells, round } = fieldSites(terrain, village.places.plaza).find((s) => s.cell === cell)!;
  const bushes = new Set(patches.filter((p) => p.active).map((p) => p.cell));
  village.places.fields.push({ cell, width, depth, edges: [] });
  village.fields.push({ ...createField(tick, 0), planted: { tick, by, brought: 0 } });
  const made = changeLand(world, [
    ...cells.map((c) => ({ cell: c, type: Cell.Field, region: Region.Fields })),
    // Nothing stands so close that nobody could get past.
    ...round
      .filter((c) => !bushes.has(c))
      .map((c) => ({ cell: c, type: isWild(terrain.cells[c]) ? Cell.Grass : Cell.Path, region: Region.Fields })),
  ]);
  if (made) {
    noteMade(world, village, 'field', by, null);
    return true;
  }
  village.places.fields.pop();
  village.fields.pop();
  return false;
}

/** Everyone who dug for it writes it down. The village remembers every field, and its first bush. */
function noteMade(world: World, { name }: Village, crop: Crop, by: number[], food: BerryColour | null): void {
  const { tick, chronicle } = world;
  for (const id of by) {
    const v = villagerById(world, id);
    if (v?.alive) record(v, { tick, kind: 'planted', crop, food, others: by.length - 1 });
  }
  if (crop === 'bush' && chronicle.entries.some((e) => e.kind === 'planted' && e.crop === crop && e.village === name))
    return;
  chronicle.entries.push({ tick, kind: 'planted', crop, food, by, village: name });
}

/** A village with its first field gets a plot for a granary. */
function markGranary(world: World, village: Village): void {
  const { patches } = world;
  const granary = makeRoom(world, village, 'granary');
  if (!granary) return;
  const { length: id } = patches;
  village.places.granary = granary;
  village.granary.patchId = id;
  patches.push({
    id,
    kind: 'granary',
    cell: granary.door,
    portions: 0,
    capacity: GRANARY_CAPACITY,
    regrowth: 0,
    active: false,
  });
}

/** Where people live and every plot has a cottage, the next one is marked out. Whether anybody builds there is up to them. */
function markPlot(world: World, village: Village): void {
  const { plots, places, empty } = village;
  if (empty !== null || plots.length >= PLOTS_MOST || !plots.every((p) => p.built)) return;
  const plot = makeRoom(world, village, 'cottage');
  if (!plot) return;
  places.plots.push(plot);
  plots.push(createPlot());
}

/** Clears a plot for a building of this village, with a path from its door to the nearest one there is. Null if there is no room. */
function makeRoom(world: World, { places: { plaza } }: Village, kind: 'granary' | 'cottage'): Building | null {
  const { terrain, patches } = world;
  const { cells } = terrain;
  const bushes = new Set(patches.filter((p) => p.active).map((p) => p.cell));
  const fields = new Set(fieldSites(terrain, plaza).flatMap((s) => s.cells));
  for (const site of buildingSites(terrain, plaza, kind)) {
    const { cell, door } = site;
    if (!isFree(world, site) || bushes.has(door) || site.round.some((c) => fields.has(c))) continue;
    const cleared = site.round.filter((c) => !bushes.has(c) && cells[c] !== Cell.Path);
    const changes = [
      ...site.cells.map((c) => ({ cell: c, type: Cell.Building })),
      ...cleared.map((c) => ({ cell: c, type: Cell.Grass })),
    ];
    if (!changeLand(world, changes, [door])) continue;
    const route = [door, ...findPath(terrain, door, plaza)!];
    const way = trodden(terrain, route.slice(0, route.findIndex((c) => cells[c] === Cell.Path) + 1));
    changeLand(
      world,
      [...new Set(way)]
        .filter((c) => cells[c] === Cell.Grass && !bushes.has(c))
        .map((c) => ({ cell: c, type: Cell.Path })),
    );
    return { cell, door };
  }
  return null;
}

/** A planted bush grows when berries do, and bears more the bigger it is (food.ts). */
function grow(world: World, patch: FoodPatch): void {
  if (!isBush(patch)) return;
  learnFromCrop(world, 'bush', patch.planted);
  if (patch.young === undefined) return;
  patch.young += regrowthMultiplier(world, patch.kind) / BUSH_GROWS_DAYS;
  patch.capacity = Math.min(PATCH_CAPACITY, 1 + Math.floor((PATCH_CAPACITY - 1) * patch.young));
  if (patch.young >= 1) delete patch.young;
}

/** Whoever dug for it sees what it brought, a season at a time. They tell the others (talk.ts). */
function learnFromCrop(world: World, crop: Crop, planted?: Planted): void {
  const { tick } = world;
  if (!planted || tick === planted.tick || (tick - planted.tick) % (SEASON_DAYS * TICKS_PER_DAY) !== 0) return;
  const { brought } = planted;
  planted.brought = 0;
  for (const id of planted.by) {
    const v = villagerById(world, id);
    if (!v?.alive) continue;
    const learned = v.mind.beliefs.planting[crop];
    if (learned.count === 0 || learned.told) record(v, { tick, kind: 'sawYield', crop, portions: brought });
    observe(learned, brought);
  }
}

// ── Where there is room ─────────────────────────────────────────────────────

const isWild = (type: number | undefined) => type === Cell.Grass || type === Cell.Rock || isWoodType(type);

/** Open land for all of it without a bush, and a way round it. */
function isFree({ terrain: { cells }, patches }: World, site: FieldSite | BuildingSite): boolean {
  return (
    site.cells.every((c) => isWild(cells[c])) &&
    site.round.every((c) => isWild(cells[c]) || cells[c] === Cell.Path) &&
    !patches.some((p) => p.active && site.cells.includes(p.cell))
  );
}

const fieldFits = (world: World, { places }: Village, cell: number) =>
  fieldSites(world.terrain, places.plaza).some((s) => s.cell === cell && isFree(world, s));
const nextField = (world: World, { places }: Village) =>
  fieldSites(world.terrain, places.plaza).find((s) => isFree(world, s))?.cell;

/** Whether a bush can go to a cell: grass, as far from other bushes and the plaza as wild ones are, and not where a field or a cottage could go. */
function roomForBush({ terrain, patches }: World, { places: { plaza } }: Village): (cell: number) => boolean {
  const kept = new Set(keptGround(terrain, plaza));
  const bushes = patches.filter((p) => p.active && cellDistance(terrain, p.cell, plaza) < BUSH_REACH + BUSH_APART);
  return (cell) => {
    if (terrain.cells[cell] !== Cell.Grass || kept.has(cell)) return false;
    const far = cellDistance(terrain, cell, plaza);
    if (far < BUSH_FROM_PLAZA || far > BUSH_REACH) return false;
    return !bushes.some((p) => cellDistance(terrain, p.cell, cell) < BUSH_APART);
  };
}

const bushFits = (world: World, village: Village, cell: number) => roomForBush(world, village)(cell);

const WIDE = 2 * BUSH_REACH + 1;
/** Steps from a plaza to every cell within reach, the nearest first. */
const AROUND = Array.from({ length: WIDE * WIDE }, (_, k): [number, number] => [
  (k % WIDE) - BUSH_REACH,
  Math.floor(k / WIDE) - BUSH_REACH,
]).sort(([ai, aj], [bi, bj]) => ai * ai + aj * aj - (bi * bi + bj * bj) || aj - bj || ai - bi);

/** The nearest to the plaza that people can get to. */
function nextBush(world: World, village: Village): number | undefined {
  const { terrain } = world;
  const { plaza } = village.places;
  const fits = roomForBush(world, village);
  const [i, j] = [cellI(terrain, plaza), cellJ(terrain, plaza)];
  let reachable: Uint8Array | null = null;
  for (const [east, south] of AROUND) {
    if (!inBounds(terrain, i + east, j + south)) continue;
    const cell = cellIndex(terrain, i + east, j + south);
    if (fits(cell) && (reachable ??= reachableFrom(terrain, plaza))[cell]) return cell;
  }
  return undefined;
}
