import { FIRE_SEAT_RADIUS, PART_SIZE, PLOT_COUNT, TENT_COUNT } from './constants';
import {
  Cell,
  cellAt,
  cellDistance,
  cellI,
  cellIndex,
  cellJ,
  cellX,
  cellZ,
  type GridMap,
  inBounds,
  isWalkableType,
  isWoodType,
  type Land,
} from './grid';
import { findPath, reachableFrom } from './pathfinding';
import { nextFloat, nextInt, type RngState } from './rng';
import { Region, type Building, type GravePlot, type Pitch, type Terrain, type VillagePlaces } from './types';

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** Where a building's footprint starts, in cells east and south of the plaza. Doors open south, onto a street. */
type Site = readonly [east: number, south: number];

/**
 * The village's plan, in cells from the plaza, where its two main ways cross:
 * the main street, east to the bridge, and the lane, from the cottages in the
 * north past the granary to the farm in the south.
 */
const BACK_STREET = -7;
const FARM_ROAD = 7;
const FIRE: Site = [-2, -2];
/** Open ground this far round the campfire, where neither tents nor houses go: the village square. */
const SQUARE_RADIUS = 2.3;
/** The plan's roads keep to streets and bridges, as if a cell of them took only this much of the time. */
const ROAD_COST = 0.6;
const GRANARY: Site = [2, 2];
const MILL: Site = [9, FARM_ROAD - 2];
/** The two fields lie south of the farm road, either side of the lane. */
const FIELDS: readonly Site[] = [
  [-6, FARM_ROAD + 1],
  [1, FARM_ROAD + 1],
];
/** Where villagers can clear more, in this order. */
const MORE_FIELDS: readonly Site[] = [
  [-6, FARM_ROAD + 6],
  [1, FARM_ROAD + 6],
  [-13, FARM_ROAD + 1],
  [8, FARM_ROAD + 1],
  [-13, FARM_ROAD + 6],
  [8, FARM_ROAD + 6],
];
export const FIELD_WIDTH = 6;
export const FIELD_DEPTH = 4;
/** One more than PLOT_COUNT, so worlds differ in which stays empty. */
const COTTAGE_SITES: readonly Site[] = [
  ...[-9, -5, -1, 3, 7].map((east): Site => [east, BACK_STREET - 2]),
  ...[-9, 5, 9].map((east): Site => [east, -2]),
  ...[-9, -5, 5].map((east): Site => [east, FARM_ROAD - 2]),
];
/** Where more of them can stand once those are built, in this order: along the same streets, then beside the graveyard. */
const MORE_COTTAGES: readonly Site[] = [
  [-13, -2],
  [-9, 2],
  [9, 2],
  [-13, BACK_STREET - 2],
  [11, BACK_STREET - 2],
  [-13, FARM_ROAD - 2],
  [-13, 2],
  ...[-6, -10, -14, 8, 12].map((east): Site => [east, BACK_STREET - 8]),
];
/**
 * The graveyard, behind the cottages in the north: rows of graves on both sides
 * of two paths, which branch off a way that goes up from the back street.
 */
const GRAVEYARD: Site = [-1, BACK_STREET - 9];
const GRAVEYARD_WIDTH = 7;
const GRAVEYARD_DEPTH = 6;
const GRAVEYARD_WAY = -2;
/** Its rows of graves in the order they are used, each with the row of the path it is dug from. */
const GRAVE_ROWS = [
  { row: 3, path: 4 },
  { row: 5, path: 4 },
  { row: 2, path: 1 },
  { row: 0, path: 1 },
] as const;
/** Buildings that come later stand at most this far from the plaza, in cells. */
const BUILDINGS_REACH = 17;
/** The plan's reach: columns east of the plaza, and rows north and south of it. */
const REACH = { east: 14, north: 10, south: 13 };

/**
 * A part of the land: PART_SIZE cells each way from its north-west corner, with
 * a stretch of river (its centre column by row of the map), a bridge, and open
 * ground west of it, with a village round `site` or room for one.
 */
interface Part {
  i: number;
  j: number;
  river: number[];
  bridge: number[];
  site: number;
}

/** Which part of its map a cell is in, counted along the rows from the north-west. */
export function partOf(map: GridMap, cell: number): number {
  const across = map.size / PART_SIZE;
  return Math.floor(cellJ(map, cell) / PART_SIZE) * across + Math.floor(cellI(map, cell) / PART_SIZE);
}

