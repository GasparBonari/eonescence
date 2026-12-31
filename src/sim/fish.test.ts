import { describe, expect, it } from 'vitest';
import { bushChance, roomFor } from './bushes';
import { applyCommand } from './commands';
import { FEW_FISH, FISH_CAPACITY, FISH_TICKS, MANY_FISH, TICKS_PER_DAY, YEAR_DAYS } from './constants';
import { bites, fishGrowth, waterBeside } from './fish';
import { regrowPatches } from './food';
import { Cell, cellX, cellZ } from './grid';
import { networkValues } from './learning';
import { reachableFrom } from './pathfinding';
import { step } from './step';
import { talk } from './talk';
import { partOf } from './terrain';
import { FORAGE_ACTIONS, type FoodPatch, type Season, type Villager, type World } from './types';
import { resolveClaims, sense } from './villager';
import { createWorld } from './world';

const poolsOf = (world: World) => world.patches.filter((p) => p.kind === 'fish');
const summer = (seed = 'riverbend', startSeason: Season = 'summer') => createWorld(seed, { startSeason });

/** Puts someone at the pool, there to fish. */
function sendFishing(world: World, v: Villager, pool: FoodPatch): void {
  v.x = cellX(world.terrain, pool.cell);
  v.z = cellZ(world.terrain, pool.cell);
  v.hunger = 60;
  v.path = [];
  v.pathIndex = 0;
  v.memory = [{ patchId: pool.id, portionsSeen: pool.portions, tickSeen: world.tick }];
  const senses = sense(world, v);
  v.learning.pending = {
    decision: {
      tick: world.tick,
      band: 'high',
      hunger: 60,
      valid: [...FORAGE_ACTIONS],
      expected: ['fish'],
      values: networkValues(v.learning, senses),
      senses,
      parts: null,
      action: 'fish',
      random: false,
    },
    startHunger: 60,
    healthLost: 0,
    portions: 0,
    food: null,
    sickness: 0,
    startIllness: 0,
  };
  v.task = {
    kind: 'forage',
    patchId: pool.id,
    destination: pool.cell,
    secondHelping: false,
    seen: { portionsSeen: pool.portions, tickSeen: world.tick },
  };
}

/** Until the cast is over. */
function cast(world: World): void {
  for (let t = 0; t <= FISH_TICKS; t++) {
    resolveClaims(world);
    world.tick += 1;
  }
}

/** How likely a cast is to bring a fish, over many people and moments. */
function chanceIn(world: World, portions: number): number {
  const pool = { ...poolsOf(world)[0]!, portions };
  let caught = 0;
  for (let t = 0; t < 40; t++) for (const v of world.villagers) if (bites({ ...world, tick: t }, v, pool)) caught += 1;
  return caught / (40 * world.villagers.length);
}

describe('the pools', () => {
  it('are one to each part of the land, full, on a bank people can get to, and nobody has heard of them', () => {
    for (let k = 0; k < 12; k++) {
      const world = createWorld(`pools-${k}`);
      const { terrain, patches, villages, villagers } = world;
      const pools = poolsOf(world);
      const reachable = reachableFrom(terrain, villages[0]!.places.plaza);
      expect(new Set(pools.map((p) => partOf(terrain, p.cell))).size).toBe(4);
      for (const p of pools) {
        expect(p.portions).toBe(FISH_CAPACITY);
        expect(terrain.cells[p.cell]).toBe(Cell.Grass);
        expect(waterBeside(terrain, p.cell)).toBeDefined();
        expect(reachable[p.cell]).toBeTruthy();
        expect(patches.filter((o) => o.cell === p.cell)).toEqual([p]);
        expect(villagers.some((v) => v.memory.some((m) => m.patchId === p.id))).toBe(false);
      }
      for (const v of villagers) expect(networkValues(v.learning, sense(world, v)).fish).toBe(0);
    }
  });

  it('give a fish to whoever tries while they are half full, and to fewer the emptier they are', () => {
    const world = summer();
    expect(chanceIn(world, FISH_CAPACITY)).toBe(1);
    expect(chanceIn(world, FISH_CAPACITY / 2)).toBe(1);
    expect(chanceIn(world, FISH_CAPACITY / 4)).toBeCloseTo(0.5, 1);
    expect(chanceIn(world, 1)).toBeLessThan(0.1);
    expect(chanceIn(summer('riverbend', 'winter'), FISH_CAPACITY)).toBeCloseTo(0.5, 1);
  });

  it('are three quarters full again within a year if left alone with two fish, and the chronicle says so', () => {
    const world = createWorld('riverbend');
    const pool = poolsOf(world)[0]!;
    pool.portions = 2;
    pool.caught!.few = true;
    let days = 0;
    while (pool.portions < MANY_FISH * FISH_CAPACITY && days < 2 * YEAR_DAYS) {
      for (let t = 0; t < TICKS_PER_DAY; t++) {
        regrowPatches(world);
        world.tick += 1;
      }
      days += 1;
    }
    expect(days).toBeLessThan(YEAR_DAYS);
    expect(world.chronicle.entries.filter((e) => e.kind === 'pool')).toMatchObject([
      { few: false, portions: 0, village: world.villages[0]!.name },
    ]);
    expect(pool.caught!.few).toBe(false);
  });

  it('fill fastest half full, not at all in a drought or beyond what they hold, and a few fish always come', () => {
    const world = summer();
    const growth = (portions: number) => fishGrowth(world, { ...poolsOf(world)[0]!, portions });
    expect(growth(0)).toBeGreaterThan(0);
    expect(growth(30)).toBeGreaterThan(growth(10));
    expect(growth(30)).toBeGreaterThan(growth(50));
    expect(growth(FISH_CAPACITY)).toBe(0);
    applyCommand(world, { type: 'setWeather', weather: 'drought' });
    expect(growth(30)).toBe(0);
  });
});

