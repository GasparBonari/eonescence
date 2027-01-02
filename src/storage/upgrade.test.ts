import { describe, expect, it } from 'vitest';
import {
  BODY_TRAITS,
  ADULT_YEARS,
  createLands,
  createNature,
  ELDER_YEARS,
  ENGINE_VERSION,
  FISH_CAPACITY,
  OLD_YEARS,
  PART_SIZE,
  PATH_GONE_AT,
  PATH_HOLDS,
  YEAR_DAYS,
  yearsOld,
  everyDeath,
  everyone,
  foundingsOf,
  genesBehind,
  homePart,
  inherit,
  isBaby,
  isCatching,
  isInside,
  JOBS,
  lifeOf,
  lifeOfAncestor,
  middle,
  networkValues,
  sense,
  step,
  TICKS_PER_DAY,
  TRAIT_KEYS,
  treeOf,
  VILLAGER_COUNT,
  validActions,
  waysOf,
  worldStats,
  worthSoFar,
  type Villager,
  type World,
} from '../sim';
import { bridgesOf } from '../sim/bridges';
import { Cell, cellX, cellZ } from '../sim/grid';
import { careFor } from '../sim/ties';
import { perceive } from '../sim/villager';
import { fell } from '../sim/woods';
import { addNewborn } from '../sim/world';
import { worldFromText, worldToText } from './kept/format';
import { keptVillage } from './kept/recipe';
import { bringUpToDate, OLDEST_VERSION, STEPS } from './upgrade';

/** The kept saves, by file name: `35-diaries` is what version 35 left when diaries were the last thing new in it. */
const files = Object.entries(
  import.meta.glob<string>('./kept/*.json.gz', { query: '?url&inline', import: 'default', eager: true }),
).map(([path, data]) => ({ name: path.replace(/^.*\/|\.json\.gz$/g, ''), data }));

async function kept(name: string): Promise<World> {
  const packed = await fetch(files.find((f) => f.name === name)!.data);
  return worldFromText(await new Response(packed.body!.pipeThrough(new DecompressionStream('gzip'))).text());
}

/** Every number in a world, wherever it is, is one: nothing a step forgot was reckoned with. */
function expectSound(value: unknown, path: string): void {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`${path} is ${value}`);
  if (typeof value !== 'object' || value === null) return;
  for (const [key, inside] of Object.entries(value)) expectSound(inside, `${path}.${key}`);
}

/** A world as text whatever order its fields were written in, which says nothing about the village. */
const inOrder = (world: World): string =>
  JSON.stringify(JSON.parse(worldToText(world)), (_, value: unknown) =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  );

/** A child for a village of an older version. Being born is today's engine, and that asks for a map's size, its open land and a world's villages: older ones didn't say. */
function bornInto(world: World, parents: [Villager, Villager]): Villager {
  const terrain = { ...world.terrain, size: PART_SIZE, wilds: [] };
  // And for a pair of every gene there is today.
  for (const p of parents) Object.assign(p, { genes: { ...genesBehind(world.seed, p.id, p), ...p.genes } });
  // The same people, so the child is among them.
  return addNewborn({ ...world, terrain, villages: [{ places: terrain }] } as unknown as World, parents);
}

function live(world: World, days: number): void {
  for (let i = 0; i < days * TICKS_PER_DAY; i++) step(world);
}

