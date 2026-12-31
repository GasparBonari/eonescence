import { describe, expect, it } from 'vitest';
import { PATH_AT, PATH_GONE_AT, PATH_PACE, STEP_WEARS, TICKS_PER_DAY, WEAR_MOST } from './constants';
import { foundVillage, openSites } from './founding';
import { Cell, cellIndex, cellX, cellZ, type Land } from './grid';
import { pathCost, tread, wearPaths } from './paths';
import { findPath } from './pathfinding';
import { step } from './step';
import type { Villager, World } from './types';
import { move } from './villager';
import { createWorld } from './world';

/** A world of nothing but grass, with somebody on it. */
function meadow(): { world: World; v: Villager; at: (i: number, j: number) => number } {
  const world = createWorld('riverbend');
  world.patches = [];
  world.terrain.cells.fill(Cell.Grass);
  return { world, v: world.villagers[0]!, at: (i, j) => cellIndex(world.terrain, i, j) };
}

/** So many days go by, with the same steps every so many of them. */
function days(world: World, count: number, steps: () => void = () => {}, every = 1): void {
  for (let day = 0; day < count; day++) {
    if (day % every === 0) steps();
    world.tick += TICKS_PER_DAY;
    wearPaths(world);
  }
}

/** Walks a route from its first cell to its last. Returns the ticks it took. */
function walk(world: World, v: Villager, [from, ...path]: number[]): number {
  Object.assign(v, { x: cellX(world.terrain, from!), z: cellZ(world.terrain, from!), path, pathIndex: 0 });
  v.task = { kind: 'idle', untilTick: Infinity };
  let ticks = 0;
  while (v.pathIndex < v.path.length) {
    move(world, v);
    ticks += 1;
  }
  return ticks;
}

const row = (at: (i: number, j: number) => number, j: number, length = 21) =>
  Array.from({ length }, (_, k) => at(5 + k, j));

describe('paths', () => {
  it('are nowhere in a new world, nor in a new village', () => {
    for (const seed of ['riverbend', 'elsewhere']) {
      const world = createWorld(seed);
      for (const site of openSites(world)) foundVillage(world, [[world.villagers[0]!]], site);
      expect(world.villages).toHaveLength(4);
      expect(world.terrain.cells).not.toContain(Cell.Path);
    }
  });

  it('form where people keep walking, and nowhere else', () => {
    const { world, at } = meadow();
    const { cells } = world.terrain;
    const [daily, rarely] = [row(at, 10), row(at, 20)];
    const go = (route: number[]) => route.slice(1).forEach((c, k) => tread(world, route[k]!, c));
    // Once every other day is often enough, once in four days isn't.
    days(world, 60, () => go(daily), 2);
    expect(daily.slice(1).every((c) => cells[c] === Cell.Path)).toBe(false);
    days(world, 60, () => go(daily), 2);
    expect(daily.slice(1).every((c) => cells[c] === Cell.Path)).toBe(true);
    days(world, 200, () => go(rarely), 4);
    expect(rarely.some((c) => cells[c] === Cell.Path)).toBe(false);
  });

  it('grow over when nobody comes any more, the most trodden within 60 days', () => {
    const { world, at } = meadow();
    const { terrain, trodden } = world;
    for (let k = 0; k < 100; k++) tread(world, at(4, 4), at(5, 4));
    expect(trodden[at(5, 4)]).toBe(WEAR_MOST);
    days(world, 1);
    expect(terrain.cells[at(5, 4)]).toBe(Cell.Path);
    days(world, WEAR_MOST - PATH_GONE_AT - 1);
    expect(terrain.cells[at(5, 4)]).toBe(Cell.Path);
    days(world, 1);
    expect(terrain.cells[at(5, 4)]).toBe(Cell.Grass);
  });

  it('hang together where people go diagonally, whichever way they go', () => {
    const { world, at } = meadow();
    tread(world, at(4, 4), at(5, 5));
    tread(world, at(5, 5), at(4, 4));
    const worn = [at(4, 4), at(5, 4), at(4, 5), at(5, 5)].map((c) => world.trodden[c]);
    expect(worn).toEqual([STEP_WEARS, 2 * STEP_WEARS, 0, STEP_WEARS]);
  });

  it('leave a bush its grass, however many come to eat', () => {
    const world = createWorld('riverbend');
    const { cell } = world.patches[0]!;
    world.trodden.fill(PATH_AT + 1);
    wearPaths(world);
    expect(world.terrain.cells[cell]).toBe(Cell.Grass);
    expect(world.terrain.cells).toContain(Cell.Path);
  });

  it('are faster to walk on, by as much as each finds out from its own steps', () => {
    const { world, v, at } = meadow();
    const [grass, path] = [row(at, 10), row(at, 20)];
    for (const c of path) world.terrain.cells[c] = Cell.Path;
    const slow = walk(world, v, grass);
    expect(pathCost(v)).toBe(1);
    expect(v.mind.beliefs.pace.path.count).toBe(0);
    const fast = walk(world, v, path);
    // Whole ticks.
    expect(slow / fast).toBeCloseTo(PATH_PACE, 1);
    expect(pathCost(v)).toBeCloseTo(1 / PATH_PACE, 5);
    // Nobody else knows.
    expect(world.villagers[1]!.mind.beliefs.pace.path.count).toBe(0);
  });

  it('are gone out of the way for only by those who know that it is quicker', () => {
    const land: Land = { size: 48, cells: new Uint8Array(48 * 48) };
    const at = (i: number, j: number) => cellIndex(land, i, j);
    // Two rows off the straight way.
    for (let i = 4; i <= 34; i++) land.cells[at(i, 12)] = Cell.Path;
    const cellsOfPath = (cost?: number) =>
      findPath(land, at(4, 10), at(34, 10), cost)!.filter((c) => land.cells[c] === Cell.Path).length;
    expect(cellsOfPath()).toBe(0);
    expect(cellsOfPath(1 / PATH_PACE)).toBeGreaterThan(20);
  });

  it('come about by themselves in a village, and carry more steps than other ground', () => {
    const world = createWorld('riverbend');
    for (let t = 0; t < 40 * TICKS_PER_DAY; t++) step(world);
    const { cells } = world.terrain;
    const paths = cells.reduce((n, type) => n + Number(type === Cell.Path), 0);
    expect(paths).toBeGreaterThan(30);
    expect(paths).toBeLessThan(400);
    for (const v of world.villagers)
      if (v.alive && v.mind.beliefs.pace.path.count > 0) expect(pathCost(v)).toBeCloseTo(1 / PATH_PACE, 1);
  });
});
