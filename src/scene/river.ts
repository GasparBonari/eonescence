import { Cell, PART_SIZE, cellIndex, nextFloat, type RngState, type Terrain } from '../sim';
import { decorRng } from './util';

/** How far the land and the river go on beyond the map, in cells. */
export const OUTER = 200;
/** Height of the water when it isn't sinking in a drought. */
export const SURFACE_Y = -0.12;
/** Depth of the bed below the surface, reached this far from the bank. */
export const BED_DEPTH = 0.38;
const SHELF = 1;
/** Distance over which the bank rises from the water to the ground. */
const BANK = 0.7;

/** The curve is smoothed this many times, but never moves further than this from the middle of the river's cells. */
const SMOOTHING_PASSES = 40;
const MAX_SHIFT = 0.32;
/** The river is a little under three cells wide, more or less along the way. */
const HALF_WIDTH = 1.38;
const WIDTH_VARIES = 0.05;

/** One river from north to south, all through the map and beyond. */
export interface River {
  /** x of the middle of the river at a z. */
  centre(z: number): number;
  halfWidth(z: number): number;
  /** Distance to the nearest bank in cells: negative in the river, positive on land. */
  distance(x: number, z: number): number;
}

/** A land's rivers, west to east. */
export interface Rivers {
  courses: River[];
  /** Distance to the nearest bank of any of them. */
  distance(x: number, z: number): number;
}

const known = new WeakMap<Terrain, Rivers>();

/**
 * The rivers as they are drawn: smooth curves through the simulation's river
 * cells, going on beyond the map. Drawing only: where villagers can walk is
 * decided by the cells, and the curves keep off those (river.test.ts).
 */
export function riversOf(terrain: Terrain, seed: string): Rivers {
  const drawn = known.get(terrain);
  if (drawn) return drawn;
  const rng = decorRng(seed, 'river');
  const courses = Array.from({ length: terrain.size / PART_SIZE }, (_, k) => course(terrain, k * PART_SIZE, rng));
  const rivers = { courses, distance: (x: number, z: number) => Math.min(...courses.map((r) => r.distance(x, z))) };
  known.set(terrain, rivers);
  return rivers;
}

/** The river through the parts of the land that begin at column `i0`. */
function course(terrain: Terrain, i0: number, rng: RngState): River {
  const { size } = terrain;
  const reach = size / 2 + OUTER;
  /** Middle of the river's cells in a row of the map. */
  const cellsMiddle = (j: number): number => {
    let sum = 0;
    let count = 0;
    for (let i = i0; i < i0 + PART_SIZE; i++) {
      const type = terrain.cells[cellIndex(terrain, i, j)];
      if (type !== Cell.Water && type !== Cell.Bridge) continue;
      sum += i;
      count++;
    }
    return sum / Math.max(count, 1) - size / 2 + 0.5;
  };
  const phases = [nextFloat(rng) * 6.28, nextFloat(rng) * 6.28, nextFloat(rng) * 6.28] as const;

  // One x per row, map rows from OUTER on. Beyond the map the river winds on from the last row.
  const target = Array.from({ length: 2 * reach }, (_, k) => {
    const j = k - OUTER;
    const inside = Math.min(Math.max(j, 0), size - 1);
    const phase = j < 0 ? phases[0] : phases[1];
    return cellsMiddle(inside) + 6 * (Math.sin(Math.abs(j - inside) / 13 + phase) - Math.sin(phase));
  });
  let rows = target;
  for (let pass = 0; pass < SMOOTHING_PASSES; pass++) {
    const last = rows;
    rows = last.map((x, k) => {
      const smooth = ((last[k - 1] ?? x) + 2 * x + (last[k + 1] ?? x)) / 4;
      if (k < OUTER || k >= OUTER + size) return smooth;
      const middle = target[k] ?? x;
      return Math.min(Math.max(smooth, middle - MAX_SHIFT), middle + MAX_SHIFT);
    });
  }

  /** The curve through the rows (Catmull-Rom), and how much it leans. */
  const at = (z: number) => {
    const k = Math.min(Math.max(z + reach - 0.5, 0), rows.length - 1);
    const n = Math.floor(k);
    const t = k - n;
    const b = rows[n] ?? 0;
    const a = rows[n - 1] ?? b;
    const c = rows[n + 1] ?? b;
    const d = rows[n + 2] ?? c;
    const p = [(c - a) / 2, a - 2.5 * b + 2 * c - d / 2, (d - a) / 2 + 1.5 * (b - c)] as const;
    return { x: b + t * (p[0] + t * (p[1] + t * p[2])), slope: p[0] + t * (2 * p[1] + 3 * t * p[2]) };
  };
  const halfWidth = (z: number) =>
    HALF_WIDTH + WIDTH_VARIES * (Math.sin(z * 0.9 + phases[2]) + Math.sin(z * 0.37 + phases[0]));
  return {
    centre: (z) => at(z).x,
    halfWidth,
    distance: (x, z) => {
      const { x: middle, slope } = at(z);
      return (Math.abs(x - middle) - halfWidth(z)) / Math.sqrt(1 + slope * slope);
    },
  };
}

/** Height of the land at a distance from the bank (see `River.distance`), where the ground around is at `ground`. */
export function bankHeight(distance: number, ground: number): number {
  const u = Math.min(1, distance > 0 ? distance / BANK : -distance / SHELF);
  const eased = u * (2 - u);
  return distance > 0 ? SURFACE_Y + (ground - SURFACE_Y) * eased : SURFACE_Y - BED_DEPTH * eased;
}

/** How far from the bank the water's edge is once the water has sunk by `drop`: the river narrows as it dries. */
export function shoreAt(drop: number): number {
  return SHELF * (1 - Math.sqrt(Math.max(0, 1 - drop / BED_DEPTH)));
}