describe('kept saves', () => {
  it('has a step from every engine version to the next, in words too, and a save of each', () => {
    for (let version = OLDEST_VERSION; version <= ENGINE_VERSION; version++) {
      if (version < ENGINE_VERSION) expect(STEPS[version]?.what, `a step from ${version}`).toMatch(/^[A-Z].*\.$/);
      expect(
        files.some((f) => f.name.startsWith(`${version}-`)),
        `a kept save of version ${version}: npm run keep-save -- <what is new>`,
      ).toBe(true);
    }
  });

  it('lets villages from before the land grew keep their valley', async () => {
    for (const { name } of files.filter((f) => Number.parseInt(f.name) < 47)) {
      const world = await kept(name);
      const cells = world.terrain.cells.slice();
      bringUpToDate(world);
      expect(world.terrain, name).toMatchObject({ size: PART_SIZE, wilds: [] });
      expect(world.terrain.cells, name).toEqual(cells);
      expect(cells, name).toHaveLength(PART_SIZE * PART_SIZE);
    }
  });

  it.each(files.map((f) => f.name))('opens %s, and the village lives on', async (name) => {
    const world = await kept(name);
    const [alive, dead] = [world.villagers.filter((v) => v.alive).length, everyDeath(withRecords(world)).length];
    const from = world.engineVersion;
    expect(name.startsWith(`${from}-`)).toBe(true);
    expect(bringUpToDate(world)).toHaveLength(ENGINE_VERSION - from);
    expect(world.engineVersion).toBe(ENGINE_VERSION);

    // Nobody was lost, and everyone's life can still be read.
    expect(world.villagers.filter((v) => v.alive)).toHaveLength(alive);
    expect(everyDeath(world)).toHaveLength(dead);
    expect(everyone(world).map((p) => p.id)).toEqual(Array.from({ length: alive + dead }, (_, id) => id));
    const lives = [
      ...world.villagers.map((v) => lifeOf(world, v)),
      ...world.ancestors.map((a) => lifeOfAncestor(world, a)),
    ];
    expect(lives.every((life) => life.diary.length > 0)).toBe(true);
    expect(foundingsOf(world).flatMap((f) => (f?.tick === 0 ? f.by : []))).toHaveLength(VILLAGER_COUNT);
    // Whoever goes by the herb that heals can be followed back, however little its village wrote down.
    const { knowers } = treeOf(world, 'herbs');
    const goBy = (v: Villager) =>
      v.alive && !isBaby(v, world.tick) && v.mind.beliefs.herbRelief[world.herbs.heals].count > 0;
    expect(knowers.flatMap((k) => (k.now === 'dead' ? [] : k.id)).sort((a, b) => a - b)).toEqual(
      world.villagers.filter(goBy).map((v) => v.id),
    );
    const untold = knowers.filter((k, i) => k.how === 'heard' && !knowers.slice(0, i).some((x) => x.id === k.from));
    expect(untold).toEqual([]);

    live(world, 5);
    expectSound(world, 'world');
    expect(worldStats(world).alive).toBeGreaterThan(alive / 2);
  });

  it('keeps what a world of today is: one is exactly what today’s engine makes', async () => {
    const today = keptVillage();
    const ofToday = await Promise.all(
      files.filter((f) => f.name.startsWith(`${ENGINE_VERSION}-`)).map(async (f) => inOrder(await kept(f.name))),
    );
    expect(
      ofToday.includes(inOrder(today)),
      'The engine makes another world than any kept save of this version. If a rule changed, raise ENGINE_VERSION, ' +
        'add its step and keep a save. If a world only holds something new, fill it in for older saves (upgrade.ts) and keep one.',
    ).toBe(true);
  });

  it('goes on with a village from before the buried had records as if they always had', async () => {
    const [before, after] = [await kept('35-recent-work'), await kept('35-ancestors')];
    for (const world of [before, after]) {
      bringUpToDate(world);
      live(world, 5);
    }
    expect(before.villagers).toEqual(after.villagers);
    expect(before.deaths).toEqual(after.deaths);
    expect(before.ancestors.map((a) => lifeOfAncestor(before, a).diary)).toEqual(
      after.ancestors.map((a) => lifeOfAncestor(after, a).diary),
    );
  });
});

describe('a world from before it could hold more than one village', () => {
  it('becomes exactly what it would have been, its homes and graves in the one it is', async () => {
    const [before, after] = [await kept('47-wide-valley'), await kept('47-villages')];
    expect(before).not.toHaveProperty('villages');
    expect(everyDeath(before).some((d) => d.grave)).toBe(true);
    expect(bringUpToDate(before, STEPS, 47)).toEqual([]);
    expect(inOrder(before)).toBe(inOrder(after));
  });
});

