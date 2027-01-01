import { describe, expect, it } from 'vitest';
import { Cell, cellAt, cellDistance, isWalkableType } from './grid';
import { reachableFrom } from './pathfinding';
import { deriveRng } from './rng';
import { generateTerrain, partOf } from './terrain';
import {
  BERRY_PATCH_COUNT,
  MAX_CREATED_VILLAGERS,
  PART_SIZE,
  PLOT_COUNT,
  TENT_COUNT,
  TICKS_PER_SECOND,
  VILLAGER_COUNT,
  createWorld,
  foundingsOf,
  step,
  villageNumber,
  type VillagePlaces,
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
        const cell = cellAt(world.terrain, v.x, v.z);
        // Everyone starts in a tent of the camp, near its door.
        const home = world.homes[v.home]!;
        expect(home.kind).toBe('tent');
        expect(cellDistance(world.terrain, cell, world.villages[0]!.places.tents[home.site]!.door)).toBeLessThanOrEqual(
          5,
        );
      }
    }
  });

  it('connects both banks by the bridge and places every food patch within reach', () => {
    for (const seed of SEEDS) {
      const { terrain, patches, villages } = createWorld(seed);
      const { plaza, plots, tents } = villages[0]!.places;
      const reachable = reachableFrom(terrain, plaza);
      expect(reachable[terrain.bridge.at(-1) ?? 0]).toBe(1);
      expect(plots.length).toBe(PLOT_COUNT);
      expect(tents.length).toBe(TENT_COUNT);
      for (const t of tents) expect(reachable[t.door]).toBe(1);
      for (const p of patches) expect(reachable[p.cell]).toBe(1);
      expect(patches.filter((p) => p.kind === 'amber').length).toBeGreaterThan(0);
      expect(patches.filter((p) => p.kind === 'violet').length).toBeGreaterThan(0);
    }
  });

  it('lays out the village by its plan in every world: nothing overlaps, every door on a street, the mill by the fields', () => {
    const seeds = [...SEEDS, ...Array.from({ length: 60 }, (_, i) => `plan-${i}`)];
    // On a valley of its own, and in each of the parts of a wide land.
    for (const [across, seed, home] of [1, 2].flatMap((n) => seeds.map((s, i) => [n, s, i % (n * n)] as const))) {
      const { terrain, places } = generateTerrain(deriveRng(seed, 'world-gen'), { across, homes: [home] });
      const { cells, bridge } = terrain;
      const { plaza, fields, mill, granary, plots, tents, graveyard } = places[0]!;
      const count = (type: number) => cells.reduce((n, c) => n + (c === type ? 1 : 0), 0);
      // 2×2 buildings, one-cell tents and the campfire, all in cells of their own; and the rivers whole.
      expect(count(Cell.Building), seed).toBe(4 * (plots.length + 2) + tents.length + 1);
      expect(count(Cell.Field), seed).toBe(fields.reduce((n, f) => n + f.width * f.depth, 0));
      expect(count(Cell.Water) + 3 * across * across, seed).toBe(3 * terrain.size * across);
      expect(count(Cell.Bridge), seed).toBe(bridge.length * across * across);
      const reachable = reachableFrom(terrain, plaza);
      for (const { door } of [mill!, granary!, ...plots]) {
        expect(cells[door], seed).toBe(Cell.Path);
        expect(reachable[door], seed).toBe(1);
      }
      // A grave for everyone there can be, each dug from a path of the graveyard.
      expect(graveyard.graves.length, seed).toBeGreaterThanOrEqual(VILLAGER_COUNT + MAX_CREATED_VILLAGERS);
      expect(count(Cell.Grave), seed).toBe(graveyard.graves.length / 2);
      for (const { x, z, spot } of graveyard.graves) {
        expect(cells[cellAt(terrain, x, z)], seed).toBe(Cell.Grave);
        expect(cells[spot], seed).toBe(Cell.Path);
        expect(reachable[spot], seed).toBe(1);
      }
      const edges = fields.flatMap((f) => f.edges);
      for (const f of fields)
        expect(
          f.edges.some((c) => cells[c] === Cell.Path),
          seed,
        ).toBe(true);
      expect(Math.min(...edges.map((c) => cellDistance(terrain, c, mill!.door))), seed).toBeLessThanOrEqual(4);
      expect(Math.min(...edges.map((c) => cellDistance(terrain, c, granary!.door))), seed).toBeLessThanOrEqual(4);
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
      expect(isWalkableType(world.terrain.cells[cellAt(world.terrain, v.x, v.z)] ?? Cell.Water)).toBe(true);
    }
  });
});