/**
 * Generates the land: a square of `across` × `across` parts, each with its own
 * stretch of a river winding north–south, a bridge, woods and rocks, and an old
 * road over the bridges from part to part. In each of the parts `homes` is a village,
 * west of the river: a square round the campfire, the settlers' tents, plots for
 * cottages along the streets, the granary's plot, and a farm of two fenced
 * fields with the mill between them and the river. Last comes the graveyard in a
 * clearing, which draws nothing from the stream. The plan is fixed; the seed
 * varies the details.
 */
export function generateTerrain(
  rng: RngState,
  { across = 1, homes = [0] } = {},
): { terrain: Terrain; places: VillagePlaces[] } {
  const size = across * PART_SIZE;
  const cells = new Uint8Array(size * size); // all grass
  const land: Land = { size, cells };
  const rivers = Array.from({ length: across }, (_, column) => carveRiver(land, column * PART_SIZE, rng));
  const parts = Array.from({ length: across * across }, (_, k): Part => {
    const i = (k % across) * PART_SIZE;
    const j = Math.floor(k / across) * PART_SIZE;
    const river = rivers[k % across]!;
    const bridge = buildBridge(land, j, river, rng);
    return { i, j, river, bridge, site: chooseSite(land, i, river, bridge, rng) };
  });
  const plans = homes.map((home) => {
    const plaza = parts[home]!.site;
    const at = from(land, plaza);
    const fields = FIELDS.map((site) => ({ cell: at(site), width: FIELD_WIDTH, depth: FIELD_DEPTH, edges: [] }));
    for (const f of fields) fillRect(land, cellI(land, f.cell), cellJ(land, f.cell), f.width, f.depth, Cell.Field);
    const mill = build(land, at(MILL));
    const granary = build(land, at(GRANARY));
    const plots = chooseSites(rng)
      .map((site) => build(land, at(site)))
      // Nearest the plaza first: the order they are built in.
      .sort((a, b) => cellDistance(land, a.door, plaza) - cellDistance(land, b.door, plaza) || a.cell - b.cell);
    const campfire = { cell: at(FIRE), spots: [] };
    layStreets(land, plaza, [mill, granary, ...plots], campfire.cell, FARM_ROAD + FIELD_DEPTH + 1);
    return { plaza, plots, mill, fields, granary, campfire };
  });
  layRoads(land, parts);
  const tents = plans.map((p) => pitchTents(land, p.campfire.cell));
  const clusters = plantTrees(land, parts, rng);
  placeRocks(land, parts.length, rng);
  const places = plans.map((p, k): VillagePlaces => ({
    ...p,
    tents: tents[k]!,
    graveyard: layGraveyard(land, from(land, p.plaza)),
  }));
  const regions = assignRegions(land, parts, homes, places, clusters);
  const terrain: Terrain = {
    size,
    cells,
    regions,
    bridge: parts[homes[0]!]!.bridge,
    wilds: parts.filter((_, k) => k !== homes[0]).map((p) => ({ site: p.site, bridge: p.bridge })),
    woodcuts: [],
    undergrowth: [],
  };
  findSpots(terrain, places, reachableFrom(land, places[0]!.plaza));
  return { terrain, places };
}

const from =
  (land: Land, plaza: number) =>
  ([east, south]: Site): number =>
    cellIndex(land, cellI(land, plaza) + east, cellJ(land, plaza) + south);

/**
 * Marks out a village round `plaza`, where wild land has room for one: the plan above without the farm, and no tents yet.
 * It changes `land`. Trees and rocks make way as far as the first village has none. `fits` says what a cell can become:
 * a plot or a grave that has no room is left out. No random draws.
 */
