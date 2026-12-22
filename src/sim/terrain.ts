import { FIRE_SEAT_RADIUS, GRID_SIZE, PLOT_COUNT, TENT_COUNT } from './constants';
import { Cell, cellDistance, cellI, cellIndex, cellJ, inBounds, isWalkableType } from './grid';
import { findPath, reachableFrom } from './pathfinding';
import { nextFloat, nextInt, type RngState } from './rng';
import { Region, type Building, type Pitch, type Terrain } from './types';

const LAST = GRID_SIZE - 1;

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * Generates Riverbend's layout: a river winding north–south east of the
 * village, one bridge, fenced fields, a mill, the settlers' tents around the
 * plaza, plots for cottages and the granary, paths, woods and rocks.
 * The composition is fixed; the seed varies the details.
 */
export function generateTerrain(rng: RngState): Terrain {
  const cells = new Uint8Array(GRID_SIZE * GRID_SIZE); // all grass
  const riverCentre = carveRiver(cells, rng);
  const bridge = buildBridge(cells, riverCentre, rng);
  const plaza = cellIndex(13 + nextInt(rng, 3), 22 + nextInt(rng, 5));
  const fields = placeFields(cells, rng);
  const mill = placeMill(cells, rng);
  const plots = placePlots(cells, plaza, rng);
  const granary = placeGranary(cells, plaza);
  const tents = pitchTents(cells, plaza);
  layPaths(cells, plaza, mill, [...plots, granary], bridge);
  const clusters = plantTrees(cells, plaza, bridge, rng);
  placeRocks(cells, rng);
  const campfire = placeCampfire(cells, plaza, [mill, granary, ...plots, ...tents]);
  const regions = assignRegions(cells, riverCentre, plaza, mill, bridge, clusters);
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
    woodcuts: woodcutCells(cells, reachable),
  };
}

/**
 * The granary's plot: the clear 2×2 footprint nearest the plaza, with its door
 * row and a one-cell gap all round. No random draws, so the rest of the layout
 * keeps its streams.
 */
function placeGranary(cells: Uint8Array, plaza: number): Building {
  let best: Building | null = null;
  let bestDistance = Infinity;
  const pi = cellI(plaza);
  const pj = cellJ(plaza);
  for (let j = pj - 8; j <= pj + 8; j++) {
    for (let i = pi - 8; i <= pi + 8; i++) {
      if (!inBounds(i, j) || !rectIsClear(cells, i, j, 2, 3, 1)) continue;
      const distance = cellDistance(cellIndex(i + 1, j + 1), plaza);
      if (distance < 3 || distance >= bestDistance) continue;
      best = { cell: cellIndex(i, j), door: cellIndex(i, j + 2) };
      bestDistance = distance;
    }
  }
  if (!best) throw new Error('No room for the granary');
  fillRect(cells, cellI(best.cell), cellJ(best.cell), 2, 2, Cell.Building);
  return best;
}

/**
 * The campfire: the cell nearest the plaza, but not on it, that can be walked
 * round on every side, so it never blocks a way. No random draws.
 */
function placeCampfire(cells: Uint8Array, plaza: number, doors: readonly { door: number }[]): number {
  const pi = cellI(plaza);
  const pj = cellJ(plaza);
  let best = -1;
  for (let j = pj - 6; j <= pj + 6; j++) {
    for (let i = pi - 6; i <= pi + 6; i++) {
      if (!inBounds(i - 1, j - 1) || !inBounds(i + 1, j + 1)) continue;
      const c = cellIndex(i, j);
      if (c === plaza || doors.some((d) => d.door === c)) continue;
      if (best >= 0 && cellDistance(c, plaza) >= cellDistance(best, plaza)) continue;
      let clear = true;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) clear &&= isWalkableType(cells[cellIndex(i + di, j + dj)] ?? Cell.Water);
      if (clear) best = c;
    }
  }
  if (best < 0) throw new Error('No room for the campfire');
  cells[best] = Cell.Building;
  return best;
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

function placeFields(cells: Uint8Array, rng: RngState): { cell: number; width: number; depth: number }[] {
  const i0 = 4 + nextInt(rng, 3);
  const j0 = 32 + nextInt(rng, 3);
  const fields = [
    { i: i0, j: j0, w: 6, d: 4 },
    { i: i0 + 8, j: j0 - 1 + nextInt(rng, 3), w: 6, d: 4 },
  ];
  for (const f of fields) fillRect(cells, f.i, f.j, f.w, f.d, Cell.Field);
  return fields.map((f) => ({ cell: cellIndex(f.i, f.j), width: f.w, depth: f.d }));
}