describe('a wide land', () => {
  const homePart = ({ terrain, villages }: World) => partOf(terrain, villages[0]!.places.plaza);
  const lands = Array.from({ length: 24 }, (_, i) => createWorld(`wide-land-${i}`, { home: i % 4 }));

  it('is four parts in the sandbox and one in a challenge', () => {
    expect(createWorld('riverbend').terrain).toMatchObject({ size: 2 * PART_SIZE });
    expect(createWorld('riverbend').terrain.wilds).toHaveLength(3);
    for (const challenge of ['longDry', 'winter'] as const)
      expect(createWorld('riverbend', { challenge }).terrain).toMatchObject({ size: PART_SIZE, wilds: [] });
  });

  it('has the village in the part the seed says, and in each of them in some worlds', () => {
    const homes = Array.from({ length: 24 }, (_, i) => createWorld(`home-${i}`)).map(homePart);
    expect(new Set(homes).size).toBe(4);
    lands.forEach((world, i) => expect(homePart(world)).toBe(i % 4));
  });

  it('has bushes of both kinds, wood, herbs and a bridge in every part, all within reach on foot', () => {
    for (const { seed, terrain, patches, villages } of lands) {
      const { plaza } = villages[0]!.places;
      const reachable = reachableFrom(terrain, plaza);
      const homes = [plaza, ...terrain.wilds.map((w) => w.site)];
      expect(new Set(homes.map((site) => partOf(terrain, site))).size, seed).toBe(4);
      for (const site of homes) {
        const part = partOf(terrain, site);
        const here = (cell: number) => partOf(terrain, cell) === part;
        const bushes = patches.filter((p) => p.kind !== 'granary' && here(p.cell));
        // Now and then there is no room for the last one, as on a valley of its own.
        expect(bushes.length, seed).toBeGreaterThanOrEqual(BERRY_PATCH_COUNT - 1);
        for (const kind of ['amber', 'violet'])
          expect(bushes.filter((p) => p.kind === kind).length, seed).toBeGreaterThanOrEqual(BERRY_PATCH_COUNT / 2 - 1);
        expect(
          bushes.every((p) => reachable[p.cell]),
          seed,
        ).toBe(true);
        expect(terrain.woodcuts.filter(here).length, seed).toBeGreaterThan(100);
        const bridge = [terrain.bridge, ...terrain.wilds.map((w) => w.bridge)].find((b) => here(b[0]!))!;
        expect(
          bridge.every((c) => terrain.cells[c] === Cell.Bridge && reachable[c]),
          seed,
        ).toBe(true);
        expect(reachable[site], seed).toBe(1);
      }
    }
  });

  it('is new to its settlers: they know no bush outside their own part', () => {
    for (const world of lands) {
      const { terrain, patches, villagers } = world;
      const home = homePart(world);
      for (const v of villagers) {
        expect(v.memory.length).toBeGreaterThan(0);
        for (const m of v.memory) expect(partOf(terrain, patches[m.patchId]!.cell)).toBe(home);
      }
    }
  });

  it('leaves a challenge the map it has always had, so that a link still opens the same valley', () => {
    const sum = (cells: Iterable<number>) => [...cells].reduce((h, c) => (h * 31 + c) % 1000003, 7);
    const { terrain, patches } = createWorld('riverbend', { challenge: 'longDry' });
    const plan = generateTerrain(deriveRng('riverbend', 'world-gen')).terrain.cells;
    // From engine 46, before the land grew.
    expect([sum(plan), sum(patches.filter((p) => p.kind !== 'fish').map((p) => p.cell))]).toEqual([375228, 612924]);
    // Since engine 59 it has no streets before anybody has walked there.
    expect(plan).toContain(Cell.Path);
    expect(terrain.cells).toEqual(plan.map((type) => (type === Cell.Path ? Cell.Grass : type)));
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
        const cell = cellAt(world.terrain, v.x, v.z);
        expect(isWalkableType(world.terrain.cells[cell] ?? Cell.Water)).toBe(true);
      }
    }
    const moved = world.villagers.filter((v, i) => v.x !== start[i]?.[0] || v.z !== start[i]?.[1]);
    expect(moved.length).toBeGreaterThan(VILLAGER_COUNT * 0.9);
    expect(meals).toBeGreaterThan(50);
  });
});

