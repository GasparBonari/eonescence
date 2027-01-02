import { describe, expect, it } from 'vitest';
import { clonePlain } from './branches';
import { SEASON_DAYS, TICKS_PER_DAY } from './constants';
import { COPIES, learnAs, liveOn, reasonsFor, type Lived } from './customs';
import { deriveRng, nextFloat } from './rng';
import { step } from './step';
import { knowing } from './talk';
import { MEAL_WAYS, WAYS, type Tally, type World } from './types';
import { createTally, villageNumber } from './village';
import { isGrown, waysOf } from './ways';
import { createWorld } from './world';

const live = (world: World, days: number, watch?: () => void) => {
  for (let i = 0; i < days * TICKS_PER_DAY; i++) {
    step(world);
    watch?.();
  }
};

describe('how a village lives', () => {
  it('is counted as anyone could who watched', () => {
    const world = createWorld('ways', { villages: 2 });
    const seen = world.villages.map(() => createTally(0));
    live(world, 8, () => {
      for (const v of world.villagers.filter((v) => isGrown(world, v))) {
        const { time, done } = seen[villageNumber(world, v)]!;
        seen[villageNumber(world, v)]!.time = time + 1;
        for (const e of v.events)
          if (e.kind === 'ate' && e.tick === world.tick - 1 && e.food !== 'drop') done[e.food] += 1;
        if (v.mind.current === 'scout') done.scouting += 1;
        if (v.mind.current === 'gatherWood' || v.mind.current === 'lightFire') done.fire += 1;
      }
    });
    const ways = waysOf(world);
    for (const way of [...MEAL_WAYS, 'scouting', 'fire'] as const)
      expect(ways.map((w) => w.done[way])).toEqual(seen.map((s) => s.done[way]));
    expect(ways.map((w) => w.time)).toEqual(seen.map((s) => s.time));
    expect(seen.every(({ done }) => done.amber > 0 && done.fire > 0)).toBe(true);
    const grown = world.villagers.filter((v) => isGrown(world, v) && villageNumber(world, v) === 1);
    expect(ways[1]).toMatchObject({ since: 0, grown: grown.length });
    expect(ways[1]!.knows.berries).toBe(knowing(world, grown, 'berries'));
  });

  it('is kept for a year, and nobody lives by it', () => {
    const world = createWorld('ways kept');
    live(world, 2);
    const other = clonePlain(world);
    for (const { done } of other.villages[0]!.ways) for (const way of WAYS) done[way] += 1000;
    for (const w of [world, other]) live(w, 2);
    expect(other.villagers).toEqual(world.villagers);

    const village = world.villages[0]!;
    for (let season = 1; season <= 6; season++) {
      world.tick = season * SEASON_DAYS * TICKS_PER_DAY;
      step(world);
    }
    expect(village.ways.map(({ since }) => since / TICKS_PER_DAY)).toEqual([60, 90, 120, 150, 180]);
    expect(waysOf(world)[0]!.since).toBe(60 * TICKS_PER_DAY);
  });
});

describe('the copies of a world', () => {
  const world = createWorld('copies', { villages: 2 });
  live(world, 3);

  it('hand over what someone has learned, and leave what it knows of the place', () => {
    const { villagers } = clonePlain(world);
    const [v, from] = [villagers[0]!, villagers[1]!];
    from.mind.beliefs.portion.violet.illness = { mean: 9, count: 9, days: [] } as never;
    from.mind.beliefs.workTicks.mend = { mean: 77, count: 9 };
    const { ties, lands } = v.mind.beliefs;
    learnAs(v, from);
    expect(v.learning.network).toEqual(from.learning.network);
    expect(v.mind.beliefs.portion).toEqual(from.mind.beliefs.portion);
    expect(v.mind.beliefs.portion).not.toBe(from.mind.beliefs.portion);
    expect(v.mind.beliefs.workTicks.mend.mean).not.toBe(77);
    expect(v.mind.beliefs).toMatchObject({ ties, lands });
  });

  it('change who learned where in every other one, and nothing in the world itself', () => {
    const before = clonePlain(world);
    const [own, swapped] = [0, 1].map((copy) => liveOn(world, [0, 1], copy, 1));
    expect(world).toEqual(before);
    expect(liveOn(world, [0, 1], 1, 1)).toEqual(swapped);
    const village = (id: number) =>
      villageNumber(
        world,
        world.villagers.find((v) => v.id === id)!,
      );
    expect(own!.length).toBe(world.villagers.filter((v) => isGrown(world, v)).length);
    expect(own!.every(({ place, from }) => village(from) === place)).toBe(true);
    expect(swapped!.every(({ place, from }) => village(from) === 1 - place)).toBe(true);
    expect(own!.every(({ tally }) => tally.time === TICKS_PER_DAY)).toBe(true);
  });
});

describe('why two villages differ', () => {
  const PEOPLE = 20;
  /** Copies in which everyone spends this share of its time scouting, by where it lives and who it learned from (0 to 19 in the first village), give or take. */
  const copies = (share: (place: number, from: number) => number): Lived[][] => {
    const rng = deriveRng('why', 'luck');
    return Array.from({ length: COPIES }, (_, copy) =>
      Array.from({ length: 2 * PEOPLE }, (_, k): Lived => {
        const place = k < PEOPLE ? 0 : 1;
        const from = copy % 2 ? (k + PEOPLE) % (2 * PEOPLE) : k;
        const tally: Tally = { ...createTally(0), time: 1000 };
        tally.done = { ...tally.done, scouting: 1000 * share(place, from) + 40 * nextFloat(rng) };
        return { place, from, tally };
      }),
    );
  };
  const scouting = (share: (place: number, from: number) => number) => {
    const reasons = reasonsFor(copies(share), deriveRng('why', 'deals'));
    expect(WAYS.filter((way) => way !== 'scouting' && reasons[way])).toEqual([]);
    return reasons.scouting;
  };

  it('is a custom if it goes along with what people have learned', () => {
    expect(scouting((_, from) => (from < PEOPLE ? 0.1 : 0.2))).toEqual({ why: 'custom', more: 1 });
    // Also where the place adds to it.
    expect(scouting((place, from) => (from < PEOPLE ? 0.2 : 0.1) + 0.1 * (1 - place))).toEqual({ why: 'custom', more: 0 }); // prettier-ignore
  });

  it('is the place if it stays there, whoever lives there', () => {
    expect(scouting((place) => 0.1 + 0.1 * place)).toEqual({ why: 'place', more: 1 });
    // What they have learned would have them do the opposite.
    expect(scouting((place, from) => 0.2 + 0.1 * place - (from < PEOPLE ? 0 : 0.05))).toEqual({
      why: 'place',
      more: 1,
    });
  });

  it('may be chance if they hardly differ, or if it is only the habit of a few', () => {
    expect(scouting(() => 0.1)).toBeNull();
    expect(scouting((_, from) => (from === 3 ? 0.9 : 0.1))).toBeNull();
    // Habits that vary from person to person, in both villages alike.
    expect(scouting((_, from) => 0.1 + 0.02 * ((from * 7) % 10))).toBeNull();
  });
});