describe('the chronicle of a village saved before there was one', () => {
  it('tells what its records still do, and begins now with the rest', async () => {
    const [before, after] = [await kept('35-ancestors'), await kept('35-chronicle')];
    for (const world of [before, after]) bringUpToDate(world);
    // The same village, which had a chronicle all along.
    const recorded = ['founded', 'discovery', 'built', 'died', 'you'];
    expect(before.chronicle.entries).toEqual(after.chronicle.entries.filter((e) => recorded.includes(e.kind)));
    expect(before.chronicle.since).toBe(before.tick);
    live(before, 12);
    live(after, 12);
    const season = (world: World) => world.chronicle.entries.filter((e) => e.kind === 'season').at(-1);
    expect(season(before)).toEqual({ ...season(after), fellIll: null });
  });
});

describe('ages in a village from before there were any', () => {
  it('are given to the living, never less than their time here, and to none of the dead', async () => {
    const world = await kept('35-chronicle');
    const arrived = new Map(world.villagers.map((v) => [v.id, v.diary[0]!.tick]));
    const died = everyDeath(world).map((d) => d.id);
    bringUpToDate(world);
    for (const p of everyone(world)) if (died.includes(p.id)) expect(p.born).toBeNull();
    for (const v of world.villagers.filter((v) => v.alive)) {
      const years = yearsOld(v, world.tick)!;
      expect(years).toBeGreaterThanOrEqual(ADULT_YEARS);
      expect(years * YEAR_DAYS * TICKS_PER_DAY).toBeGreaterThanOrEqual(world.tick - arrived.get(v.id)!);
      expect(years).toBeGreaterThanOrEqual(v.elder ? ELDER_YEARS[0] : ADULT_YEARS);
      expect(years).toBeLessThan(ELDER_YEARS[1]);
      // Nobody dies of age as the village opens.
      expect(world.tick - v.born!).toBeLessThan(v.lifespan);
    }
  });

  it('leave nobody too old to live on, however long the village has stood', async () => {
    const world = await kept('35-chronicle');
    // Twelve years later, as far as anybody's age goes.
    (world as { tick: number }).tick += 12 * YEAR_DAYS * TICKS_PER_DAY;
    bringUpToDate(world);
    const ages = world.villagers.filter((v) => v.alive).map((v) => yearsOld(v, world.tick)!);
    expect(Math.min(...ages)).toBeGreaterThanOrEqual(OLD_YEARS);
    expect(Math.max(...ages)).toBeLessThan(ELDER_YEARS[1]);
  });
});

describe('company in a village from before anybody needed it', () => {
  it('begins as the village opens: nobody is lonely yet, and nobody knows whom they like', async () => {
    const world = await kept('36-ages');
    bringUpToDate(world);
    for (const v of world.villagers) {
      expect(v).toMatchObject({ company: 100, companion: null, nature: createNature(world.seed, v.id) });
      expect(v.mind.beliefs.ties).toEqual([]);
    }
    for (const a of world.ancestors) {
      const life = lifeOfAncestor(world, a);
      expect([life.closest, life.timeSpent.visit]).toEqual([[], 0]);
    }
    live(world, 20);
    const living = world.villagers.filter((v) => v.alive);
    expect(living.filter((v) => v.company < 100).length).toBeGreaterThan(living.length / 2);
    expect(living.some((v) => v.timeSpent.visit > 0)).toBe(true);
    expect(living.some((v) => v.mind.beliefs.ties.length > 1)).toBe(true);
  });
});

describe('ties in a village from before there were any', () => {
  it('begin with what people knew of each other’s company, the buried too', async () => {
    const world = await kept('37-company');
    type Known = { id: number; mean: number; count: number };
    type Close = { id: number; perDay: number; days: number };
    const knew = world.villagers.map((v) => (v.mind.beliefs.company as unknown as { people: Known[] }).people);
    const were = world.ancestors.map((a) => lifeOfAncestor(world, a).closest as unknown as Close[]);
    expect(knew.flat().length).toBeGreaterThan(100);
    expect(were.flat().length).toBeGreaterThan(0);
    bringUpToDate(world);
    world.villagers.forEach((v, i) => {
      expect(v.mind.beliefs.ties).toEqual(knew[i]!.map(({ id, mean, count }) => ({ id, company: { mean, count } })));
      expect(v.mind.beliefs.company).not.toHaveProperty('people');
    });
    world.ancestors.forEach((a, i) =>
      expect(lifeOfAncestor(world, a).closest).toEqual(
        were[i]!.map(({ id, perDay, days }) => ({ id, company: { mean: perDay, count: days } })),
      ),
    );
  });
});