function placeMill(cells: Uint8Array, rng: RngState): Building {
  const i = 6 + nextInt(rng, 4);
  const j = 7 + nextInt(rng, 4);
  fillRect(cells, i, j, 2, 2, Cell.Building);
  return { cell: cellIndex(i, j), door: cellIndex(i, j + 2) };
}

/** Is every cell in the rectangle, grown by `margin`, plain grass? */
function rectIsClear(cells: Uint8Array, i0: number, j0: number, w: number, d: number, margin: number): boolean {
  for (let j = j0 - margin; j < j0 + d + margin; j++) {
    for (let i = i0 - margin; i < i0 + w + margin; i++) {
      if (!inBounds(i, j) || cells[cellIndex(i, j)] !== Cell.Grass) return false;
    }
  }
  return true;
}

/** Cottage plots: 2×2 footprints 4–10 cells from the plaza. */
function placePlots(cells: Uint8Array, plaza: number, rng: RngState): Building[] {
  const pi = cellI(plaza);
  const pj = cellJ(plaza);
  const cottages: Building[] = [];
  for (let attempt = 0; attempt < 600 && cottages.length < PLOT_COUNT; attempt++) {
    const i = pi + nextInt(rng, 21) - 10;
    const j = pj + nextInt(rng, 21) - 10;
    const distance = cellDistance(cellIndex(i + 1, j + 1), plaza);
    if (distance < 4 || distance > 10) continue;
    // 2×2 footprint plus its door row, with a one-cell gap all round.
    if (!rectIsClear(cells, i, j, 2, 3, 1)) continue;
    fillRect(cells, i, j, 2, 2, Cell.Building);
    cottages.push({ cell: cellIndex(i, j), door: cellIndex(i, j + 2) });
  }
  // Nearest the plaza first.
  return cottages.sort((a, b) => cellDistance(a.door, plaza) - cellDistance(b.door, plaza) || a.cell - b.cell);
}

/**
 * The camp: TENT_COUNT one-cell pitches nearest the plaza (but not on it),
 * each with its flap cell in front and clear grass all round, so paths pass
 * between them. No random draws.
 */
function pitchTents(cells: Uint8Array, plaza: number): Pitch[] {
  const pi = cellI(plaza);
  const pj = cellJ(plaza);
  const candidates: number[] = [];
  for (let j = pj - 9; j <= pj + 9; j++) {
    for (let i = pi - 9; i <= pi + 9; i++) {
      if (inBounds(i, j) && cellDistance(cellIndex(i, j), plaza) >= 2) candidates.push(cellIndex(i, j));
    }
  }
  candidates.sort((a, b) => cellDistance(a, plaza) - cellDistance(b, plaza) || a - b);
  const tents: Pitch[] = [];
  for (const c of candidates) {
    if (tents.length >= TENT_COUNT) break;
    const i = cellI(c);
    const j = cellJ(c);
    if (!rectIsClear(cells, i, j, 1, 2, 1)) continue;
    cells[c] = Cell.Building;
    tents.push({ cell: c, door: cellIndex(i, j + 1) });
  }
  if (tents.length < TENT_COUNT) throw new Error('No room for the camp');
  return tents;
}

function markPath(cells: Uint8Array, route: number[] | null): void {
  for (const c of route ?? []) if (cells[c] === Cell.Grass) cells[c] = Cell.Path;
}

function layPaths(cells: Uint8Array, plaza: number, mill: Building, cottages: Building[], bridge: number[]): void {
  const westEnd = bridge[0] ?? plaza;
  const eastEnd = bridge[bridge.length - 1] ?? plaza;
  if (cells[plaza] === Cell.Grass) cells[plaza] = Cell.Path;
  markPath(cells, findPath(cells, plaza, westEnd));
  markPath(cells, findPath(cells, plaza, mill.door));
  const eastTarget = cellIndex(LAST - 4, cellJ(eastEnd) - 3);
  markPath(cells, findPath(cells, eastEnd, eastTarget));
  for (const cottage of cottages) markPath(cells, findPath(cells, plaza, cottage.door));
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
): Uint8Array {
  const regions = new Uint8Array(cells.length);
  const millCentre = cellIndex(cellI(mill.cell) + 1, cellJ(mill.cell) + 1);
  for (let c = 0; c < cells.length; c++) {
    const j = cellJ(c);
    const eastOfRiver = cellI(c) > (riverCentre[j] ?? GRID_SIZE);
    let region: number = Region.None;
    if (bridge.some((b) => cellDistance(c, b) <= 2)) region = Region.Bridge;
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