export function markOut(land: Land, plaza: number, fits: (cell: number, type: number) => boolean): VillagePlaces {
  const { cells, size } = land;
  const wild = cells.slice();
  const at = from(land, plaza);
  const clearing: number[] = [];
  for (let south = GRAVEYARD[1] - 1; south <= FARM_ROAD + 2; south++)
    for (let east = -12; east <= 12; east++) clearing.push(at([east, south]));
  const stands = (c: number) => isWoodType(wild[c]) || wild[c] === Cell.Rock;
  for (const c of clearing) if (stands(c)) cells[c] = Cell.Grass;

  const plots: Building[] = [];
  for (const [east, south] of COTTAGE_SITES) {
    const cell = [0, 1]
      .map((along) => at([east + along, south]))
      .find(
        (c) => [c, c + 1, c + size, c + size + 1].every((k) => fits(k, Cell.Building)) && fits(c + 2 * size, Cell.Path),
      );
    if (cell !== undefined && plots.length < PLOT_COUNT) plots.push(build(land, cell));
  }
  plots.sort((a, b) => cellDistance(land, a.door, plaza) - cellDistance(land, b.door, plaza) || a.cell - b.cell);
  const campfire = at(FIRE);
  layStreets(land, plaza, plots, campfire, FARM_ROAD);
  for (const c of clearing) if (stands(c) && cells[c] === Cell.Grass && !crowds(land, c)) cells[c] = wild[c]!;
  const graveyard = layGraveyard(land, at);
  // A bush stays where it is. Paths there are only where people have trodden them.
  for (let c = 0; c < cells.length; c++) {
    if (cells[c] !== wild[c] && !fits(c, cells[c]!)) cells[c] = wild[c]!;
    if (cells[c] === Cell.Path && wild[c] !== Cell.Path) cells[c] = Cell.Grass;
  }
  const graves = graveyard.graves.filter(({ x, z }) => cells[cellAt(land, x, z)] === Cell.Grave);
  return {
    plaza,
    tents: [],
    plots,
    mill: null,
    fields: [],
    granary: null,
    campfire: { cell: campfire, spots: [] },
    graveyard: { ...graveyard, graves },
  };
}

export interface FieldSite {
  cell: number;
  width: number;
  depth: number;
  /** It is one of the plan's places: a path there is no hindrance. */
  planned: boolean;
  /** The cells of the field, and those round it. */
  cells: number[];
  round: number[];
}

/** Where a village can have fields, those of the plan first. */
export function fieldSites(land: Land, plaza: number): FieldSite[] {
  const [width, depth] = [FIELD_WIDTH, FIELD_DEPTH];
  return [...FIELDS, ...MORE_FIELDS].flatMap(([east, south]) => {
    const [i, j] = [cellI(land, plaza) + east, cellJ(land, plaza) + south];
    const all = within(land, i - 1, j - 1, width + 2, depth + 2);
    if (all.length < (width + 2) * (depth + 2)) return [];
    const inside = (c: number) =>
      cellI(land, c) >= i && cellI(land, c) < i + width && cellJ(land, c) >= j && cellJ(land, c) < j + depth;
    return [
      {
        planned: true,
        cell: cellIndex(land, i, j),
        width,
        depth,
        cells: all.filter(inside),
        round: all.filter((c) => !inside(c)),
      },
    ];
  });
}

/** Where a building may go up: its cells, and those round it, its door among them. */
export interface BuildingSite extends Building {
  planned: boolean;
  cells: number[];
  round: number[];
}

/** Where a village can have its granary, or more cottages: the plan's places first, and then the nearest to the plaza. No random draws. */
export function* buildingSites(land: Land, plaza: number, kind: 'granary' | 'cottage'): Generator<BuildingSite> {
  const near: number[] = [];
  for (let c = 0; c < land.cells.length; c++) if (cellDistance(land, c, plaza) <= BUILDINGS_REACH) near.push(c);
  near.sort((a, b) => cellDistance(land, a, plaza) - cellDistance(land, b, plaza) || a - b);
  const at = from(land, plaza);
  const plan = (kind === 'granary' ? [GRANARY] : MORE_COTTAGES).map(at);
  for (const [k, cell] of [...plan, ...near].entries()) {
    const cells = footprint(land, cell);
    const round = within(land, cellI(land, cell) - 1, cellJ(land, cell) - 1, 4, 4).filter((c) => !cells.includes(c));
    const planned = k < plan.length;
    if (!planned && round.some((c) => cellDistance(land, c, at(FIRE)) <= SQUARE_RADIUS)) continue;
    if (round.length === 12) yield { cell, door: cell + 2 * land.size, planned, cells, round };
  }
}

const footprint = ({ size }: Land, cell: number) => [cell, cell + 1, cell + size, cell + size + 1];

/** Ground a village keeps for its fields and cottages, those yet to come among them, and before doors and graves: nobody plants a bush there. */
export function keptGround(land: Land, { plaza, mill, granary, plots, tents, graveyard }: VillagePlaces): number[] {
  return [
    ...[mill, granary, ...plots, ...tents].flatMap((b) => (b ? [b.door] : [])),
    ...graveyard.graves.map((g) => g.spot),
    ...fieldSites(land, plaza).flatMap((s) => s.cells),
    ...MORE_COTTAGES.map(from(land, plaza)).flatMap((cell) => [...footprint(land, cell), cell + 2 * land.size]),
  ];
}

