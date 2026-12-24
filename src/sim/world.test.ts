import { describe, expect, it } from 'vitest';
import { Cell, cellAt, cellDistance, isWalkableType } from './grid';
import { reachableFrom } from './pathfinding';
import { deriveRng } from './rng';
import { generateTerrain } from './terrain';
import {
  GRID_SIZE,
  MAP_HALF_SIZE,
  MAX_CREATED_VILLAGERS,
  PLOT_COUNT,
  TENT_COUNT,
  TICKS_PER_SECOND,
  VILLAGER_COUNT,
  createWorld,
  step,
  type World,
} from './index';

const SEEDS = ['riverbend', 'alpha', 'beta', 'gamma', 'delta', 'drought-42'];

function run(world: World, ticks: number): World {
  for (let i = 0; i < ticks; i++) step(world);
  return world;
}

describe('world generation', () => {
  it('creates 50 villagers with unique names, none of them special', () => {
    for (const seed of SEEDS) {
      const world = createWorld(seed);
      expect(world.villagers).toHaveLength(VILLAGER_COUNT);
      expect(new Set(world.villagers.map((v) => v.name)).size).toBe(VILLAGER_COUNT);
      for (const v of world.villagers) {
        const cell = Math.floor(v.z + MAP_HALF_SIZE) * 48 + Math.floor(v.x + MAP_HALF_SIZE);
        // Everyone starts in a tent of the camp, near its door.
        const home = world.homes[v.home]!;
        expect(home.kind).toBe('tent');
        expect(cellDistance(cell, world.terrain.tents[home.site]!.door)).toBeLessThanOrEqual(5);
      }
    }
  });

  it('connects both banks by the bridge and places every food patch within reach', () => {
    for (const seed of SEEDS) {
      const { terrain, patches } = createWorld(seed);
      const reachable = reachableFrom(terrain.cells, terrain.plaza);
      expect(reachable[terrain.bridge.at(-1) ?? 0]).toBe(1);
      expect(terrain.plots.length).toBe(PLOT_COUNT);
      expect(terrain.tents.length).toBe(TENT_COUNT);
      for (const t of terrain.tents) expect(reachable[t.door]).toBe(1);
      for (const p of patches) expect(reachable[p.cell]).toBe(1);
      expect(patches.filter((p) => p.kind === 'amber').length).toBeGreaterThan(0);
      expect(patches.filter((p) => p.kind === 'violet').length).toBeGreaterThan(0);
    }
  });

  it('lays out the village by its plan in every world: nothing overlaps, every door on a street, the mill by the fields', () => {
    for (const seed of [...SEEDS, ...Array.from({ length: 60 }, (_, i) => `plan-${i}`)]) {
      const terrain = generateTerrain(deriveRng(seed, 'world-gen'));
      const { cells, plaza, bridge, fields, mill, granary, plots, tents, graveyard } = terrain;
      const count = (type: number) => cells.reduce((n, c) => n + (c === type ? 1 : 0), 0);
      // 2×2 buildings, one-cell tents and the campfire, all in cells of their own; and the river whole.
      expect(count(Cell.Building), seed).toBe(4 * (plots.length + 2) + tents.length + 1);
      expect(count(Cell.Field), seed).toBe(fields.reduce((n, f) => n + f.width * f.depth, 0));
      expect(count(Cell.Water) + 3, seed).toBe(3 * GRID_SIZE);
      expect(count(Cell.Bridge), seed).toBe(bridge.length);
      const reachable = reachableFrom(cells, plaza);
      for (const { door } of [mill, granary, ...plots]) {
        expect(cells[door], seed).toBe(Cell.Path);
        expect(reachable[door], seed).toBe(1);
      }
      // A grave for everyone there can be, each dug from a path of the graveyard.
      expect(graveyard.graves.length, seed).toBeGreaterThanOrEqual(VILLAGER_COUNT + MAX_CREATED_VILLAGERS);
      expect(count(Cell.Grave), seed).toBe(graveyard.graves.length / 2);
      for (const { x, z, spot } of graveyard.graves) {
        expect(cells[cellAt(x, z)], seed).toBe(Cell.Grave);
        expect(cells[spot], seed).toBe(Cell.Path);
        expect(reachable[spot], seed).toBe(1);
      }
      const edges = fields.flatMap((f) => f.edges);
      for (const f of fields)
        expect(
          f.edges.some((c) => cells[c] === Cell.Path),
          seed,
        ).toBe(true);
      expect(Math.min(...edges.map((c) => cellDistance(c, mill.door))), seed).toBeLessThanOrEqual(4);
      expect(Math.min(...edges.map((c) => cellDistance(c, granary.door))), seed).toBeLessThanOrEqual(4);
    }
  });

  it('gives one berry each role, varying with the seed', () => {
    const roles = SEEDS.map((seed) => createWorld(seed).roles);
    for (const r of roles) expect(new Set([r.amber, r.violet])).toEqual(new Set(['nourishing', 'hardy']));
    expect(new Set(roles.map((r) => r.amber)).size).toBe(2);
  });

  it('puts every villager on walkable ground', () => {
    const world = createWorld('riverbend');
    for (const v of world.villagers) {
      const cell = Math.floor(v.z + MAP_HALF_SIZE) * 48 + Math.floor(v.x + MAP_HALF_SIZE);
      expect(isWalkableType(world.terrain.cells[cell] ?? Cell.Water)).toBe(true);
    }
  });
});

describe('headless simulation', () => {
  it('produces identical runs for the same seed', () => {
    const a = run(createWorld('riverbend'), 120 * TICKS_PER_SECOND);
    const b = run(createWorld('riverbend'), 120 * TICKS_PER_SECOND);
    expect(a).toEqual(b);
  });

  it('produces different runs for different seeds', () => {
    const a = run(createWorld('riverbend'), 100);
    const b = run(createWorld('elsewhere'), 100);
    expect(a.villagers.map((v) => v.x)).not.toEqual(b.villagers.map((v) => v.x));
  });

  it('continues identically after a save and restore mid-run', () => {
    const live = run(createWorld('riverbend'), 700);
    const restored = structuredClone(live);
    run(live, 700);
    run(restored, 700);
    expect(restored).toEqual(live);
  });

  it('keeps villagers on walkable ground while they live, move and eat', () => {
    const world = createWorld('alpha');
    const start = world.villagers.map((v) => [v.x, v.z]);
    let meals = 0;
    for (let t = 0; t < 60 * TICKS_PER_SECOND; t++) {
      step(world);
      for (const v of world.villagers) {
        // As they happen: a villager keeps only its latest events.
        meals += v.events.filter((e) => e.kind === 'ate' && e.tick === world.tick - 1).length;
        const cell = Math.floor(v.z + MAP_HALF_SIZE) * 48 + Math.floor(v.x + MAP_HALF_SIZE);
        expect(isWalkableType(world.terrain.cells[cell] ?? Cell.Water)).toBe(true);
      }
    }
    const moved = world.villagers.filter((v, i) => v.x !== start[i]?.[0] || v.z !== start[i]?.[1]);
    expect(moved.length).toBeGreaterThan(VILLAGER_COUNT * 0.9);
    expect(meals).toBeGreaterThan(50);
  });
});
