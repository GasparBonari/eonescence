/**
 * Paths nobody draws. Every step wears the grass down, and it grows back every
 * day: where people keep walking a path comes of it, and where they stop it
 * grows over. Walking is faster there (villager.ts, `move`). Nobody is told:
 * everyone finds out from their own steps (Beliefs.pace), and looks for the
 * quickest way by that.
 */
import { known } from './activity';
import { PATH_AT, PATH_GONE_AT, STEP_WEARS, TICKS_PER_DAY, WEAR_MOST } from './constants';
import { Cell, cellI, cellIndex, cellJ } from './grid';
import type { Ground, Villager, World } from './types';

export const groundAt = (type: number | undefined): Ground =>
  type === Cell.Path || type === Cell.Bridge ? 'path' : 'open';

/** How long a cell of path takes it, against 1 for open ground, as far as it knows. */
export function pathCost({ mind }: Villager): number {
  const { open, path } = mind.beliefs.pace;
  return open.count > 0 && path.count > 0 ? known(open) / known(path) : 1;
}

/** Somebody steps from one cell into the next. Diagonally they wear one of the two beside the way as well, always the same, so that paths never touch only at a corner. */
export function tread({ terrain, trodden }: World, from: number, to: number): void {
  const [i, j, ti, tj] = [cellI(terrain, from), cellJ(terrain, from), cellI(terrain, to), cellJ(terrain, to)];
  const beside = i !== ti && j !== tj ? [Math.min(cellIndex(terrain, i, tj), cellIndex(terrain, ti, j))] : [];
  for (const c of [to, ...beside]) trodden[c] = Math.min(WEAR_MOST, trodden[c]! + STEP_WEARS);
}

/** Once a day the grass grows, and it shows where people walk. Nothing is cut off by it, so it needs no `changeLand`. */
export function wearPaths({ terrain: { cells }, patches, tick, trodden }: World): void {
  if (tick % TICKS_PER_DAY !== 0) return;
  // Where food stands it stays grass, however many come to eat.
  const taken = new Set(patches.filter((p) => p.active).map((p) => p.cell));
  for (let c = 0; c < cells.length; c++) {
    if (trodden[c]! > 0) trodden[c]! -= 1;
    if (cells[c] === Cell.Grass && trodden[c]! >= PATH_AT && !taken.has(c)) cells[c] = Cell.Path;
    else if (cells[c] === Cell.Path && trodden[c]! < PATH_GONE_AT) cells[c] = Cell.Grass;
  }
}