describe('caring in a village from before it followed the tie', () => {
  it('goes by what everyone has been worth to them until then', async () => {
    const world = await kept('38-ties');
    const cares = (v: World['villagers'][number]) => v.mind.beliefs.ties.map((t) => careFor(world, v, t.id));
    expect(world).not.toHaveProperty('careByTie');
    bringUpToDate(world);
    for (const v of world.villagers) {
      const stranger = careFor(world, v, -1);
      v.mind.beliefs.ties.forEach((t, i) => expect(Math.sign(cares(v)[i]! - stranger)).toBe(Math.sign(worthSoFar(t))));
    }
    expect(world.villagers.flatMap((v) => v.mind.beliefs.ties).length).toBeGreaterThan(100);
  });
});

describe('food choices in a village from before drops were one', () => {
  it('leaves what everyone has learned as it was, and nobody knows a thing about food drops', async () => {
    const world = await kept('49-own-choice');
    const senses = Array.from({ length: 12 }, (_, i) => (i + 1) / 13);
    const expects = (extra: number[]) =>
      world.villagers.map((v) => {
        const { amber, violet, explore, granary } = networkValues(v.learning, [...senses, ...extra]);
        return [amber, violet, explore, granary];
      });
    const before = expects([]);
    expect(before.flat().some((value) => value !== 0)).toBe(true);
    bringUpToDate(world);
    expect(expects([0.7])).toEqual(before);
    for (const v of world.villagers) expect(networkValues(v.learning, [...senses, 0.7]).drop).toBe(0);
    const buried = world.ancestors.map((a) => lifeOfAncestor(world, a).learning);
    expect(buried.length).toBeGreaterThan(0);
    for (const l of buried) expect([l.tries.low.drop, l.seen.high.drop, l.seenFailed.granary]).toEqual([0, 0, 0]);
  });
});

describe('living elsewhere in a village from before anybody could leave', () => {
  it('begins with nobody knowing what the land is like, and they find out from then on', async () => {
    const world = await kept('50-own-food');
    bringUpToDate(world);
    for (const v of world.villagers) {
      expect(v.mind).toMatchObject({ move: null, settled: null, lostBefore: v.healthLost });
      expect(v.mind.beliefs.lands).toEqual(createLands(world.terrain));
    }
    live(world, 3);
    const home = homePart(world, world.villagers[0]!);
    // All but those who were far from home that morning.
    const up = world.villagers.filter((v) => v.alive && !isBaby(v, world.tick));
    const know = up.filter((v) => v.mind.beliefs.lands[home]!.days.winter.count > 1);
    expect(know.length).toBeGreaterThan(up.length * 0.8);
  });

  it('is nothing to think about in the smaller valley', async () => {
    const world = await kept('46-winter-ends');
    bringUpToDate(world);
    live(world, 5);
    for (const v of world.villagers) expect([v.mind.beliefs.lands, v.mind.move]).toEqual([[], null]);
  });

  it('has a kept save with two villages in it', async () => {
    const world = await kept('51-leaving');
    expect(world.villages).toHaveLength(2);
    expect(world.villagers.some((v) => v.alive && world.homes[v.home]!.village === 1)).toBe(true);
  });
});

