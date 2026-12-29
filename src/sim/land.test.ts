import { describe, expect, it } from 'vitest';
import { clonePlain } from './branches';
import { TICKS_PER_DAY } from './constants';
import { Cell, cellAt, cellDistance, cellI, cellIndex, cellJ, cellX, cellZ, isWalkableType } from './grid';
import { changeLand, type CellChange } from './land';
import { reachableFrom } from './pathfinding';
import { deriveRng, nextFloat, nextInt, type RngState } from './rng';
import { step } from './step';
import { findSpots } from './terrain';
import { Region, type Villager, type World } from './types';
import { createWorld } from './world';

function placeAt({ terrain }: World, v: Villager, cell: number): void {
  v.x = cellX(terrain, cell);
  v.z = cellZ(terrain, cell);
}

/** A rectangle of one kind of ground, some cells from the middle of a part of the land where nobody lives. */
function block(world: World, di: number, dj: number, width: number, depth: number, type: number): CellChange[] {
  const { terrain } = world;
  const { site } = terrain.wilds[0]!;
  return Array.from({ length: width * depth }, (_, k) => ({
    cell: cellIndex(
      terrain,
      cellI(terrain, site) + di + (k % width),
      cellJ(terrain, site) + dj + Math.floor(k / width),
    ),
    type,
  }));
}

/** Open grass there, so that a test says itself what stands on it. */
function clearing(seed = 'riverbend'): World {
  const world = createWorld(seed);
  const all = block(world, -6, -6, 13, 13, Cell.Grass);
  const cells = new Set(all.map((c) => c.cell));
  world.patches = world.patches.filter((p) => !cells.has(p.cell));
  expect(changeLand(world, all)).toBe(true);
  return world;
}