describe('a world that begins with two villages', () => {
  const worlds = SEEDS.flatMap((seed) => [0, 1, 2, 3].map((home) => createWorld(seed, { home, villages: 2 })));

  it('has them in opposite corners, each with all a village has and in reach of the other', () => {
    for (const { seed, terrain, villages, homes, patches } of worlds) {
      const [first, second] = villages.map((v) => v.places) as [VillagePlaces, VillagePlaces];
      expect(partOf(terrain, first.plaza) + partOf(terrain, second.plaza), seed).toBe(3);
      expect(new Set(villages.map((v) => v.name)).size, seed).toBe(2);
      expect(new Set(villages.map((v) => patches[v.granary.patchId]!.cell)).size, seed).toBe(2);
      const reachable = reachableFrom(terrain, first.plaza);
      villages.forEach(({ places, fields }, n) => {
        const { mill, granary, plots, tents, graveyard, campfire } = places;
        expect([plots.length, tents.length, fields.length], seed).toEqual([PLOT_COUNT, TENT_COUNT, 2]);
        expect(homes.filter((h) => h.village === n).length, seed).toBe(TENT_COUNT);
        expect(graveyard.graves.length, seed).toBeGreaterThanOrEqual(VILLAGER_COUNT + MAX_CREATED_VILLAGERS);
        const doors = [mill!, granary!, ...plots, ...tents].map((b) => b.door);
        const edges = places.fields.map((f) => f.edges[0]!);
        for (const cell of [...doors, ...edges, ...campfire.spots, graveyard.graves[0]!.spot])
          expect([reachable[cell], partOf(terrain, cell)], seed).toEqual([1, partOf(terrain, places.plaza)]);
      });
    }
  });

  it('has half the settlers in each, who know nobody in the other and nothing there', () => {
    for (const world of worlds) {
      const { terrain, villagers, villages, patches } = world;
      const people = villages.map((_, n) => villagers.filter((v) => villageNumber(world, v) === n));
      expect(people.map((p) => p.length)).toEqual([VILLAGER_COUNT / 2, VILLAGER_COUNT / 2]);
      people.forEach((own, n) => {
        const part = partOf(terrain, villages[n]!.places.plaza);
        for (const v of own) {
          expect(partOf(terrain, cellAt(terrain, v.x, v.z)), world.seed).toBe(part);
          expect(v.memory.length, world.seed).toBeGreaterThan(0);
          for (const m of v.memory) expect(partOf(terrain, patches[m.patchId]!.cell), world.seed).toBe(part);
          expect(v.mind.beliefs.ties).toEqual([]);
          expect(v.mind.beliefs.lands.every((l) => Object.values(l.days).every((d) => d.count === 0))).toBe(true);
        }
      });
    }
  });

  it('tells of both from the first day', () => {
    const world = worlds[0]!;
    const { name } = world.villages[1]!;
    const even = Array.from({ length: VILLAGER_COUNT / 2 }, (_, i) => 2 * i);
    expect(foundingsOf(world)).toEqual([
      { tick: 0, by: even, coming: 0 },
      { tick: 0, by: even.map((id) => id + 1), coming: 0 },
    ]);
    expect(world.chronicle.entries).toMatchObject([
      { tick: 0, kind: 'founded', people: 25 },
      { tick: 0, kind: 'newVillage', name, people: 25 },
    ]);
    expect(world.villagers[1]!.diary).toEqual([{ tick: 0, kind: 'arrived', village: name }]);
  });
});