/** Works out where wood is cut, where branches and herbs are, and in each village where the fields are harvested and people sit by the fire: again whenever the land has changed (land.ts). */
export function findSpots(terrain: Terrain, villages: readonly VillagePlaces[], reachable: Uint8Array): void {
  for (const { fields, campfire } of villages) {
    for (const f of fields) f.edges = fieldEdges(terrain, reachable, f);
    campfire.spots = fireSpots(terrain, reachable, campfire.cell);
  }
  const { cells } = terrain;
  terrain.woodcuts = besideCells(terrain, reachable, (c) => cells[c] === Cell.Tree);
  terrain.undergrowth = besideCells(terrain, reachable, (c) => isWoodType(cells[c]));
}

/** Clears trees and rocks for the graveyard, with a cell of grass round it, and treads its paths. No random draws. */
function layGraveyard(land: Land, at: (site: Site) => number): VillagePlaces['graveyard'] {
  const { cells } = land;
  const [east, south] = GRAVEYARD;
  const row = (r: number, from: number, to: number) => {
    for (let c = from; c <= to; c++) {
      const cell = at([east + c, south + r]);
      if (isWoodType(cells[cell]) || cells[cell] === Cell.Rock) cells[cell] = Cell.Grass;
    }
  };
  for (let r = -1; r <= GRAVEYARD_DEPTH; r++) row(r, -1, GRAVEYARD_WIDTH);
  for (let r = GRAVEYARD_DEPTH; south + r < BACK_STREET; r++) row(r, GRAVEYARD_WAY - east, GRAVEYARD_WAY - east);
  const lastPath = Math.min(...GRAVE_ROWS.map((g) => g.path));
  street(land, at([GRAVEYARD_WAY, BACK_STREET]), at([GRAVEYARD_WAY, south + lastPath]));
  for (const path of new Set(GRAVE_ROWS.map((g) => g.path)))
    street(land, at([GRAVEYARD_WAY, south + path]), at([east + GRAVEYARD_WIDTH - 1, south + path]));
  const graves: GravePlot[] = [];
  for (const { row, path } of GRAVE_ROWS) {
    for (let c = 0; c < GRAVEYARD_WIDTH; c++) {
      const cell = at([east + c, south + row]);
      cells[cell] = Cell.Grave;
      // Two graves side by side in a cell.
      for (const side of [-0.25, 0.25])
        graves.push({ x: cellX(land, cell) + side, z: cellZ(land, cell), spot: at([east + c, south + path]) });
    }
  }
  return { cell: at(GRAVEYARD), width: GRAVEYARD_WIDTH, depth: GRAVEYARD_DEPTH, graves };
}

/**
 * Where a part's village has its plaza, or would have it: near the bridge's row,
 * and as far east as the plan fits beside the river, but never so far that the
 * village leaves the middle of the part, which begins at column `i0`.
 */
function chooseSite(land: Land, i0: number, river: number[], bridge: number[], rng: RngState): number {
  const j = cellJ(land, bridge[0] ?? 0) + nextInt(rng, 3) - 1;
  const nearest = Math.min(...river.slice(j - REACH.north, j + REACH.south + 1));
  return cellIndex(land, Math.min(i0 + 18, nearest - 1 - REACH.east), j);
}

/** Marks a 2×2 building with its door cell south of its left half. */
function build(land: Land, cell: number): Building {
  const i = cellI(land, cell);
  const j = cellJ(land, cell);
  fillRect(land, i, j, 2, 2, Cell.Building);
  return { cell, door: cellIndex(land, i, j + 2) };
}

/** PLOT_COUNT of the cottage sites, each up to a cell along its street from where the plan has it. */
function chooseSites(rng: RngState): Site[] {
  const sites = COTTAGE_SITES.slice();
  while (sites.length > PLOT_COUNT) sites.splice(nextInt(rng, sites.length), 1);
  return sites.map(([east, south]) => [east + nextInt(rng, 2), south]);
}

