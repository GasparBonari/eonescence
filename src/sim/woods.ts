/**
 * Trees that are felled for their wood, and grow back: a stump first, then a young tree, then a grown one. The land's
 * cells say what stands there now, World.felled when it changes. Nobody is told: that wood is further away than it was
 * shows in how long a trip takes (Beliefs.workTicks).
 */
import { REGROWTH_YEARS, TICKS_PER_DAY, YEAR_DAYS } from './constants';
import { Cell, cellI, type Land } from './grid';
import { changeLand } from './land';
import { deriveRng, nextFloat } from './rng';
import type { World } from './types';

/** The tree that is cut from a cell beside it, if there is one. */
export function treeBeside(land: Land, spot: number): number | undefined {
  const { cells, size } = land;
  const i = cellI(land, spot);
  return [i < size - 1 ? spot + 1 : -1, i > 0 ? spot - 1 : -1, spot + size, spot - size].find(
    (c) => cells[c] === Cell.Tree,
  );
}

/** The tree beside this cell is felled. How long it takes to come back depends on the tree and the day. */
export function fell(world: World, spot: number): void {
  const { felled, seed, terrain, tick } = world;
  const cell = treeBeside(terrain, spot);
  if (cell === undefined || !changeLand(world, [{ cell, type: Cell.Stump }])) return;
  const { least, most } = REGROWTH_YEARS;
  const years = least + (most - least) * nextFloat(deriveRng(seed, `tree/${cell}/${tick}`));
  felled.push({ cell, tick, back: tick + Math.round(years * YEAR_DAYS * TICKS_PER_DAY) });
}

/** Once a day: a stump becomes a young tree halfway, and a grown one at the end. Where something stands or lies in the way, it tries again the next day. */
export function growTrees(world: World): void {
  if (world.tick % TICKS_PER_DAY !== 0) return;
  const { terrain, tick } = world;
  world.felled = world.felled.filter(({ cell, tick: since, back }) => {
    const now = terrain.cells[cell];
    // It made way for a village.
    if (now !== Cell.Stump && now !== Cell.Sapling) return false;
    const due = tick >= back ? Cell.Tree : tick >= (since + back) / 2 ? Cell.Sapling : Cell.Stump;
    const done = due === now || changeLand(world, [{ cell, type: due }]);
    return !(done && due === Cell.Tree);
  });
}