describe('land that changes', () => {
  it('becomes something else, is called something else, and wood is cut where trees stand now', () => {
    const world = clearing();
    const { terrain } = world;
    const [tree] = block(world, 3, 3, 1, 1, Cell.Tree) as [CellChange];
    const beside = [tree.cell - 1, tree.cell + 1, tree.cell - terrain.size, tree.cell + terrain.size];
    expect(terrain.woodcuts.some((c) => beside.includes(c))).toBe(false);

    expect(changeLand(world, [{ ...tree, region: Region.Woods }])).toBe(true);
    expect(terrain.cells[tree.cell]).toBe(Cell.Tree);
    expect(terrain.regions[tree.cell]).toBe(Region.Woods);
    expect(terrain.woodcuts).toEqual(expect.arrayContaining(beside));

    expect(changeLand(world, [{ cell: tree.cell, type: Cell.Grass }])).toBe(true);
    expect(terrain.woodcuts.some((c) => beside.includes(c))).toBe(false);
    // Its name stays until it is given another.
    expect(terrain.regions[tree.cell]).toBe(Region.Woods);
  });

  it('works out the same places as when the land was made, where nothing changed', () => {
    for (const land of ['part', 'wide'] as const) {
      const { terrain, villages } = createWorld('riverbend', { land });
      const { places } = villages[0]!;
      const made = clonePlain({ terrain, places });
      findSpots(terrain, [places], reachableFrom(terrain, places.plaza));
      expect({ terrain, places }).toEqual(made);
    }
  });

  it('stays as it is where there is river, a building, food or somebody, and where it would shut anything in', () => {
    const world = clearing();
    const { terrain, patches, villagers, villages } = world;
    const { plots } = villages[0]!.places;
    const [v, dead] = villagers as [Villager, Villager];
    const [spot, grave] = block(world, 0, 2, 2, 1, Cell.Grass) as [CellChange, CellChange];
    placeAt(world, v, spot.cell);
    Object.assign(dead, { alive: false, task: { kind: 'dead' }, path: [] });
    placeAt(world, dead, grave.cell);
    const { door } = plots[0]!;
    const around = [-1, 0, 1].flatMap((di) => [-1, 0, 1].map((dj) => spot.cell + di + dj * terrain.size));
    const refused: Record<string, CellChange[]> = {
      'a river': [{ cell: terrain.cells.indexOf(Cell.Water), type: Cell.Grass }],
      'a bridge': [{ cell: terrain.bridge[2]!, type: Cell.Grass }],
      'a cottage': [{ cell: plots[0]!.cell, type: Cell.Grass }],
      'a grave': [{ cell: terrain.cells.indexOf(Cell.Grave), type: Cell.Field }],
      'a new river': [{ cell: spot.cell + 4, type: Cell.Water }],
      'a cell off the map': [{ cell: terrain.cells.length, type: Cell.Grass }],
      'a bush': [{ cell: patches[0]!.cell, type: Cell.Path }],
      'somebody standing there': [{ cell: spot.cell, type: Cell.Building }],
      'a body lying there': [{ cell: grave.cell, type: Cell.Building }],
      'a wall round somebody': around.filter((c) => c !== spot.cell).map((cell) => ({ cell, type: Cell.Building })),
      'a door': [{ cell: door, type: Cell.Building }],
      // One cell that can't is enough, and then the others stay too.
      'part of a change': [
        { cell: spot.cell + 4, type: Cell.Field },
        { cell: door, type: Cell.Field },
      ],
    };
    const before = clonePlain(world);
    for (const [what, changes] of Object.entries(refused)) {
      expect(changeLand(world, changes), what).toBe(false);
      expect(world, what).toEqual(before);
    }
    // A path under somebody's feet is no trouble.
    expect(changeLand(world, [{ cell: spot.cell, type: Cell.Path }])).toBe(true);
  });

  it('sends whoever was about to walk there another way', () => {
    const world = clearing();
    const { terrain } = world;
    const v = world.villagers[0]!;
    const row = block(world, -5, 0, 11, 1, Cell.Grass).map((c) => c.cell);
    placeAt(world, v, row[0]!);
    v.path = row.slice(1);
    v.task = { kind: 'wander', destination: row.at(-1)! };

    expect(changeLand(world, block(world, 1, -2, 1, 5, Cell.Building))).toBe(true);
    const way = v.path.slice(v.pathIndex);
    expect(way.at(-1)).toBe(row.at(-1));
    expect(way.every((c) => isWalkableType(terrain.cells[c]!))).toBe(true);
    expect(way).not.toEqual(row.slice(1));

    // And if there is no getting there any more, it thinks again.
    expect(changeLand(world, block(world, 5, 0, 1, 1, Cell.Building))).toBe(true);
    expect(v.task.kind).toBe('idle');
    expect(v.path).toEqual([]);
  });

  it('lets whoever was cutting a tree think again once it is gone', () => {
    const world = clearing();
    const [tree] = block(world, 3, 3, 1, 1, Cell.Tree) as [CellChange];
    expect(changeLand(world, [tree])).toBe(true);
    const [cutting, coming, elsewhere] = world.villagers as [Villager, Villager, Villager];
    placeAt(world, cutting, tree.cell - 1);
    cutting.task = { kind: 'chop', destination: tree.cell - 1, untilTick: world.tick + 5 };
    placeAt(world, coming, tree.cell - 4);
    coming.path = [tree.cell - 3, tree.cell - 2, tree.cell - 1];
    coming.task = { kind: 'gather', destination: tree.cell - 1, untilTick: null };
    const far = world.terrain.woodcuts.find((c) => cellDistance(world.terrain, c, tree.cell) > 20)!;
    placeAt(world, elsewhere, far);
    elsewhere.task = { kind: 'chop', destination: far, untilTick: world.tick + 5 };
    expect(changeLand(world, [{ cell: tree.cell, type: Cell.Grass }])).toBe(true);
    expect([cutting, coming, elsewhere].map((v) => v.task.kind)).toEqual(['idle', 'idle', 'chop']);
    expect(coming.path).toEqual([]);
  });

  /** A village whose land changes in ten places a day, anywhere. How many of the changes were made. */
  function unrest(world: World, rng: RngState, days: number, watch: (world: World) => void): number {
    const { terrain } = world;
    const kinds = [Cell.Grass, Cell.Path, Cell.Tree, Cell.Rock, Cell.Building, Cell.Field, Cell.Grave];
    let made = 0;
    for (let t = 0; t < days * TICKS_PER_DAY; t++) {
      if (t % 6 === 0) {
        const [width, depth] = [1 + nextInt(rng, 5), 1 + nextInt(rng, 4)];
        const type = kinds[nextInt(rng, kinds.length)]!;
        // Half of them where people are, the rest anywhere.
        const v = world.villagers[nextInt(rng, world.villagers.length)]!;
        const near = cellAt(terrain, v.x, v.z) + nextInt(rng, 9) - 4 + (nextInt(rng, 9) - 4) * terrain.size;
        const from = nextFloat(rng) < 0.5 ? near : nextInt(rng, terrain.cells.length);
        const cells = Array.from({ length: width * depth }, (_, k) => ({
          cell: from + (k % width) + Math.floor(k / width) * terrain.size,
          type,
        }));
        if (changeLand(world, cells)) made++;
      }
      step(world);
      watch(world);
    }
    return made;
  }

  it('never has anybody walk through what was built, or shut in', () => {
    for (const seed of ['unrest-1', 'unrest-2']) {
      const made = unrest(
        createWorld(seed),
        deriveRng(seed, 'test'),
        8,
        ({ terrain, villages, villagers, patches, tick }) => {
          for (const v of villagers.filter((v) => v.alive))
            expect(isWalkableType(terrain.cells[cellAt(terrain, v.x, v.z)]!), `${seed}: ${v.name} at ${tick}`).toBe(
              true,
            );
          if (tick % 30 !== 0) return;
          const { plaza, plots, tents } = villages[0]!.places;
          const reachable = reachableFrom(terrain, plaza);
          for (const c of [...plots, ...tents].map((h) => h.door)) expect(reachable[c]).toBe(1);
          for (const p of patches) if (p.active) expect(reachable[p.cell]).toBe(1);
        },
      );
      expect(made).toBeGreaterThan(20);
    }
  });

  it('is kept in a copy of the world, which lives on in the same way, and is the same the second time', () => {
    const live = (world: World, days: number, name: string) =>
      unrest(world, deriveRng('riverbend', name), days, () => {});
    const [one, other] = [createWorld('riverbend'), createWorld('riverbend')];
    live(one, 3, 'first');
    live(other, 3, 'first');
    expect(other).toEqual(one);
    expect(one.terrain.cells).not.toEqual(createWorld('riverbend').terrain.cells);
    const copy = clonePlain(one);
    live(one, 3, 'then');
    live(copy, 3, 'then');
    expect(copy).toEqual(one);
  });
});
