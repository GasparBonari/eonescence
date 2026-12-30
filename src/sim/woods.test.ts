import { describe, expect, it } from 'vitest';
import { REGROWTH_YEARS, TICKS_PER_DAY, YEAR_DAYS } from './constants';
import { Cell, cellX, cellZ, isWoodType } from './grid';
import { changeLand } from './land';
import { reachableFrom } from './pathfinding';
import { step } from './step';
import type { World } from './types';
import { createWorld } from './world';
import { fell, growTrees, treeBeside } from './woods';

const YEAR = YEAR_DAYS * TICKS_PER_DAY;
const count = (world: World, test: (type: number) => boolean) => [...world.terrain.cells].filter(test).length;

/** Somewhere wood can be cut from one tree only, and that tree. */
function byOneTree(world: World) {
  const { terrain } = world;
  const { size, cells } = terrain;
  const spot = terrain.woodcuts.find(
    (c) => [c + 1, c - 1, c + size, c - size].filter((n) => cells[n] === Cell.Tree).length === 1,
  )!;
  return { spot, tree: treeBeside(terrain, spot)! };
}

/** As if nothing else had happened in the meantime, at the start of a day. */
function later(world: World, tick: number): void {
  world.tick = Math.ceil(tick / TICKS_PER_DAY) * TICKS_PER_DAY;
  growTrees(world);
}

describe('woods', () => {
  it('lose the tree that somebody cuts, but not what lies and grows under it', () => {
    const world = createWorld('riverbend');
    const { terrain } = world;
    const { spot, tree } = byOneTree(world);
    const [v] = world.villagers;
    Object.assign(v!, { x: cellX(terrain, spot), z: cellZ(terrain, spot), path: [], pathIndex: 0 });
    Object.assign(v!, { hunger: 0, energy: 100, nextDecisionTick: 100 });
    v!.task = { kind: 'chop', destination: spot, untilTick: 0 };
    step(world);
    expect(v!.carrying).toBe('wood');
    expect(terrain.cells[tree]).toBe(Cell.Stump);
    expect(world.felled).toMatchObject([{ cell: tree, tick: 0 }]);
    expect(terrain.woodcuts).not.toContain(spot);
    expect(terrain.undergrowth).toContain(spot);
  });

  it('grow back: a young tree halfway, and a grown one after some years', () => {
    const world = createWorld('riverbend');
    const { spot, tree } = byOneTree(world);
    fell(world, spot);
    const { back } = world.felled[0]!;
    expect(back).toBeGreaterThanOrEqual(REGROWTH_YEARS.least * YEAR);
    expect(back).toBeLessThanOrEqual(REGROWTH_YEARS.most * YEAR);
    const stages = [back / 2 - 60, back / 2, back - 60, back].map((tick) => {
      later(world, tick);
      return world.terrain.cells[tree];
    });
    expect(stages).toEqual([Cell.Stump, Cell.Sapling, Cell.Sapling, Cell.Tree]);
    expect(world.felled).toEqual([]);
    expect(world.terrain.woodcuts).toContain(spot);
  });

  it('wait while somebody stands in the way, and make way for what a village lays out', () => {
    const world = createWorld('riverbend');
    const { terrain } = world;
    const { spot, tree } = byOneTree(world);
    fell(world, spot);
    const { back } = world.felled[0]!;
    later(world, back / 2);
    const [v] = world.villagers;
    Object.assign(v!, { x: cellX(terrain, tree), z: cellZ(terrain, tree) });
    later(world, back);
    expect([terrain.cells[tree], world.felled.length]).toEqual([Cell.Sapling, 1]);
    expect(changeLand(world, [{ cell: tree, type: Cell.Path }])).toBe(true);
    later(world, back + TICKS_PER_DAY);
    expect([terrain.cells[tree], world.felled.length]).toEqual([Cell.Path, 0]);
  });

  it('give wood for as many trips as there are trees felled, and nobody is left standing in one', () => {
    const world = createWorld('riverbend');
    const trees = count(world, (type) => type === Cell.Tree);
    let trips = 0;
    const had = new Set<number>();
    for (let t = 0; t < 25 * TICKS_PER_DAY; t++) {
      step(world);
      for (const v of world.villagers) {
        const has = v.carrying === 'wood';
        if (has && !had.has(v.id)) trips += 1;
        if (has) had.add(v.id);
        else had.delete(v.id);
      }
    }
    expect(trips).toBeGreaterThan(20);
    expect(world.felled).toHaveLength(trips);
    expect(new Set(world.felled.map((f) => f.cell)).size).toBe(trips);
    expect(count(world, (type) => type === Cell.Tree)).toBe(trees - trips);
    expect(count(world, isWoodType)).toBe(trees);
    const reachable = reachableFrom(world.terrain, world.villages[0]!.places.plaza);
    for (const spot of [...world.terrain.woodcuts, ...world.terrain.undergrowth]) expect(reachable[spot]).toBe(1);
  });
});