describe('villages from before it was kept which stand empty', () => {
  it('are lived in, or empty from now on if nobody does, which falls apart a year later', async () => {
    const world = await kept('51-leaving');
    for (const v of world.villagers) if (world.homes[v.home]!.village === 1) v.home = 0;
    bringUpToDate(world);
    expect(world.villages.map((v) => v.empty)).toEqual([null, world.tick - 1]);
    const told = world.chronicle.entries.length;
    live(world, 1);
    // Nobody knows when it was left, so the chronicle has nothing to tell of it.
    expect(world.chronicle.entries.slice(told).filter((e) => e.kind === 'emptied')).toEqual([]);
  });

  it('has a kept save with an empty village in it', async () => {
    const world = await kept('52-ruins');
    expect(world.villages.slice(0, 3).map((v) => v.empty !== null)).toEqual([false, false, true]);
    expect(world.chronicle.entries.filter((e) => e.kind === 'emptied')).toHaveLength(1);
  });
});

describe('woods from before a tree could be felled for good', () => {
  it('stand as they stood, and lose their first tree from then on', async () => {
    const world = await kept('52-ruins');
    const before = [...world.terrain.cells];
    bringUpToDate(world);
    expect([world.felled, world.terrain.undergrowth]).toEqual([[], world.terrain.woodcuts]);
    expect([...world.terrain.cells]).toEqual(before);
    fell(world, world.terrain.woodcuts[0]!);
    expect(world.felled).toHaveLength(1);
    expect(world.terrain.woodcuts.length).toBeLessThan(world.terrain.undergrowth.length);
  });

  it('has a kept save with stumps in it', async () => {
    const world = await kept('53-woods');
    expect(world.felled.length).toBeGreaterThan(0);
    for (const { cell } of world.felled) expect([Cell.Stump, Cell.Sapling]).toContain(world.terrain.cells[cell]);
  });
});

describe('planting in a village from before people did', () => {
  it('begins with nothing dug and nothing known of what it brings', async () => {
    const world = await kept('53-woods');
    bringUpToDate(world);
    expect(world.patches.some((p) => p.planted)).toBe(false);
    for (const v of world.villagers) {
      const { planting, workTicks } = v.mind.beliefs;
      for (const fact of [planting.bush, planting.field, workTicks.plantBush, workTicks.clearField])
        expect(fact.count).toBe(0);
    }
    for (const a of world.ancestors) expect(lifeOfAncestor(world, a).timeSpent.plantBush).toBe(0);
    live(world, 2);
    expect(world.villages[0]!.digging.bush).not.toBeNull();
  });

  it('has a kept save in which some have been planted', async () => {
    const world = await kept('54-planting');
    expect(world.patches.some((p) => p.planted)).toBe(true);
  });
});

describe('fields in a village from before they tired', () => {
  it('begin on fresh ground, and tire from today on', async () => {
    const world = await kept('54-planting');
    bringUpToDate(world);
    const fields = () => world.villages.flatMap((v) => v.fields);
    expect(fields().length).toBeGreaterThan(0);
    for (const f of fields())
      expect(f).toMatchObject({ soil: 1, worn: false, reaped: { since: world.tick, portions: 0 } });
    for (const f of fields()) f.grain = 12;
    const { granary } = world.villages[0]!;
    world.patches[granary.patchId]!.portions = 0;
    live(world, 3);
    expect(Math.min(...fields().map((f) => f.soil))).toBeLessThan(1);
  });

  it('has a kept save in which one is tired', async () => {
    const world = await kept('55-soil');
    expect(Math.min(...world.villages.flatMap((v) => v.fields).map((f) => f.soil))).toBeLessThan(0.9);
  });
});

