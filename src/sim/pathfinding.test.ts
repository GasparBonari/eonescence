import { describe, expect, it } from 'vitest';
import { GRID_SIZE } from './constants';
import { Cell, cellI, cellIndex, cellJ, isWalkableType } from './grid';
import { findPath, reachableFrom } from './pathfinding';
import { createWorld } from './world';

function emptyGrid(): Uint8Array {
  return new Uint8Array(GRID_SIZE * GRID_SIZE);
}

function isConnected(from: number, path: number[]): boolean {
  let previous = from;
  for (const c of path) {
    if (Math.abs(cellI(c) - cellI(previous)) > 1 || Math.abs(cellJ(c) - cellJ(previous)) > 1) return false;
    previous = c;
  }
  return true;
}

describe('A* pathfinding', () => {
  it('finds a straight route on open ground', () => {
    const path = findPath(emptyGrid(), cellIndex(2, 2), cellIndex(8, 2));
    expect(path).toHaveLength(6);
    expect(path?.at(-1)).toBe(cellIndex(8, 2));
  });

  it('returns an empty route when already there', () => {
    expect(findPath(emptyGrid(), 5, 5)).toEqual([]);
  });

  it('crosses water only at the bridge', () => {
    const cells = emptyGrid();
    for (let j = 0; j < GRID_SIZE; j++) cells[cellIndex(20, j)] = Cell.Water;
    expect(findPath(cells, cellIndex(10, 10), cellIndex(30, 10))).toBeNull();
    cells[cellIndex(20, 30)] = Cell.Bridge;
    const path = findPath(cells, cellIndex(10, 10), cellIndex(30, 10));
    expect(path).not.toBeNull();
    expect(path).toContain(cellIndex(20, 30));
    expect(path?.every((c) => isWalkableType(cells[c] ?? Cell.Water))).toBe(true);
  });

  it('does not cut corners between two blocked cells', () => {
    const cells = emptyGrid();
    cells[cellIndex(6, 5)] = Cell.Rock;
    cells[cellIndex(5, 6)] = Cell.Rock;
    const path = findPath(cells, cellIndex(5, 5), cellIndex(6, 6));
    expect(path?.length).toBeGreaterThan(1);
  });

  it('reports an unreachable target', () => {
    const cells = emptyGrid();
    const target = cellIndex(10, 10);
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) if (di || dj) cells[cellIndex(10 + di, 10 + dj)] = Cell.Tree;
    expect(findPath(cells, cellIndex(2, 2), target)).toBeNull();
    expect(reachableFrom(cells, cellIndex(2, 2))[target]).toBe(0);
  });

  it('gives connected, walkable routes across Riverbend', () => {
    const world = createWorld('riverbend');
    const { cells, plaza, bridge } = world.terrain;
    const farBank = bridge.at(-1) ?? plaza;
    const path = findPath(cells, plaza, farBank);
    expect(path).not.toBeNull();
    expect(isConnected(plaza, path ?? [])).toBe(true);
    expect(path?.every((c) => isWalkableType(cells[c] ?? Cell.Water))).toBe(true);
  });
});
