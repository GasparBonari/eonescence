import { describe, expect, it } from 'vitest';
import {
  ENGINE_VERSION,
  everyDeath,
  everyone,
  lifeOf,
  lifeOfAncestor,
  step,
  TICKS_PER_DAY,
  worldStats,
  type World,
} from '../sim';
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

    live(world, 5);
    expectSound(world, 'world');
    expect(worldStats(world).alive).toBeGreaterThan(alive / 2);
  });

  it('keeps what a world of today is: one is exactly what today’s engine makes', async () => {
    const today = keptVillage();
    const ofToday = await Promise.all(
      files.filter((f) => f.name.startsWith(`${ENGINE_VERSION}-`)).map(async (f) => worldToText(await kept(f.name))),
    );
    expect(
      ofToday.includes(worldToText(today)),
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

describe('the chronicle of a village saved before there was one', () => {
  it('tells what its records still do, and begins now with the rest', async () => {
    const [before, after] = [await kept('35-ancestors'), await kept('35-chronicle')];
    bringUpToDate(before);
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
    const world = await kept('35-chronicle');
    const before = worldToText(world);
    expect(bringUpToDate(world, {}, 35)).toEqual([]);
    expect(worldToText(world)).toBe(before);
    expect(() => bringUpToDate(world, {}, 36)).toThrow('No step from engine version 35 to 36');
  });
});

/** The deaths of a world from before the buried were apart are all in one list. */
function withRecords(world: World): World {
  return { ...world, ancestors: (world as Partial<World>).ancestors ?? [] };
}
