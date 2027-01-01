import { describe, expect, it } from 'vitest';
import { asTheyGo, bridgesOf, bridgeWorth, planBridges, wouldSave } from './bridges';
import { BRIDGE_WOOD, ROUND_NOTICED, ROUNDS_DAYS, ROUNDS_TOLD_DAYS, TICKS_PER_DAY } from './constants';
import { Cell, cellDistance, cellIndex, cellX, cellZ } from './grid';
import { findPath } from './pathfinding';
import { step } from './step';
import { Region, type Round, type Villager, type World } from './types';
import { move, startWork } from './villager';
import { createWorld } from './world';

/** Two banks of the river far from its bridge, with open ground around: where a bridge would spare people a long way. */
function banks(world: World): { west: number; east: number; bridge: number[] } {
  const { terrain } = world;
  const { bridge } = terrain;
  const row = Math.floor(bridge[0]! / terrain.size) + 15;
  // The river bends by now.
  const near = bridge[0]! + 15 * terrain.size;
  const water = terrain.cells.findIndex((type, c) => c > near - 20 && type === Cell.Water);
  world.patches = [];
  for (let j = row - 2; j <= row + 2; j++)
    for (let i = (water % terrain.size) - 6; i < (water % terrain.size) + 9; i++) {
      const c = cellIndex(terrain, i, j);
      if (terrain.cells[c] !== Cell.Water) terrain.cells[c] = Cell.Grass;
    }
  return { west: water - 4, east: water + 6, bridge };
}

const wentRound = (world: World, from: number, to: number): Round => ({
  tick: world.tick,
  from,
  over: world.terrain.bridge[0]!,
  to,
});

/** So many days later word gets round. */
const later = (world: World, days = ROUNDS_TOLD_DAYS) => {
  world.tick += days * TICKS_PER_DAY;
  planBridges(world);
};