/** Where to sit by the fire: reachable cells close round it. */
function fireSpots(land: Land, reachable: Uint8Array, fire: number): number[] {
  const r = Math.ceil(FIRE_SEAT_RADIUS);
  return within(land, cellI(land, fire) - r, cellJ(land, fire) - r, 2 * r + 1, 2 * r + 1).filter(
    (c) => reachable[c] && cellDistance(land, c, fire) <= FIRE_SEAT_RADIUS,
  );
}

/** The cells of a rectangle that are on the map, in index order. */
function within(land: Land, i0: number, j0: number, width: number, depth: number): number[] {
  const cells: number[] = [];
  for (let j = j0; j < j0 + depth; j++)
    for (let i = i0; i < i0 + width; i++) if (inBounds(land, i, j)) cells.push(cellIndex(land, i, j));
  return cells;
}

/** Reachable cells sharing an edge with a cell that passes `test`, in index order. */
function besideCells({ size }: Land, reachable: Uint8Array, test: (cell: number) => boolean): number[] {
  const result: number[] = [];
  const count = reachable.length;
  for (let c = 0; c < count; c++) {
    if (!reachable[c]) continue;
    const i = c % size;
    if (
      (i + 1 < size && test(c + 1)) ||
      (i > 0 && test(c - 1)) ||
      (c + size < count && test(c + size)) ||
      (c >= size && test(c - size))
    )
      result.push(c);
  }
  return result;
}

/** Where a field is harvested: walkable cells beside it. */
function fieldEdges(land: Land, reachable: Uint8Array, f: { cell: number; width: number; depth: number }): number[] {
  const i0 = cellI(land, f.cell);
  const j0 = cellJ(land, f.cell);
  return within(land, i0 - 1, j0 - 1, f.width + 2, f.depth + 2).filter((c) => {
    const i = cellI(land, c);
    const j = cellJ(land, c);
    // In the field's rows or its columns, but not both: a cell at a corner only touches it.
    return reachable[c] && (i >= i0 && i < i0 + f.width) !== (j >= j0 && j < j0 + f.depth);
  });
}

/** A 3-cell-wide river meandering down the east half of the parts that begin at column `i0`. Returns its centre column per row. */
function carveRiver(land: Land, i0: number, rng: RngState): number[] {
  const centres: number[] = [];
  let centre = i0 + 30 + nextInt(rng, 4);
  let drift = 0;
  for (let j = 0; j < land.size; j++) {
    if (nextFloat(rng) < 0.3) drift = nextInt(rng, 3) - 1;
    if (nextFloat(rng) < 0.5) centre = clamp(centre + drift, i0 + 28, i0 + 37);
    centres.push(centre);
    for (let di = -1; di <= 1; di++) land.cells[cellIndex(land, centre + di, j)] = Cell.Water;
  }
  return centres;
}

/** The bridge of a part that begins at row `j0`. */
function buildBridge(land: Land, j0: number, river: number[], rng: RngState): number[] {
  const j = j0 + 21 + nextInt(rng, 6);
  const centre = river[j]!;
  const bridge: number[] = [];
  for (let i = centre - 2; i <= centre + 2; i++) {
    const c = cellIndex(land, i, j);
    land.cells[c] = Cell.Bridge;
    bridge.push(c);
  }
  return bridge;
}

function fillRect(land: Land, i0: number, j0: number, w: number, d: number, type: number): void {
  for (let j = j0; j < j0 + d; j++) for (let i = i0; i < i0 + w; i++) land.cells[cellIndex(land, i, j)] = type;
}

/**
 * Where a tent can stand, nearest the campfire first: one cell, with its flap
 * cell in front and open ground all round, so people pass between them. Each is
 * looked at when it is asked for, so a tent pitched meanwhile counts. No random draws.
 */
export function* pitches(land: Land, campfire: number): Generator<Pitch> {
  const candidates: number[] = [];
  for (let c = 0; c < land.cells.length; c++) {
    const far = cellDistance(land, c, campfire);
    if (far > SQUARE_RADIUS && far <= 12) candidates.push(c);
  }
  candidates.sort((a, b) => cellDistance(land, a, campfire) - cellDistance(land, b, campfire) || a - b);
  for (const cell of candidates)
    if (canPitch(land, cellI(land, cell), cellJ(land, cell))) yield { cell, door: cell + land.size };
}

/** The camp of the first settlers: TENT_COUNT tents. */
function pitchTents(land: Land, campfire: number): Pitch[] {
  const tents: Pitch[] = [];
  for (const tent of pitches(land, campfire)) {
    land.cells[tent.cell] = Cell.Building;
    tents.push(tent);
    if (tents.length >= TENT_COUNT) break;
  }
  if (tents.length < TENT_COUNT) throw new Error('No room for the camp');
  return tents;
}

