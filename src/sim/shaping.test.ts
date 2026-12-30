import { beforeAll, describe, expect, it } from 'vitest';
import {
  createWorld,
  DAYS_KEPT,
  expectations,
  FACT_MEMORY,
  isBaby,
  momentOf,
  shapingDay,
  step,
  TICKS_PER_DAY,
  type Fact,
  type Villager,
  type World,
} from '.';
import { observe, rememberDay } from './activity';
import { noteWeather } from './diary';
import { noteShaped } from './shaping';

type Lived = [day: number, x: number, weight?: number, of?: number | null];

/** Goes through all of it, at noon of each day, and returns the fact. */
function live(world: World, fact: Fact, lived: readonly Lived[]): Fact {
  for (const [day, x, weight = 1, of = null] of lived) {
    world.tick = day * TICKS_PER_DAY + 30;
    rememberDay(world, fact, x, weight, of);
  }
  return fact;
}
const stormsOutside = (v: Villager) =>
  expectations(v.mind.beliefs).find((e) => e.topic === 'storms' && e.part === 'outside')!;

/** Someone who lives through storms outside, one of `cost` on each `day`. */
function afterStorms(...lived: Lived[]) {
  const world = createWorld('riverbend');
  const v = world.villagers[0]!;
  live(world, v.mind.beliefs.harm.storm.outside, lived);
  return { world, v, e: stormsOutside(v) };
}

describe('the days a fact keeps', () => {
  it('say what it would be without them, reckoned with all that came after', () => {
    // More than FACT_MEMORY, so that old ones fade.
    const lived: Lived[] = Array.from({ length: FACT_MEMORY + 15 }, (_, i) => [
      Math.floor(i / 2),
      (i * 37) % 23,
      i % 3 === 0 ? 0.5 : 1,
    ]);
    const heard = (): Fact => ({ mean: 7, count: 0.25, told: { by: 1, from: 1, seen: 3 } });
    const fact = live(createWorld('riverbend'), heard(), lived);
    expect(fact.days).toHaveLength(DAYS_KEPT);
    expect(fact.days!.at(-1)!.day).toBe(lived.at(-1)![0]);
    for (const { day, mean, count } of fact.days!) {
      const without = heard();
      for (const [d, x, weight] of lived) if (d !== day) observe(without, x, weight);
      expect([mean, count]).toEqual([without.mean, without.count]);
    }
  });

  it('are those that moved it most, whatever came first', () => {
    const { e } = afterStorms([1, 10], [2, 50], [3, 10], [4, 10], [5, 30], [6, 10], [7, 10]);
    expect(e.fact.days!.map((d) => d.day)).toEqual([2, 5, 7]);
  });

  it('are its own if it lived through that too, and else those of whom it saw first', () => {
    const { e } = afterStorms([1, 9, 0.5, 4], [1, 9, 0.5, 5], [2, 9, 0.5, 4], [2, 9]);
    expect(e.fact.days!.map((d) => d.of)).toEqual([4, null]);
  });
});

describe('the day that shaped what someone expects', () => {
  const day = (...lived: Lived[]) => shapingDay(afterStorms(...lived).e);

  it('is the only one it knows this from, or one that counts for more than all others', () => {
    expect(day([4, 24])).toMatchObject({ day: { day: 4 }, without: null, points: 24 });
    const most = day([1, 4], [2, 4], [3, 40], [4, 4])!;
    expect(most.day.day).toBe(3);
    expect(most.without).toBeCloseTo(4);
  });

  it('is none where two count alike, where little depends on it, or where later days made up for it', () => {
    expect(day()).toBeNull();
    expect(day([1, 10], [2, 30])).toBeNull();
    expect(day([1, 0], [2, 2])).toBeNull();
    expect(day([1, 40], [2, 42], [3, 47])).toBeNull();
    const more: Lived[] = Array.from({ length: 30 }, (_, i) => [5 + i, 4]);
    expect(day([1, 4], [2, 4], [3, 40], [4, 4], ...more)).toBeNull();
  });

  it('takes knowing nothing of so bad an illness for going by milder ones', () => {
    const world = createWorld('riverbend');
    const b = world.villagers[0]!.mind.beliefs;
    observe(b.illnessCost[1]!, 0.8);
    live(world, b.illnessCost[2]!, [[3, 0.82]]);
    const bad = expectations(b).find((e) => e.topic === 'illness' && e.part === 2)!;
    expect(bad.expects(null)).toBeCloseTo(40);
    expect(shapingDay(bad)).toBeNull();
  });
});

