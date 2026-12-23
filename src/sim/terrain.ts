import { FIRE_SEAT_RADIUS, GRID_SIZE, PLOT_COUNT, TENT_COUNT } from './constants';
import { Cell, cellDistance, cellI, cellIndex, cellJ, cellX, cellZ, inBounds, isWalkableType } from './grid';
import { findPath, reachableFrom } from './pathfinding';
import { nextFloat, nextInt, type RngState } from './rng';
import { Region, type Building, type GravePlot, type Pitch, type Terrain } from './types';

const LAST = GRID_SIZE - 1;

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
/** Trodden ground this far round the campfire: the village square. */
const SQUARE_RADIUS = 2.3;
const GRANARY: Site = [2, 2];
const MILL: Site = [9, FARM_ROAD - 2];
/** The two fields lie south of the farm road, either side of the lane. */
const FIELDS: readonly Site[] = [
  [-6, FARM_ROAD + 1],
  [1, FARM_ROAD + 1],
];
const FIELD_WIDTH = 6;
const FIELD_DEPTH = 4;
/** One more than PLOT_COUNT, so worlds differ in which stays empty. */
const COTTAGE_SITES: readonly Site[] = [
  ...[-9, -5, -1, 3, 7].map((east): Site => [east, BACK_STREET - 2]),
  ...[-9, 5, 9].map((east): Site => [east, -2]),
  ...[-9, -5, 5].map((east): Site => [east, FARM_ROAD - 2]),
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
/** The plan's reach: columns east of the plaza, and rows north and south of it. */
const REACH = { east: 14, north: 10, south: 13 };

/**
 * Generates Riverbend's layout: a river winding north–south, one bridge, and
 * west of it the village: a square round the campfire, the settlers' tents,
 * plots for cottages along the streets, the granary's plot, and a farm of two
 * fenced fields with the mill between them and the river. Then woods and rocks,
 * and last the graveyard in a clearing, which draws nothing from the stream.
 * The plan is fixed; the seed varies the details.
 */
export function generateTerrain(rng: RngState): Terrain {
  const cells = new Uint8Array(GRID_SIZE * GRID_SIZE); // all grass
  const riverCentre = carveRiver(cells, rng);
  const bridge = buildBridge(cells, riverCentre, rng);
  const plaza = choosePlaza(riverCentre, bridge, rng);
  const at = ([east, south]: Site): number => cellIndex(cellI(plaza) + east, cellJ(plaza) + south);
  const fields = FIELDS.map((site) => ({ cell: at(site), width: FIELD_WIDTH, depth: FIELD_DEPTH }));
  for (const f of fields) fillRect(cells, cellI(f.cell), cellJ(f.cell), f.width, f.depth, Cell.Field);
  const mill = build(cells, at(MILL));
  const granary = build(cells, at(GRANARY));
  const plots = chooseSites(rng)
    .map((site) => build(cells, at(site)))
    // Nearest the plaza first: the order they are built in.
    .sort((a, b) => cellDistance(a.door, plaza) - cellDistance(b.door, plaza) || a.cell - b.cell);
  const campfire = at(FIRE);
  layStreets(cells, plaza, [mill, granary, ...plots], campfire, bridge);
  const tents = pitchTents(cells, campfire);
  const clusters = plantTrees(cells, plaza, bridge, rng);
  placeRocks(cells, rng);
  const graveyard = layGraveyard(cells, at);
  const regions = assignRegions(cells, riverCentre, plaza, mill, bridge, clusters, graveyard);
  const reachable = reachableFrom(cells, plaza);
  return {
    cells,
    regions,
    plaza,
    tents,
    plots,
    mill,
    bridge,
    fields: fields.map((f) => ({ ...f, edges: fieldEdges(cells, reachable, f) })),
    granary,
    campfire: { cell: campfire, spots: fireSpots(cells, reachable, campfire) },
    graveyard,
    woodcuts: woodcutCells(cells, reachable),
  };
}

/** Clears trees and rocks for the graveyard, with a cell of grass round it, and treads its paths. No random draws. */
function layGraveyard(cells: Uint8Array, at: (site: Site) => number): Terrain['graveyard'] {
  const [east, south] = GRAVEYARD;
  const row = (r: number, from: number, to: number) => {
    for (let c = from; c <= to; c++) {
      const cell = at([east + c, south + r]);
      if (cells[cell] === Cell.Tree || cells[cell] === Cell.Rock) cells[cell] = Cell.Grass;
    }
  };
  for (let r = -1; r <= GRAVEYARD_DEPTH; r++) row(r, -1, GRAVEYARD_WIDTH);
  for (let r = GRAVEYARD_DEPTH; south + r < BACK_STREET; r++) row(r, GRAVEYARD_WAY - east, GRAVEYARD_WAY - east);
  const lastPath = Math.min(...GRAVE_ROWS.map((g) => g.path));
  street(cells, at([GRAVEYARD_WAY, BACK_STREET]), at([GRAVEYARD_WAY, south + lastPath]));
  for (const path of new Set(GRAVE_ROWS.map((g) => g.path)))
    street(cells, at([GRAVEYARD_WAY, south + path]), at([east + GRAVEYARD_WIDTH - 1, south + path]));
  const graves: GravePlot[] = [];
  for (const { row, path } of GRAVE_ROWS) {
    for (let c = 0; c < GRAVEYARD_WIDTH; c++) {
      const cell = at([east + c, south + row]);
      cells[cell] = Cell.Grave;
      // Two graves side by side in a cell.
      for (const side of [-0.25, 0.25])
        graves.push({ x: cellX(cell) + side, z: cellZ(cell), spot: at([east + c, south + path]) });
    }
  }
  return { cell: at(GRAVEYARD), width: GRAVEYARD_WIDTH, depth: GRAVEYARD_DEPTH, graves };
}

/**
 * The plaza: near the bridge's row, and as far east as the plan fits beside the
 * river, but never so far that the village leaves the middle of the map.
 */
function choosePlaza(riverCentre: number[], bridge: number[], rng: RngState): number {
  const j = cellJ(bridge[0] ?? 0) + nextInt(rng, 3) - 1;
  const nearest = Math.min(...riverCentre.slice(j - REACH.north, j + REACH.south + 1));
  return cellIndex(Math.min(18, nearest - 1 - REACH.east), j);
}

/** Marks a 2×2 building with its door cell south of its left half. */
function build(cells: Uint8Array, cell: number): Building {
  const i = cellI(cell);
  const j = cellJ(cell);
  fillRect(cells, i, j, 2, 2, Cell.Building);
  return { cell, door: cellIndex(i, j + 2) };
}

/** PLOT_COUNT of the cottage sites, each up to a cell along its street from where the plan has it. */
function chooseSites(rng: RngState): Site[] {
  const sites = COTTAGE_SITES.slice();
  while (sites.length > PLOT_COUNT) sites.splice(nextInt(rng, sites.length), 1);
  return sites.map(([east, south]) => [east + nextInt(rng, 2), south]);
}

/** Where to sit by the fire: reachable cells close round it. */
function fireSpots(cells: Uint8Array, reachable: Uint8Array, fire: number): number[] {
  const spots: number[] = [];
  for (let c = 0; c < cells.length; c++) if (reachable[c] && cellDistance(c, fire) <= FIRE_SEAT_RADIUS) spots.push(c);
  return spots;
}

const SIDES: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** Reachable cells sharing an edge with a cell that passes `test`, in index order. */
function besideCells(cells: Uint8Array, reachable: Uint8Array, test: (i: number, j: number) => boolean): number[] {
  const result: number[] = [];
  for (let c = 0; c < cells.length; c++) {
    if (!reachable[c]) continue;
    const i = cellI(c);
    const j = cellJ(c);
    if (SIDES.some(([di, dj]) => inBounds(i + di, j + dj) && test(i + di, j + dj))) result.push(c);
  }
  return result;
}

/** Where wood can be cut: walkable cells beside a tree. */
function woodcutCells(cells: Uint8Array, reachable: Uint8Array): number[] {
  return besideCells(cells, reachable, (i, j) => cells[cellIndex(i, j)] === Cell.Tree);
}

/** Where a field is harvested: walkable cells beside it. */
function fieldEdges(
  cells: Uint8Array,
  reachable: Uint8Array,
  f: { cell: number; width: number; depth: number },
): number[] {
  const i0 = cellI(f.cell);
  const j0 = cellJ(f.cell);
  return besideCells(cells, reachable, (i, j) => i >= i0 && i < i0 + f.width && j >= j0 && j < j0 + f.depth);
}

/** A 3-cell-wide river meandering down the east half. Returns its centre column per row. */
function carveRiver(cells: Uint8Array, rng: RngState): number[] {
  const centres: number[] = [];
  let centre = 30 + nextInt(rng, 4);
  let drift = 0;
  for (let j = 0; j < GRID_SIZE; j++) {
    if (nextFloat(rng) < 0.3) drift = nextInt(rng, 3) - 1;
    if (nextFloat(rng) < 0.5) centre = clamp(centre + drift, 28, 37);
    centres.push(centre);
    for (let di = -1; di <= 1; di++) cells[cellIndex(centre + di, j)] = Cell.Water;
  }
  return centres;
}

function buildBridge(cells: Uint8Array, riverCentre: number[], rng: RngState): number[] {
  const j = 21 + nextInt(rng, 6);
  const centre = riverCentre[j] ?? 32;
  const bridge: number[] = [];
  for (let i = centre - 2; i <= centre + 2; i++) {
    const c = cellIndex(i, j);
    cells[c] = Cell.Bridge;
    bridge.push(c);
  }
  return bridge;
}

function fillRect(cells: Uint8Array, i0: number, j0: number, w: number, d: number, type: number): void {
  for (let j = j0; j < j0 + d; j++) for (let i = i0; i < i0 + w; i++) cells[cellIndex(i, j)] = type;
}

/**
 * The camp: TENT_COUNT one-cell pitches nearest the campfire, each with its
 * flap cell in front and open ground all round, so people pass between them.
 * No random draws.
 */
function pitchTents(cells: Uint8Array, campfire: number): Pitch[] {
  const candidates: number[] = [];
  for (let c = 0; c < cells.length; c++) if (cellDistance(c, campfire) <= 12) candidates.push(c);
  candidates.sort((a, b) => cellDistance(a, campfire) - cellDistance(b, campfire) || a - b);
  const tents: Pitch[] = [];
  for (const c of candidates) {
    if (tents.length >= TENT_COUNT) break;
    if (!canPitch(cells, cellI(c), cellJ(c))) continue;
    const door = cellIndex(cellI(c), cellJ(c) + 1);
    cells[c] = Cell.Building;
    tents.push({ cell: c, door });
  }
  if (tents.length < TENT_COUNT) throw new Error('No room for the camp');
  return tents;
}

/** Grass for the tent and its flap cell, and grass or paths round them. */
function canPitch(cells: Uint8Array, i: number, j: number): boolean {
  for (let dj = -1; dj <= 2; dj++) {
    for (let di = -1; di <= 1; di++) {
      if (!inBounds(i + di, j + dj)) return false;
      const type = cells[cellIndex(i + di, j + dj)] ?? Cell.Water;
      const own = di === 0 && (dj === 0 || dj === 1);
      if (own ? type !== Cell.Grass : !isWalkableType(type)) return false;
    }
  }
  return true;
}

/** Treads a route into the grass. Where it steps diagonally the corner is trodden too, so paths never touch only at a corner. */
function markPath(cells: Uint8Array, route: number[] | null): void {
  let last = -1;
  for (const c of route ?? []) {
    const corner = last >= 0 ? cellIndex(cellI(c), cellJ(last)) : c;
    for (const cell of [corner, c]) if (cells[cell] === Cell.Grass) cells[cell] = Cell.Path;
    last = c;
  }
}

/** A straight street between two cells of a row or a column. */
function street(cells: Uint8Array, from: number, to: number): void {
  const route: number[] = [];
  const across = cellJ(from) === cellJ(to) ? 1 : GRID_SIZE;
  for (let c = Math.min(from, to); c <= Math.max(from, to); c += across) route.push(c);
  markPath(cells, route);
}

/** The square, the lane, the three streets along the doors, and the road over the bridge. */
function layStreets(cells: Uint8Array, plaza: number, buildings: Building[], campfire: number, bridge: number[]): void {
  const row = (south: number) => plaza + south * GRID_SIZE;
  cells[campfire] = Cell.Building;
  for (let c = 0; c < cells.length; c++) if (cellDistance(c, campfire) <= SQUARE_RADIUS) markPath(cells, [c]);
  street(cells, row(BACK_STREET), row(FARM_ROAD + FIELD_DEPTH + 1));
  // Each door joins the lane along its own row.
  for (const { door } of buildings) street(cells, door, row(cellJ(door) - cellJ(plaza)));
  const eastEnd = bridge[bridge.length - 1] ?? plaza;
  markPath(cells, findPath(cells, plaza, bridge[0] ?? plaza));
  street(cells, eastEnd, cellIndex(LAST - 4, cellJ(eastEnd)));
}

interface Cluster {
  centre: number;
  radius: number;
}

function plantTrees(cells: Uint8Array, plaza: number, bridge: number[], rng: RngState): Cluster[] {
  const clusters: Cluster[] = [
    { centre: cellIndex(40 + nextInt(rng, 4), 7 + nextInt(rng, 5)), radius: 6 },
    { centre: cellIndex(40 + nextInt(rng, 4), 36 + nextInt(rng, 5)), radius: 6 },
    { centre: cellIndex(16 + nextInt(rng, 6), 4 + nextInt(rng, 4)), radius: 5 },
  ];
  const keepClear = (c: number): boolean => {
    if (cellDistance(c, plaza) < 5) return true;
    for (const b of bridge) if (cellDistance(c, b) < 3) return true;
    const ci = cellI(c);
    const cj = cellJ(c);
    for (let dj = -2; dj <= 2; dj++) {
      for (let di = -2; di <= 2; di++) {
        if (!inBounds(ci + di, cj + dj)) continue;
        const type = cells[cellIndex(ci + di, cj + dj)];
        const near = di * di + dj * dj;
        if ((type === Cell.Building || type === Cell.Field) && near <= 4) return true;
        if (type === Cell.Path && near <= 1) return true;
      }
    }
    return false;
  };

  for (let c = 0; c < cells.length; c++) {
    if (cells[c] !== Cell.Grass || keepClear(c)) continue;
    const i = cellI(c);
    const j = cellJ(c);
    const edge = Math.min(i, j, LAST - i, LAST - j);
    let chance = edge <= 1 ? 0.6 : edge <= 3 ? 0.3 : 0.025;
    for (const cluster of clusters)
      if (cellDistance(c, cluster.centre) <= cluster.radius) chance = Math.max(chance, 0.4);
    if (nextFloat(rng) < chance) cells[c] = Cell.Tree;
  }
  return clusters;
}

function placeRocks(cells: Uint8Array, rng: RngState): void {
  let placed = 0;
  for (let attempt = 0; attempt < 400 && placed < 12; attempt++) {
    const c = nextInt(rng, cells.length);
    if (cells[c] !== Cell.Grass) continue;
    const i = cellI(c);
    const j = cellJ(c);
    const nearWater = countNear(cells, c, 2, Cell.Water) > 0;
    const edge = Math.min(i, j, LAST - i, LAST - j) <= 3;
    if ((nearWater || edge) && countNear(cells, c, 1, Cell.Path) === 0 && countNear(cells, c, 1, Cell.Bridge) === 0) {
      cells[c] = Cell.Rock;
      placed++;
    }
  }
}

function countNear(cells: Uint8Array, c: number, radius: number, type: number): number {
  const ci = cellI(c);
  const cj = cellJ(c);
  let count = 0;
  for (let dj = -radius; dj <= radius; dj++) {
    for (let di = -radius; di <= radius; di++) {
      if (inBounds(ci + di, cj + dj) && cells[cellIndex(ci + di, cj + dj)] === type) count++;
    }
  }
  return count;
}

function assignRegions(
  cells: Uint8Array,
  riverCentre: number[],
  plaza: number,
  mill: Building,
  bridge: number[],
  clusters: Cluster[],
  graveyard: Terrain['graveyard'],
): Uint8Array {
  const regions = new Uint8Array(cells.length);
  const millCentre = cellIndex(cellI(mill.cell) + 1, cellJ(mill.cell) + 1);
  for (let c = 0; c < cells.length; c++) {
    const j = cellJ(c);
    const eastOfRiver = cellI(c) > (riverCentre[j] ?? GRID_SIZE);
    let region: number = Region.None;
    const [gi, gj] = [cellI(c) - cellI(graveyard.cell), j - cellJ(graveyard.cell)];
    if (gi >= 0 && gi < graveyard.width && gj >= 0 && gj < graveyard.depth) region = Region.Graveyard;
    else if (bridge.some((b) => cellDistance(c, b) <= 2)) region = Region.Bridge;
    else if (cells[c] === Cell.Water) region = Region.River;
    else if (cellDistance(c, millCentre) <= 3.5) region = Region.Mill;
    else if (countNear(cells, c, 2, Cell.Field) > 0) region = Region.Fields;
    else if (countNear(cells, c, 2, Cell.Water) > 0) region = Region.RiverBank;
    else if (cells[c] === Cell.Tree || countNear(cells, c, 2, Cell.Tree) >= 4) region = Region.Woods;
    else if (clusters.some((k) => cellDistance(c, k.centre) <= k.radius)) region = Region.Woods;
    else if (eastOfRiver) region = Region.EastMeadow;
    else if (cellDistance(c, plaza) <= 11) region = Region.Village;
    regions[c] = region;
  }
  return regions;
}