describe('fish in a village from before there were any', () => {
  it('fill a pool in every part of the land, and whoever sees one can go fishing', async () => {
    const world = await kept('55-soil');
    const before = world.villagers.map((v) => networkValues(v.learning, sense(world, v)));
    bringUpToDate(world);
    const pools = world.patches.filter((p) => p.kind === 'fish');
    expect(pools).toHaveLength(1 + world.terrain.wilds.length);
    for (const p of pools) {
      expect(p.portions).toBe(FISH_CAPACITY);
      expect(world.terrain.cells[p.cell]).toBe(Cell.Grass);
      expect(world.patches.filter((o) => o.active && o.cell === p.cell)).toEqual([p]);
      expect(world.patches[p.id]).toBe(p);
    }
    // What they think of the rest is as it was.
    world.villagers.forEach((v, k) => {
      const now = networkValues(v.learning, sense(world, v));
      expect(now.fish).toBe(0);
      for (const a of ['amber', 'violet', 'explore', 'granary', 'drop'] as const)
        expect(now[a]).toBeCloseTo(before[k]![a]);
    });
    const v = world.villagers.find((v) => v.alive && !isBaby(v, world.tick))!;
    expect(validActions(world, v)).not.toContain('fish');
    Object.assign(v, { x: cellX(world.terrain, pools[0]!.cell), z: cellZ(world.terrain, pools[0]!.cell) });
    perceive(world, v);
    expect(validActions(world, v)).toContain('fish');
  });

  it('has a kept save in which some have been caught', async () => {
    const world = await kept('56-fish');
    expect(world.patches.some((p) => p.caught && p.caught.portions > 0)).toBe(true);
  });
});

describe('streets in a village from before people trod their own paths', () => {
  it('are there still, and grow over from now on where nobody walks', async () => {
    const world = await kept('58-room');
    const streets = () => world.terrain.cells.reduce((n, type) => n + Number(type === Cell.Path), 0);
    const drawn = streets();
    bringUpToDate(world);
    expect(streets()).toBe(drawn);
    const nothing = { mean: 0, count: 0 };
    for (const { mind } of world.villagers)
      expect(mind.beliefs.pace).toEqual({ road: nothing, path: nothing, open: nothing });
    const was = world.terrain.cells.slice();
    live(world, PATH_HOLDS - PATH_GONE_AT + 1);
    const { cells } = world.terrain;
    // The road beyond the villages first of all, but not all of the streets.
    const left = was.reduce((n, type, c) => n + Number(type === Cell.Path && cells[c] === Cell.Path), 0);
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThan(drawn / 2);
  });

  it('have none left in a kept save, only what people have trodden', async () => {
    const world = await kept('59-trodden-paths');
    expect(world.terrain.cells).toContain(Cell.Path);
    expect(world.villagers.some((v) => v.mind.beliefs.pace.path.count > 0)).toBe(true);
  });
});

describe('people from before they could go and see someone in another village', () => {
  it('have never been on such a trip, and know nothing of what one is worth', async () => {
    const world = await kept('59-trodden-paths');
    bringUpToDate(world);
    for (const { mind, timeSpent } of world.villagers) {
      expect(mind.trip).toBeNull();
      expect(mind.beliefs.trips).toEqual({ mean: 0, count: 0 });
      expect(timeSpent.travel).toBe(0);
    }
  });

  it('has a kept save in which some have been on one', async () => {
    const world = await kept('60-visits');
    expect(world.villagers.some((v) => v.mind.beliefs.trips.count > 0)).toBe(true);
    expect(world.villagers.some((v) => v.diary.some((e) => e.kind === 'visited' && e.village))).toBe(true);
  });
});

describe('a village from before people could build bridges', () => {
  it('has begun none, and nobody knows of a way round nor of roads', async () => {
    const world = await kept('61-two-villages');
    bringUpToDate(world);
    expect(world.villages.every((v) => v.crossing === null)).toBe(true);
    for (const { mind, timeSpent } of world.villagers) {
      expect(mind.rounds).toEqual([]);
      expect(mind.beliefs.pace.road.count + mind.beliefs.workTicks.buildBridge.count + timeSpent.buildBridge).toBe(0);
    }
    live(world, 30);
    expect(world.villagers.some((v) => v.mind.rounds.length > 0)).toBe(true);
  });

  it('has a kept save with a road, and a bridge that people built', async () => {
    const world = await kept('62-roads-and-bridges');
    expect(world.terrain.cells).toContain(Cell.Road);
    expect(bridgesOf(world.terrain).length).toBeGreaterThan(1 + world.terrain.wilds.length);
  });
});