describe('fishing', () => {
  it('takes a while, feeds like the good berry, and makes nobody ill', () => {
    const world = summer();
    const pool = poolsOf(world)[0]!;
    const v = world.villagers[3]!;
    sendFishing(world, v, pool);
    for (let t = 0; t < FISH_TICKS; t++) {
      resolveClaims(world);
      world.tick += 1;
    }
    expect(v.task.kind).toBe('forage');
    expect(pool.portions).toBe(FISH_CAPACITY);
    resolveClaims(world);
    expect(v.task.kind).toBe('eat');
    expect(v.hunger).toBe(25);
    expect(v.sick).toBeNull();
    expect(pool.portions).toBe(FISH_CAPACITY - 1);
    expect(pool.caught!.portions).toBe(1);
  });

  it('is learned of by who fishes and who looks on: each cast for nothing lowers what they expect', () => {
    const world = summer();
    const pool = poolsOf(world)[0]!;
    const [v, onlooker] = [world.villagers[3]!, world.villagers[4]!];
    const expected = ({ mind }: Villager) => bushChance(mind.beliefs.bushes.fish, pool.portions, 0, roomFor('fish'));
    pool.portions = 1;
    const before = [v, onlooker].map(expected);
    while (v.learning.tries.high.fish < 4) {
      pool.portions = 1;
      sendFishing(world, v, pool);
      Object.assign(onlooker, { x: v.x, z: v.z, task: { kind: 'idle', untilTick: Infinity } });
      cast(world);
    }
    expect(v.events.at(-1)).toMatchObject({ kind: 'emptyPatch', food: 'fish' });
    expect(expected(v)).toBeLessThan(before[0]! - 0.2);
    expect(expected(onlooker)).toBeLessThan(before[1]!);
    expect(onlooker.learning.seenFailed.fish).toBe(4);
  });

  it('is told of by whoever has done it more often', () => {
    const world = summer();
    const [teller, listener] = [world.villagers[3]!, world.villagers[4]!];
    for (const v of world.villagers) if (v !== teller && v !== listener) v.alive = false;
    Object.assign(listener, { x: teller.x, z: teller.z });
    teller.learning.tries.low.fish = 9;
    for (let t = 0; t < TICKS_PER_DAY; t++) {
      talk(world, teller);
      world.tick += 1;
    }
    expect(listener.learning.heard.fish).toMatchObject({ by: teller.id });
  });

  it('is written down when a pool is down to a quarter, with what was caught there', () => {
    const world = summer();
    const pool = poolsOf(world)[0]!;
    pool.portions = FEW_FISH * FISH_CAPACITY + 1;
    pool.caught!.portions = 44;
    for (let k = 0; k < 20 && !pool.caught!.few; k++) {
      sendFishing(world, world.villagers[k]!, pool);
      cast(world);
    }
    expect(world.chronicle.entries.filter((e) => e.kind === 'pool')).toMatchObject([
      { few: true, since: 0, portions: 45, people: world.villagers.length, village: world.villages[0]!.name },
    ]);
  });

  it('comes about by itself', () => {
    const world = createWorld('p54-6');
    for (let t = 0; t < 12 * TICKS_PER_DAY; t++) step(world);
    expect(
      world.villagers.reduce((n, v) => n + v.learning.tries.low.fish + v.learning.tries.high.fish, 0),
    ).toBeGreaterThan(0);
    const first = world.chronicle.entries.find((e) => e.kind === 'discovery' && e.what === 'fish');
    expect(world.villagers.find((v) => v.alive && first && 'by' in first && v.id === first.by)?.diary).toContainEqual(
      expect.objectContaining({ kind: 'ate', food: 'fish' }),
    );
  });
});