/** Grass for the tent and its flap cell, and grass or paths round them. */
function canPitch(land: Land, i: number, j: number): boolean {
  for (let dj = -1; dj <= 2; dj++) {
    for (let di = -1; di <= 1; di++) {
      if (!inBounds(land, i + di, j + dj)) return false;
      const type = land.cells[cellIndex(land, i + di, j + dj)] ?? Cell.Water;
      const own = di === 0 && (dj === 0 || dj === 1);
      if (own ? type !== Cell.Grass : !isWalkableType(type)) return false;
    }
  }
  return true;
}

/** Draws a route into the grass, the corner of each diagonal step too. */
function markPath(land: Land, route: number[] | null): void {
  const { cells } = land;
  route?.forEach((c, k) => {
    const corner = k === 0 ? c : cellIndex(land, cellI(land, c), cellJ(land, route[k - 1]!));
    for (const x of [corner, c]) if (cells[x] === Cell.Grass) cells[x] = Cell.Path;
  });
}

/** The plan's streets keep trees and bushes off. Once those stand, the streets are grass: people tread their own paths (paths.ts). */
export function leaveUntrodden(cells: Uint8Array): void {
  cells.forEach((type, c) => {
    if (type === Cell.Path) cells[c] = Cell.Grass;
  });
}

/** A straight street between two cells of a row or a column. */
function street(land: Land, from: number, to: number): void {
  const route: number[] = [];
  const across = cellJ(land, from) === cellJ(land, to) ? 1 : land.size;
  for (let c = Math.min(from, to); c <= Math.max(from, to); c += across) route.push(c);
  markPath(land, route);
}

/** The square, the lane down to the row `south`, and the streets along the doors. */
function layStreets(land: Land, plaza: number, buildings: Building[], campfire: number, south: number): void {
  const { cells, size } = land;
  const row = (south: number) => plaza + south * size;
  cells[campfire] = Cell.Building;
  for (let c = 0; c < cells.length; c++) if (cellDistance(land, c, campfire) <= SQUARE_RADIUS) markPath(land, [c]);
  street(land, row(BACK_STREET), row(south));
  // Each door joins the lane along its own row.
  for (const { door } of buildings) street(land, door, row(cellJ(land, door) - cellJ(land, plaza)));
}

/** The road over each part's bridge, and on to the part east of it or nearly to the end of the map. */
function layRoads(land: Land, parts: Part[]): void {
  parts.forEach(({ i, site, bridge }, k) => {
    markPath(land, findPath(land, site, bridge[0]!, ROAD_COST));
    const eastEnd = bridge[bridge.length - 1]!;
    if (i + PART_SIZE < land.size) markPath(land, findPath(land, eastEnd, parts[k + 1]!.site, ROAD_COST));
    else street(land, eastEnd, cellIndex(land, land.size - 5, cellJ(land, eastEnd)));
  });
}

interface Cluster {
  centre: number;
  radius: number;
}

/** A tree or a rock here would stand too close to a building, a field or a path. */
function crowds(land: Land, c: number): boolean {
  const ci = cellI(land, c);
  const cj = cellJ(land, c);
  for (let dj = -2; dj <= 2; dj++) {
    for (let di = -2; di <= 2; di++) {
      if (!inBounds(land, ci + di, cj + dj)) continue;
      const type = land.cells[cellIndex(land, ci + di, cj + dj)];
      const near = di * di + dj * dj;
      if ((type === Cell.Building || type === Cell.Field) && near <= 4) return true;
      if (type === Cell.Path && near <= 1) return true;
    }
  }
  return false;
}

