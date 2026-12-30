import { describe, expect, it } from 'vitest';
import { Cell, createWorld } from '../sim';
import { layLand, relayLand } from './land';
import { growth } from './woods';

const seed = 'changing';
const { terrain } = createWorld(seed);
const { size } = terrain;

/** The land with every seventh cell that isn't built on or water made into something else, by the river and at the map's edge as well. */
function changed(): Uint8Array {
  const cells = terrain.cells.slice();
  for (let c = 0; c < cells.length; c += 7) {
    const type = cells[c];
    if (type !== Cell.Grass && type !== Cell.Tree && type !== Cell.Rock) continue;
    cells[c] = [Cell.Building, Cell.Path, Cell.Field, Cell.Tree, Cell.Rock, Cell.Grass][c % 6] ?? Cell.Grass;
  }
  return cells;
}

describe('land that changes', () => {
  it('looks the same laid again, cell by cell, as when it is drawn afresh, there and back', () => {
    const cells = changed();
    const land = layLand(terrain, terrain.cells, seed);
    const before = layLand(terrain, terrain.cells, seed).ground;
    const laid = relayLand(land, cells);
    expect(laid).toBeGreaterThan(1000);
    // The buffers on the GPU stay: there must be as many triangles as before.
    expect(land.ground.tint).toHaveLength(before.tint.length);
    const afresh = layLand(terrain, cells, seed).ground;
    for (const list of ['positions', 'wet', 'dry', 'tint', 'snow'] as const) {
      expect(land.ground[list], list).toEqual(afresh[list]);
      expect(land.ground[list], list).not.toEqual(before[list]);
    }
    relayLand(land, terrain.cells);
    for (const list of ['positions', 'wet', 'dry', 'tint', 'snow'] as const)
      expect(land.ground[list], list).toEqual(before[list]);
  });

  it('is laid again only where it changed, and beside something built, whose corners are level', () => {
    const land = layLand(terrain, terrain.cells, seed);
    expect(relayLand(land, terrain.cells)).toBe(0);
    const open = (c: number) => terrain.cells[c] === Cell.Grass;
    const around = [-size - 1, -size, -size + 1, -1, 0, 1, size - 1, size, size + 1];
    const free = terrain.cells.findIndex((_, c) => c > 3 * size && c % size > 3 && around.every((d) => open(c + d)));
    const cells = terrain.cells.slice();
    cells[free] = Cell.Path;
    expect(relayLand(land, cells)).toBe(1);
    cells[free] = Cell.Building;
    expect(relayLand(land, cells)).toBe(9);
  });

  it('keeps every tree and rock as it is, but on the cells that changed', () => {
    const cells = changed();
    const before = growth(terrain, terrain.cells, seed);
    const after = growth(terrain, cells, seed);
    const count = (list: Uint8Array, type: number) => list.reduce((n, x) => n + Number(x === type), 0);
    for (const [kind, type] of [
      ['trees', Cell.Tree],
      ['rocks', Cell.Rock],
    ] as const) {
      const stayed = terrain.cells.reduce((n, x, c) => n + Number(x === type && cells[c] === type), 0);
      const known = new Set(before[kind].map((spot) => JSON.stringify(spot)));
      expect(before[kind]).toHaveLength(count(terrain.cells, type));
      expect(after[kind]).toHaveLength(count(cells, type));
      expect(after[kind].filter((spot) => known.has(JSON.stringify(spot)))).toHaveLength(stayed);
      expect(stayed).toBeLessThan(before[kind].length);
    }
  });

  it('leaves a stump where a tree is felled, from which the same tree grows again', () => {
    const cell = terrain.cells.indexOf(Cell.Tree);
    const at = (type: number) => growth(terrain, terrain.cells.slice().fill(type, cell, cell + 1), seed);
    const [tree, ...others] = at(Cell.Tree).trees;
    expect(at(Cell.Stump)).toMatchObject({ trees: others, stumps: [tree] });
    const [young, ...rest] = at(Cell.Sapling).trees;
    expect(rest).toEqual(others);
    expect(young).toEqual({ ...tree, scale: young!.scale });
    expect(young!.scale).toBeLessThan(tree!.scale / 2);
  });
});
