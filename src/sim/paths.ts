/**
 * Paths and roads nobody draws. Every step wears the grass down, and it grows back every
 * day: where people keep walking a path comes of it, where many do a road, and where they stop it
 * grows over. Walking is faster there (villager.ts, `move`). Nobody is told:
 * everyone finds out from their own steps (Beliefs.pace), and looks for the
 * quickest way by that.
 */
import { known } from './activity';
import {
  PATH_AT,
  PATH_GONE_AT,
  PATH_HOLDS,
  PATH_PACE,
  ROAD_AT,
  ROAD_GONE_AT,
  ROAD_MENDS,
  ROAD_PACE,
  STEP_WEARS,
  TICKS_PER_DAY,
  WEAR_MOST,
} from './constants';
import { Cell, cellI, cellIndex, cellJ } from './grid';
import type { Ground, Villager, World } from './types';

export const groundAt = (type: number | undefined): Ground =>
  type === Cell.Road ? 'road' : type === Cell.Path || type === Cell.Bridge ? 'path' : 'open';

/** How many times as fast people get on there as on open ground. Nobody knows it but by walking. */
export const PACE: Readonly<Record<Ground, number>> = { open: 1, path: PATH_PACE, road: ROAD_PACE };

/** How long a cell of path and one of road take it, against 1 for open ground, as far as it knows. Until it has walked on a road, that is a path to it. */
export function pathCosts({ mind }: Villager): [path: number, road: number] {
  const { open, path, road } = mind.beliefs.pace;
  const cost = open.count > 0 && path.count > 0 ? known(open) / known(path) : 1;
  return [cost, open.count > 0 && road.count > 0 ? known(open) / known(road) : cost];
}

/** Somebody steps from one cell into the next. Diagonally they wear one of the two beside the way as well, always the same, so that paths never touch only at a corner. */
export function tread({ terrain, trodden }: World, from: number, to: number): void {
  const [i, j, ti, tj] = [cellI(terrain, from), cellJ(terrain, from), cellI(terrain, to), cellJ(terrain, to)];
  const beside = i !== ti && j !== tj ? [Math.min(cellIndex(terrain, i, tj), cellIndex(terrain, ti, j))] : [];
  for (const c of [to, ...beside]) trodden[c] = Math.min(WEAR_MOST, trodden[c]! + STEP_WEARS);
}

/** What a day leaves of a cell's wear: hard ground gives back more, but not below what a path holds. */
const afterADay = (worn: number) =>
  worn > PATH_HOLDS ? Math.max(PATH_HOLDS, worn - ROAD_MENDS) : Math.max(0, worn - 1);

/** Once a day the grass grows, and it shows where people walk. Nothing is cut off by it, so it needs no `changeLand`. */
export function wearPaths({ terrain: { cells }, patches, tick, trodden }: World): void {
  if (tick % TICKS_PER_DAY !== 0) return;
  // Where food stands it stays grass, however many come to eat.
  const taken = new Set(patches.filter((p) => p.active).map((p) => p.cell));
  for (let c = 0; c < cells.length; c++) {
    const worn = (trodden[c] = afterADay(trodden[c]!));
    if (cells[c] === Cell.Grass && worn >= PATH_AT && !taken.has(c)) cells[c] = Cell.Path;
    else if (cells[c] === Cell.Path && worn < PATH_GONE_AT) cells[c] = Cell.Grass;
    else if (cells[c] === Cell.Path && worn >= ROAD_AT) cells[c] = Cell.Road;
    else if (cells[c] === Cell.Road && worn < ROAD_GONE_AT) cells[c] = Cell.Path;
  }
}