describe('bridges', () => {
  it('come one with every stretch of river, and nobody knows of any way round', () => {
    const world = createWorld('riverbend', { villages: 2 });
    const { terrain } = world;
    const given = [terrain.bridge, ...terrain.wilds.map((w) => w.bridge)];
    expect(bridgesOf(terrain).sort((a, b) => a[0]! - b[0]!)).toEqual(given.sort((a, b) => a[0]! - b[0]!));
    planBridges(world);
    expect(world.villages.every((v) => v.crossing === null)).toBe(true);
    expect(world.villagers.every((v) => v.mind.rounds.length === 0 && bridgeWorth(world, v) === 0)).toBe(true);
  });

  it('are remembered by who walks over one, from where to where, for a while', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[0]!;
    const { west, east, bridge } = banks(world);
    const walk = (from: number, to: number) => {
      const path = findPath(world.terrain, from, to)!;
      Object.assign(v, { x: cellX(world.terrain, from), z: cellZ(world.terrain, from), path, pathIndex: 0 });
      v.task = { kind: 'idle', untilTick: Infinity };
      while (v.pathIndex < v.path.length) move(world, v);
      return path;
    };
    walk(west, west - world.terrain.size);
    expect(v.mind.rounds).toEqual([]);
    const [from] = walk(west, east);
    expect(v.mind.rounds).toEqual([{ tick: world.tick, from, over: bridge[0], to: east }]);
    later(world, ROUNDS_DAYS - ROUNDS_TOLD_DAYS);
    expect(v.mind.rounds).toHaveLength(1);
    later(world);
    expect(v.mind.rounds).toEqual([]);
  });

  it('would save what the best bridge there is costs more than one there, but nobody notices a few steps', () => {
    const world = createWorld('riverbend', { villages: 2 });
    const { terrain } = world;
    const { west, east, bridge } = banks(world);
    const round = wentRound(world, west, east);
    const here = Array.from({ length: 5 }, (_, k) => west + 3 + k);
    const saves = (times: number, there: number[], more: number[] = []) =>
      wouldSave(terrain, asTheyGo(terrain, Array(times).fill(round), [bridge[2]!, ...more]), there);
    expect(saves(1, here)).toBeGreaterThan(0);
    expect(saves(2, here)).toBeCloseTo(2 * saves(1, here), 5);
    // No use where there is one already, beside one, or over another river.
    expect(saves(1, bridge)).toBe(0);
    expect(saves(1, here, [here[2]! - Math.floor(ROUND_NOTICED / 2) * terrain.size])).toBe(0);
    expect(
      saves(
        1,
        bridgesOf(terrain).find((b) => (b[0]! - bridge[0]!) % terrain.size > 24)!,
      ),
    ).toBe(0);
  });

  it('would go where they save a village most, and stay where its logs lie while that saves it anything', () => {
    const world = createWorld('riverbend');
    const [a, b] = world.villagers as [Villager, Villager];
    const { west, east } = banks(world);
    a.mind.rounds = [wentRound(world, west, east)];
    later(world);
    const village = world.villages[0]!;
    const { cells, saves } = village.crossing!;
    expect(cells).toHaveLength(5);
    expect(cells.map((c) => world.terrain.cells[c])).toEqual([0, 1, 1, 1, 0].map((w) => (w ? Cell.Water : Cell.Grass)));
    expect(cellDistance(world.terrain, cells[2]!, west)).toBeLessThan(8);
    expect(saves).toBeGreaterThan(0);
    // Nobody knows yet what walking costs.
    expect(bridgeWorth(world, a)).toBe(0);
    for (const { mind } of [a, b]) mind.beliefs.hungerPerTick = { mean: 0.5, count: 10 };
    // The more it would spare somebody themselves, the more it is worth to them; the others count by how much they care.
    expect(bridgeWorth(world, a)).toBeGreaterThan(bridgeWorth(world, b));
    village.crossing!.wood = 3;
    later(world);
    expect(village.crossing).toMatchObject({ cells, wood: 3, saves });
    later(world, ROUNDS_DAYS);
    expect(village.crossing).toBeNull();
  });

  it('are built by who brings the logs, and are there for everyone', () => {
    const world = createWorld('riverbend');
    const [a, b] = world.villagers as [Villager, Villager];
    const { west, east } = banks(world);
    const before = findPath(world.terrain, west, east)!.length;
    a.mind.rounds = [wentRound(world, west, east)];
    later(world);
    const village = world.villages[0]!;
    const { cells } = village.crossing!;
    // It stands on the bank with them.
    const bring = (v: Villager, logs: number) => {
      const at = { x: cellX(world.terrain, cells[0]!), z: cellZ(world.terrain, cells[0]!) };
      Object.assign(v, { carrying: 'wood', carryCount: logs, ...at });
      v.mind.current = 'buildBridge';
      startWork(world, v, 'buildBridge');
      expect(v.carrying).toBeNull();
    };
    bring(a, 2);
    expect(village.crossing).toMatchObject({ wood: 2, builders: [a.id] });
    village.crossing!.wood = BRIDGE_WOOD - 1;
    bring(b, 2);
    expect(
      cells.every((c) => world.terrain.cells[c] === Cell.Bridge && world.terrain.regions[c] === Region.Bridge),
    ).toBe(true);
    expect(village.crossing?.cells).not.toEqual(cells);
    expect(findPath(world.terrain, west, east)!.length).toBeLessThan(before / 2);
    step(world);
    expect(b.diary.find((e) => e.kind === 'builtBridge')).toMatchObject({ cell: cells[2], others: 1 });
    expect(world.chronicle.entries.find((e) => e.kind === 'built')).toMatchObject({
      what: 'bridge',
      by: b.id,
      cell: cells[2],
    });
  });

  it('get built by a village that often goes round, and not by one that never does', () => {
    const after = (goRound: boolean) => {
      const world = createWorld('riverbend');
      const patches = world.patches;
      const { west, east } = banks(world);
      world.patches = patches;
      const bridges = bridgesOf(world.terrain).length;
      for (let day = 0; day < 25; day++) {
        for (const v of world.villagers) v.mind.rounds = goRound ? [wentRound(world, west, east)] : [];
        for (let t = 0; t < TICKS_PER_DAY; t++) step(world);
      }
      const logs = world.villages[0]!.crossing?.wood ?? 0;
      return { built: bridgesOf(world.terrain).length - bridges, logs };
    };
    expect(after(true).built).toBeGreaterThan(0);
    expect(after(false)).toEqual({ built: 0, logs: 0 });
  });
});
