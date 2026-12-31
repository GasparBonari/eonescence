import { describe, expect, it } from 'vitest';
import { createWorld, SEASONS, step, TICKS_PER_DAY, YEAR_DAYS, type Villager, type World } from '.';
import { observe, validActivities } from './activity';
import { isChild } from './childhood';
import { LONG_HORIZON_DAYS } from './constants';
import { homePart, moveWorth, thinkOfLeaving } from './moving';
import { partOf } from './terrain';
import { villageNumber } from './village';
import { addNewborn } from './world';

/** Every other part of the land there is. */
const elsewhere = (world: World) => partOf(world.terrain, world.terrain.wilds[0]!.site);

/** What it knows of a day in the place it lives in and in part `to`, in every season. 20 days of each are known for sure. */
function knows(world: World, v: Villager, to: number, here: number, there: number, count = 1000): void {
  const { lands } = v.mind.beliefs;
  for (const season of SEASONS) {
    lands[homePart(world, v)]!.days[season] = { mean: here, count };
    lands[to]!.days[season] = { mean: there, count };
  }
}

/** Has lived with the company it has now for long. */
function content(world: World): void {
  for (const v of world.villagers) for (let i = 0; i < 20; i++) observe(v.mind.beliefs.mornings.company, 70);
}

const grownUps = (world: World, n: number) => world.villagers.filter((v) => !isChild(world, v)).slice(0, n);
const going = (world: World) => world.villagers.filter((v) => v.mind.move?.goes);
const live = (world: World, days: number) => {
  for (let t = 0; t < days * TICKS_PER_DAY; t++) step(world);
};

describe('what people find out about where they live', () => {
  it('is what the bushes hold that they have news of, and what a day comes to for their village', () => {
    const world = createWorld('riverbend');
    live(world, 3);
    for (const v of world.villagers) {
      const home = homePart(world, v);
      const { berries, days } = v.mind.beliefs.lands[home]!;
      expect(berries.spring.count).toBeGreaterThan(0);
      expect(days.spring.count).toBe(3);
      expect(days.spring.mean).toBeLessThan(0);
      // Every one of them knows the same of the days: word of how people are gets round.
      expect(days.spring.mean).toBeCloseTo(world.villagers[0]!.mind.beliefs.lands[home]!.days.spring.mean);
      v.mind.beliefs.lands.forEach((l, p) => p !== home && expect(l.days.spring.count).toBe(0));
    }
  });

  it('is passed on to whoever has never been there', () => {
    const world = createWorld('riverbend');
    const [v] = world.villagers as [Villager];
    const to = elsewhere(world);
    v.mind.beliefs.lands[to]!.berries.spring = { mean: 6, count: 3 };
    live(world, 5);
    const heard = world.villagers.filter((n) => n.mind.beliefs.lands[to]!.berries.spring.told?.from === v.id);
    expect(heard.length).toBeGreaterThan(5);
    for (const n of heard) expect(n.mind.beliefs.lands[to]!.berries.spring.mean).toBeCloseTo(6);
  });

  it('says nothing of a place in the first days after a long walk there', () => {
    const world = createWorld('riverbend', { talk: false });
    const [v, other] = world.villagers as [Villager, Villager];
    v.mind.settled = 0;
    const seen = () => v.mind.beliefs.lands[homePart(world, v)]!.days.spring.count;
    live(world, LONG_HORIZON_DAYS - 1);
    expect(seen()).toBe(0);
    expect(other.mind.beliefs.lands[homePart(world, other)]!.days.spring.count).toBe(LONG_HORIZON_DAYS - 1);
    live(world, 2);
    expect(seen()).toBeGreaterThan(0);
  });
});

