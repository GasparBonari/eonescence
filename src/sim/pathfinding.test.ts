import { describe, expect, it } from 'vitest';
import { Cell, cellI, cellIndex, cellJ, isWalkableType, type GridMap, type Land } from './grid';
import { findPath, reachableFrom } from './pathfinding';
import { createWorld } from './world';

const SIZE = 48;

function emptyLand(size = SIZE): Land {
  return { size, cells: new Uint8Array(size * size) };
}

function isConnected(map: GridMap, from: number, path: number[]): boolean {
  let previous = from;
  for (const c of path) {
    if (Math.abs(cellI(map, c) - cellI(map, previous)) > 1 || Math.abs(cellJ(map, c) - cellJ(map, previous)) > 1)
      return false;
    previous = c;
  }
  return true;
}

describe('A* pathfinding', () => {
  it('finds a straight route on open ground', () => {
    const land = emptyLand();
    const path = findPath(land, cellIndex(land, 2, 2), cellIndex(land, 8, 2));
    expect(path).toHaveLength(6);
    expect(path?.at(-1)).toBe(cellIndex(land, 8, 2));
  });

  it('returns an empty route when already there', () => {
    expect(findPath(emptyLand(), 5, 5)).toEqual([]);
  });

  it('crosses water only at the bridge', () => {
    const land = emptyLand();
    const { cells } = land;
    for (let j = 0; j < SIZE; j++) cells[cellIndex(land, 20, j)] = Cell.Water;
    expect(findPath(land, cellIndex(land, 10, 10), cellIndex(land, 30, 10))).toBeNull();
    cells[cellIndex(land, 20, 30)] = Cell.Bridge;
    const path = findPath(land, cellIndex(land, 10, 10), cellIndex(land, 30, 10));
    expect(path).not.toBeNull();
    expect(path).toContain(cellIndex(land, 20, 30));
    expect(path?.every((c) => isWalkableType(cells[c] ?? Cell.Water))).toBe(true);
  });

  it('does not cut corners between two blocked cells', () => {
    const land = emptyLand();
    const { cells } = land;
    cells[cellIndex(land, 6, 5)] = Cell.Rock;
    cells[cellIndex(land, 5, 6)] = Cell.Rock;
    const path = findPath(land, cellIndex(land, 5, 5), cellIndex(land, 6, 6));
    expect(path?.length).toBeGreaterThan(1);
  });

  it('reports an unreachable target', () => {
    const land = emptyLand();
    const { cells } = land;
    const target = cellIndex(land, 10, 10);
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) if (di || dj) cells[cellIndex(land, 10 + di, 10 + dj)] = Cell.Tree;
    expect(findPath(land, cellIndex(land, 2, 2), target)).toBeNull();
    expect(reachableFrom(land, cellIndex(land, 2, 2))[target]).toBe(0);
  });

  it('finds its way on maps of different sizes one after another', () => {
    for (const size of [96, 48, 96]) {
      const land = emptyLand(size);
      for (let j = 0; j < size - 1; j++) land.cells[cellIndex(land, size / 2, j)] = Cell.Water;
      const path = findPath(land, cellIndex(land, 1, 1), cellIndex(land, size - 2, 1));
      expect(isConnected(land, cellIndex(land, 1, 1), path ?? [])).toBe(true);
      // Round the end of the water, in the last row.
      expect(path).toContain(cellIndex(land, size / 2, size - 1));
    }
  });

  it('gives connected, walkable routes across Riverbend', () => {
    const world = createWorld('riverbend');
    const { cells, bridge } = world.terrain;
    const { plaza } = world.villages[0]!.places;
    const farBank = bridge.at(-1) ?? plaza;
    const path = findPath(world.terrain, plaza, farBank);
    expect(path).not.toBeNull();
    expect(isConnected(world.terrain, plaza, path ?? [])).toBe(true);
    expect(path?.every((c) => isWalkableType(cells[c] ?? Cell.Water))).toBe(true);
  });
});