/** Three woods in each part, trees along the edge of the map, and a few in between. */
function plantTrees(land: Land, parts: Part[], rng: RngState): Cluster[] {
  const { cells } = land;
  const last = land.size - 1;
  const clusters = parts.flatMap(({ i, j }): Cluster[] => [
    { centre: cellIndex(land, i + 40 + nextInt(rng, 4), j + 7 + nextInt(rng, 5)), radius: 6 },
    { centre: cellIndex(land, i + 40 + nextInt(rng, 4), j + 36 + nextInt(rng, 5)), radius: 6 },
    { centre: cellIndex(land, i + 16 + nextInt(rng, 6), j + 4 + nextInt(rng, 4)), radius: 5 },
  ]);
  const keepClear = (c: number): boolean => {
    for (const { site, bridge } of parts) {
      if (cellDistance(land, c, site) < 5) return true;
      for (const b of bridge) if (cellDistance(land, c, b) < 3) return true;
    }
    return crowds(land, c);
  };

  for (let c = 0; c < cells.length; c++) {
    if (cells[c] !== Cell.Grass || keepClear(c)) continue;
    const i = cellI(land, c);
    const j = cellJ(land, c);
    const edge = Math.min(i, j, last - i, last - j);
    let chance = edge <= 1 ? 0.6 : edge <= 3 ? 0.3 : 0.025;
    for (const cluster of clusters)
      if (cellDistance(land, c, cluster.centre) <= cluster.radius) chance = Math.max(chance, 0.4);
    if (nextFloat(rng) < chance) cells[c] = Cell.Tree;
  }
  return clusters;
}

/** Twelve rocks for each part, by the water or near the edge of the map. */
function placeRocks(land: Land, parts: number, rng: RngState): void {
  const { cells } = land;
  const last = land.size - 1;
  let placed = 0;
  for (let attempt = 0; attempt < 400 * parts && placed < 12 * parts; attempt++) {
    const c = nextInt(rng, cells.length);
    if (cells[c] !== Cell.Grass) continue;
    const i = cellI(land, c);
    const j = cellJ(land, c);
    const nearWater = countNear(land, c, 2, Cell.Water) > 0;
    const edge = Math.min(i, j, last - i, last - j) <= 3;
    if ((nearWater || edge) && countNear(land, c, 1, Cell.Path) === 0 && countNear(land, c, 1, Cell.Bridge) === 0) {
      cells[c] = Cell.Rock;
      placed++;
    }
  }
}

function countNear(land: Land, c: number, radius: number, type: number): number {
  const ci = cellI(land, c);
  const cj = cellJ(land, c);
  let count = 0;
  for (let dj = -radius; dj <= radius; dj++) {
    for (let di = -radius; di <= radius; di++) {
      if (inBounds(land, ci + di, cj + dj) && land.cells[cellIndex(land, ci + di, cj + dj)] === type) count++;
    }
  }
  return count;
}

function assignRegions(
  land: Land,
  parts: Part[],
  homes: number[],
  villages: VillagePlaces[],
  clusters: Cluster[],
): Uint8Array {
  const { cells } = land;
  const regions = new Uint8Array(cells.length);
  const [bridges, oldBridges] = [true, false].map((lived) =>
    parts.flatMap((p, k) => (homes.includes(k) === lived ? p.bridge : [])),
  ) as [number[], number[]];
  const mills = villages.map(({ mill }) => mill!.cell + 1 + land.size);
  const inGraveyard = (i: number, j: number) =>
    villages.some(({ graveyard: g }) => {
      const [gi, gj] = [i - cellI(land, g.cell), j - cellJ(land, g.cell)];
      return gi >= 0 && gi < g.width && gj >= 0 && gj < g.depth;
    });
  for (let c = 0; c < cells.length; c++) {
    const i = cellI(land, c);
    const j = cellJ(land, c);
    const part = partOf(land, c);
    let region: number = Region.None;
    if (inGraveyard(i, j)) region = Region.Graveyard;
    else if (bridges.some((b) => cellDistance(land, c, b) <= 2)) region = Region.Bridge;
    else if (oldBridges.some((b) => cellDistance(land, c, b) <= 2)) region = Region.OldBridge;
    else if (cells[c] === Cell.Water) region = Region.River;
    else if (mills.some((m) => cellDistance(land, c, m) <= 3.5)) region = Region.Mill;
    else if (countNear(land, c, 2, Cell.Field) > 0) region = Region.Fields;
    else if (countNear(land, c, 2, Cell.Water) > 0) region = Region.RiverBank;
    else if (cells[c] === Cell.Tree || countNear(land, c, 2, Cell.Tree) >= 4) region = Region.Woods;
    else if (clusters.some((k) => cellDistance(land, c, k.centre) <= k.radius)) region = Region.Woods;
    else if (!homes.includes(part)) region = Region.FarMeadow;
    else if (i > parts[part]!.river[j]!) region = Region.EastMeadow;
    else if (cellDistance(land, c, parts[part]!.site) <= 11) region = Region.Village;
    regions[c] = region;
  }
  return regions;
}