describe('whether to live elsewhere', () => {
  it('doesn’t come up for whoever knows nothing of anywhere else', () => {
    const world = createWorld('riverbend');
    thinkOfLeaving(world);
    for (const v of world.villagers) {
      expect(v.mind.move).toBeNull();
      expect(validActivities(world, v)).not.toContain('move');
    }
  });

  it('is weighed by what it knows alone: better days there speak for going, worse ones against it', () => {
    const land = (here: number, there: number) => {
      const world = createWorld('riverbend');
      const [v] = world.villagers as [Villager];
      knows(world, v, elsewhere(world), here, there);
      thinkOfLeaving(world);
      return v.mind.move!;
    };
    // This morning's own day at home counts a little too.
    expect(land(-20, -10).land / (10 * YEAR_DAYS)).toBeCloseTo(1, 1);
    expect(land(-10, -20).land / (-10 * YEAR_DAYS)).toBeCloseTo(1, 1);
    expect(land(-10, -20).goes).toBe(false);
    expect(land(-60, -10).goes).toBe(true);
  });

  it('is talked over: together they go where none of them would by itself', () => {
    const goers = (who: (v: Villager) => boolean) => {
      const world = createWorld('riverbend');
      content(world);
      const to = elsewhere(world);
      // Not known for sure, so they reckon with less company where there are fewer people.
      for (const v of world.villagers.filter(who)) knows(world, v, to, -20, -10, 10);
      thinkOfLeaving(world);
      return going(world);
    };
    expect(goers((v) => v.id === 0)).toHaveLength(0);
    const all = goers(() => true);
    expect(all.length).toBeGreaterThan(5);
    for (const v of all) expect(moveWorth(v.mind.move)).toBeGreaterThan(0);
  });

  it('takes the children along, unless a parent they live with stays', () => {
    const family = (both: boolean, fond = false) => {
      const world = createWorld('riverbend');
      const [a, b] = world.villagers as [Villager, Villager];
      b.home = a.home;
      const child = addNewborn(world, [a, b]);
      Object.assign(child, { born: world.tick - YEAR_DAYS * TICKS_PER_DAY, home: a.home });
      const baby = addNewborn(world, [a, b]);
      baby.home = a.home;
      if (fond) a.mind.beliefs.ties = [{ id: child.id, company: { mean: 20, count: 100 } }];
      for (const v of both ? [a, b] : [a]) knows(world, v, elsewhere(world), -90, 0);
      thinkOfLeaving(world);
      expect(a.mind.move?.goes).toBe(true);
      return { come: [child, baby].map((c) => c.mind.move?.goes ?? false), people: a.mind.move!.people };
    };
    expect(family(true).come).toEqual([true, true]);
    expect(family(false).come).toEqual([false, false]);
    // Nobody misses a child who comes along, only one who stays.
    expect(family(true, true).people).toBeCloseTo(family(true).people);
    expect(family(false, true).people).toBeLessThan(family(false).people - 1);
  });

  it('never comes up where the land has one part, or when villagers don’t learn', () => {
    for (const options of [{ land: 'part' }, { activityPolicy: 'rules' }] as const) {
      const world = createWorld('riverbend', options);
      live(world, 5);
      for (const v of world.villagers) expect([v.mind.move, v.timeSpent.move]).toEqual([null, 0]);
    }
  });
});

describe('going', () => {
  it('ends with a village of their own, with the baby they carried there, and whoever thinks better of it comes back', () => {
    // Nobody else hears of it.
    const world = createWorld('riverbend', { talk: false });
    const to = elsewhere(world);
    const movers = grownUps(world, 8);
    for (const v of movers) Object.assign(v, { hunger: 0, energy: 100 });
    const [a, b] = movers as [Villager, Villager];
    b.home = a.home;
    const baby = addNewborn(world, [a, b]);
    const people = [...movers, baby];
    for (const v of movers) knows(world, v, to, -90, 0);
    live(world, 14);
    expect(world.villages).toHaveLength(2);
    const there = people.filter((v) => v.alive && villageNumber(world, v) === 1);
    expect(there.map((v) => v.id)).toEqual(people.filter((v) => v.alive).map((v) => v.id));
    expect(there.length).toBeGreaterThan(4);
    expect(there).toContain(baby);
    expect(a.diary.map((e) => e.kind)).toEqual(expect.arrayContaining(['leaving', 'settled']));
    for (const v of there) {
      expect(partOf(world.terrain, world.villages[1]!.places.plaza)).toBe(to);
      expect(v.mind.move?.goes ?? false).toBe(false);
    }

    const home = partOf(world.terrain, world.villages[0]!.places.plaza);
    for (const v of movers) knows(world, v, home, -90, 0);
    live(world, 14);
    for (const v of people.filter((v) => v.alive)) expect(villageNumber(world, v)).toBe(0);
    // A tent stays up if whoever lived there last died.
    const diedIn = people.filter((v) => !v.alive).map((v) => v.home);
    expect(world.homes.some((h, i) => h.village === 1 && h.active && !diedIn.includes(i))).toBe(false);
  });

  it('stops halfway when it changes its mind', () => {
    const world = createWorld('riverbend');
    const movers = grownUps(world, 8);
    const to = elsewhere(world);
    for (const v of movers) knows(world, v, to, -90, 0);
    live(world, 2);
    const onTheWay = movers.filter((v) => v.task.kind === 'move');
    expect(onTheWay.length).toBeGreaterThan(0);
    for (const v of movers) knows(world, v, to, 0, -90);
    live(world, 1);
    step(world);
    for (const v of onTheWay) {
      expect(v.task.kind).not.toBe('move');
      expect(v.diary.some((e) => e.kind === 'staying' && e.village === null)).toBe(true);
    }
    expect(world.villages).toHaveLength(1);
  });
});