describe('a village from before anyone counted where its people gather and what they do', () => {
  it('counts from the day it is opened on', async () => {
    const world = await kept('62-roads-and-bridges');
    expect(world.villages[0]).not.toHaveProperty('gathered');
    bringUpToDate(world);
    expect(world.villages.map((v) => v.gathered)).toEqual(world.villages.map(() => [[]]));
    expect(world.villages[0]!.ways).toMatchObject([{ since: world.tick, time: 0 }]);
    live(world, 3);
    expect(worldStats(world).villages[0]!.land.share).toBeGreaterThan(0);
    expect(waysOf(world)[0]!.done.amber).toBeGreaterThan(0);
  });
});

describe('a village from before homes could be too full', () => {
  it('gets a plot more once all it had have a cottage, and nobody knows what sharing a bed costs', async () => {
    const world = await kept('57-catching');
    bringUpToDate(world);
    for (const { mind } of world.villagers) expect(mind.beliefs.restShared).toEqual({ mean: 0, count: 0 });
    const { plots } = world.villages[0]!;
    const before = plots.length;
    for (const p of plots) p.built = true;
    live(world, 2);
    expect(plots).toHaveLength(before + 1);
  });

  it('has a kept save in which some know what it costs', async () => {
    const world = await kept('58-room');
    expect(world.villagers.some((v) => v.mind.beliefs.restShared.count > 0)).toBe(true);
  });
});

describe('illness between people in a village from before there was any', () => {
  it('passes on or doesn’t, as in a new world of the same seed, and nobody expects it', async () => {
    const world = await kept('56-fish');
    bringUpToDate(world);
    expect(world.catching).toBe(isCatching(world.seed));
    for (const { mind } of world.villagers) expect(mind.beliefs.catching).toEqual({ mean: 0, count: 0 });
    expect(world.chronicle.fellIll).toMatchObject({ person: 0 });
    // Where it does, they come to learn of it.
    Object.assign(world, { catching: true });
    live(world, 30);
    expect(world.villagers.some((v) => v.mind.beliefs.catching.mean > 0)).toBe(true);
    expect(world.chronicle.entries.some((e) => e.kind === 'discovery' && e.what === 'catching')).toBe(true);
  });
});

describe('families in a village from before there were any', () => {
  it('begin with the friends it has, and nobody’s parents are known', async () => {
    const world = await kept('39-caring');
    bringUpToDate(world);
    expect(everyone(world).every((p) => p.parents === null)).toBe(true);
    expect(world.villagers.every((v) => v.partner === null)).toBe(true);
    live(world, 60);
    const couples = world.villagers.filter((v) => v.partner !== null);
    expect(couples.length).toBeGreaterThan(0);
    for (const v of couples) expect(world.villagers.find((p) => p.id === v.partner)?.partner).toBe(v.id);
  });
});

describe('genes in a village from before there were any', () => {
  it('fit what people are like, and are passed on from then on', async () => {
    const world = await kept('40-families');
    const before = world.villagers.map(({ traits, talents, hair }) => ({ traits: { ...traits }, talents, hair }));
    bringUpToDate(world);
    expect(world.villagers.map(({ traits, talents, hair }) => ({ traits, talents, hair }))).toMatchObject(before);
    for (const v of world.villagers) {
      for (const key of TRAIT_KEYS) expect(middle(v.genes[key])).toBeCloseTo(v.traits[key]);
      for (const job of JOBS) expect(middle(v.genes[job])).toBeCloseTo(v.talents[job]);
    }
    const [a, b] = world.villagers.filter((v) => v.alive) as [Villager, Villager];
    const child = addNewborn(world, [a, b]);
    expect(child.genes).toEqual(inherit(world.seed, child.id, a.genes, b.genes));
  });
});