describe('the line in the diary', () => {
  it('is written once a day is over, with what it expected before and expects now', () => {
    const { world, v, e } = afterStorms([1, 4], [2, 40, 1, 7]);
    noteShaped(v, world.tick);
    noteShaped(v, world.tick);
    const line = { kind: 'shaped', topic: 'storms', part: 'outside', before: 4, after: 22, of: 7 };
    expect(v.diary.slice(1)).toEqual([{ ...line, tick: world.tick }]);
    expect(momentOf(v.diary, e, e.fact.days!.at(-1)!)).toBe(v.diary[1]);
  });

  it('isn’t, if the diary tells of just that already, if it changed little, or for a baby', () => {
    const { world, v } = afterStorms([2, 40]);
    noteWeather(v, world.tick, 'storm', 'outside', 40);
    noteShaped(v, world.tick);
    expect(v.diary.map((x) => x.kind)).toEqual(['arrived', 'weathered']);

    // That it came through one in its tent says nothing of what they cost outside.
    const seen = afterStorms([2, 40, 0.5, 7]);
    noteWeather(seen.v, seen.world.tick, 'storm', 'tent', 0);
    noteShaped(seen.v, seen.world.tick);
    expect(seen.v.diary.map((x) => x.kind)).toEqual(['arrived', 'weathered', 'shaped']);

    const little = afterStorms([1, 30], [2, 34]);
    noteShaped(little.v, little.world.tick);
    expect(little.v.diary).toHaveLength(1);

    const { world: later, v: grown } = afterStorms([2, 40]);
    const baby = { ...grown, born: later.tick - TICKS_PER_DAY };
    expect(isBaby(baby, later.tick)).toBe(true);
    noteShaped(baby, later.tick);
    expect(baby.diary).toHaveLength(1);
  });
});

describe('a real village', () => {
  let kept: World;
  let wiped: World;
  const forget = (v: Villager) => expectations(v.mind.beliefs).forEach(({ fact }) => delete fact.days);
  beforeAll(() => {
    [kept, wiped] = [createWorld('riverbend'), createWorld('riverbend')];
    for (let i = 0; i < 40 * TICKS_PER_DAY; i++) {
      step(kept);
      step(wiped);
      if (i % TICKS_PER_DAY === 0) wiped.villagers.forEach(forget);
    }
  }, 60_000);

  it('has people with such a day, and its line in their diaries', () => {
    const days = kept.villagers
      .filter((v) => v.alive && !isBaby(v, kept.tick))
      .flatMap((v) => expectations(v.mind.beliefs).map((e) => ({ v, e, most: shapingDay(e) })))
      .filter(({ most }) => most !== null);
    expect(days.length).toBeGreaterThan(10);
    const told = days.filter(({ v, e, most }) => momentOf(v.diary, e, most!.day));
    expect(told.length / days.length).toBeGreaterThan(0.9);
  });

  it('lives the same life if everyone forgets these days every day', () => {
    const without = (w: World) => ({
      ...w,
      villagers: w.villagers.map((v) => {
        const { diary, ...rest } = structuredClone(v);
        forget(v);
        rest.mind = v.mind;
        return { ...rest, diary: diary.filter((e) => e.kind !== 'shaped') };
      }),
      ancestors: w.ancestors.map(({ id, death }) => ({ id, death })),
      shapes: null,
    });
    expect(kept.villagers.some((v) => v.diary.some((e) => e.kind === 'shaped'))).toBe(true);
    expect(without(wiped)).toEqual(without(kept));
  });
});