describe('bodies in a village from before they differed', () => {
  it('are all the same, the buried’s too, and only the children’s differ', async () => {
    const world = await kept('62-how-people-live');
    const before = structuredClone(world);
    bringUpToDate(world);
    for (const p of [...world.villagers, ...world.ancestors])
      expect(BODY_TRAITS.map((key) => p.traits[key])).toEqual([1, 1, 1, 1]);
    // Nothing else about anyone is different, how long they live included.
    world.villagers.forEach((v, i) => expect(v).toMatchObject(before.villagers[i]!));
    const [a, b] = world.villagers.filter((v) => v.alive) as [Villager, Villager];
    for (const key of BODY_TRAITS) {
      expect(middle(a.genes[key])).toBeCloseTo(1);
      const children = Array.from({ length: 20 }, (_, id) => middle(inherit('riverbend', id, a.genes, b.genes)[key]));
      expect(new Set(children).size).toBeGreaterThan(2);
    }
  });
});

describe('babies in a village from before they had to be fed', () => {
  it('wake up at home, and are fed from then on', async () => {
    const world = await kept('41-genes');
    // Born asleep at home, as they were then: this village has no baby that day.
    const [a, b] = world.villagers.filter((v) => v.alive) as [Villager, Villager];
    const baby = bornInto(world, [a, b]);
    const { hunger } = baby;
    bringUpToDate(world);
    for (const v of world.villagers) {
      expect(v.raisedBy).toBeNull();
      expect(v.timeSpent.feed).toBe(0);
      expect(v.mind.beliefs.feeding.relief.count).toBe(0);
    }
    expect([baby.hunger, isInside(world, baby)]).toEqual([hunger, true]);
    live(world, 10);
    expect(baby.alive).toBe(true);
    expect(baby.mind.beliefs.ties.some((t) => t.nursed)).toBe(true);
  });
});

describe('children in a village from before they stayed with anyone', () => {
  it('remember who fed them, and lay down any baby they had taken up', async () => {
    const world = await kept('42-laid-down');
    const [a, b] = world.villagers.filter((v) => v.alive) as [Villager, Villager];
    const add = (years: number) => {
      const child = bornInto(world, [a, b]);
      Object.assign(child, { born: world.tick - years * YEAR_DAYS * TICKS_PER_DAY });
      return child;
    };
    const [child, baby] = [add(1), add(0.1)];
    child.mind.beliefs.ties = [{ id: a.id, nursed: { mean: 30, count: 10 } }];
    Object.assign(child, { task: { kind: 'idle', untilTick: 0 }, carrying: 'baby', carryCount: 1 });
    baby.task = { kind: 'held', by: child.id };
    bringUpToDate(world);
    for (const v of world.villagers) {
      expect([v.timeSpent.follow, v.mind.beliefs.childMeal.relief.count]).toEqual([0, 0]);
      expect(v.mind.along).toEqual({ ticks: 0, points: 0 });
    }
    expect([child.carrying, baby.task.kind]).toEqual([null, 'rest']);
    expectSound([child, baby], 'laid down');
    expect([child, a, baby].map((v) => v.mind.beliefs.fedAlong.mean)).toEqual([5, 0, 0]);
    live(world, 5);
    expect(world.villagers.some((v) => v.timeSpent.follow > 0)).toBe(true);
  });
});

describe('bringing a world up to date', () => {
  it('takes every step in turn and says what changed', async () => {
    const world = await kept('35-chronicle');
    const seen: number[] = [];
    const next = (what: string) => ({ what, run: (w: World) => void seen.push(w.engineVersion) });
    const changes = bringUpToDate(world, { 35: next('Villagers grow old.'), 36: next('Children are born.') }, 37);
    expect(changes).toEqual(['Villagers grow old.', 'Children are born.']);
    expect(seen).toEqual([35, 36]);
    expect(world.engineVersion).toBe(37);
  });

  it('leaves a world of today as it is, and refuses to skip a step', async () => {
    const world = await kept('63-bodies-differ');
    const before = worldToText(world);
    expect(bringUpToDate(world)).toEqual([]);
    expect(worldToText(world)).toBe(before);
    expect(() => bringUpToDate(world, {}, 64)).toThrow('No step from engine version 63 to 64');
  });
});

/** The deaths of a world from before the buried were apart are all in one list. */
function withRecords(world: World): World {
  return { ...world, ancestors: (world as Partial<World>).ancestors ?? [] };
}
