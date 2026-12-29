import { describe, expect, it } from 'vitest';
import { known, planFor, validActivities } from './activity';
import {
  bestVisit,
  chooseHost,
  companyOf,
  createCompanySense,
  createNature,
  expectedCompany,
  keepCompany,
  lonelinessCost,
  wakeUp,
  worthOf,
} from './company';
import {
  ALONE_PER_DAY,
  COMPANY_BEST_PER_DAY,
  COMPANY_ENOUGH,
  COMPANY_INTERVAL_TICKS,
  COMPANY_MOOD_PER_DAY,
  COMPANY_RADIUS,
  COMPANY_WORST_PER_DAY,
  DIARY_GOOD_COMPANY,
  LONELINESS_COST,
  TICKS_PER_DAY,
  VISIT_MAX_DISTANCE,
  VISIT_TICKS,
} from './constants';
import { step } from './step';
import type { Fact, Villager, World } from './types';
import { decide } from './villager';
import { createWorld, type WorldOptions } from './world';

/** Two people beside each other in the plaza, awake, and everyone else gone. */
function pair(apart = 1, options: WorldOptions = {}): { world: World; a: Villager; b: Villager } {
  const world = createWorld('riverbend', options);
  const [a, b] = world.villagers as [Villager, Villager];
  world.villagers = [a, b];
  a.company = b.company = 50;
  Object.assign(b, { x: a.x + apart, z: a.z });
  return { world, a, b };
}
const setNature = (v: Villager, nature: number) => ((v as { nature: number }).nature = nature);
/** Days of company, without anything else happening. */
function days(world: World, v: Villager, n: number): void {
  for (let i = 0; i < n * TICKS_PER_DAY; i++, world.tick++) keepCompany(world, v);
}
/** What it has found people's company to be like, and nothing else about them. */
const knows = (v: Villager, people: (Fact & { id: number })[]) =>
  (v.mind.beliefs.ties = people.map(({ id, ...company }) => ({ id, company })));
/** It never tries anyone at random. */
const settled = (v: Villager) => (v.companyRng = { ...createWorld('settled').villagers[0]!.companyRng });
const live = (world: World, n: number) => {
  for (let i = 0; i < n * TICKS_PER_DAY; i++) step(world);
};

describe('company, a need', () => {
  it('falls while someone is alone and awake, and not while it sleeps', () => {
    const { world, a, b } = pair(COMPANY_RADIUS + 5);
    days(world, a, 1);
    expect(a.company).toBeCloseTo(50 - ALONE_PER_DAY);
    expect(a.companion).toBeNull();
    a.task = { kind: 'rest', bed: null, resting: true } as unknown as Villager['task'];
    Object.assign(b, { x: a.x + 1 });
    days(world, a, 1);
    expect(a.company).toBeCloseTo(50 - ALONE_PER_DAY);
    expect(a.companion).toBeNull();
    // Nor is someone asleep any company.
    days(world, b, 1);
    expect(b.company).toBeCloseTo(50 - ALONE_PER_DAY);
  });

  it('changes by how close two natures are, the same both ways, and by the other’s mood', () => {
    const { world, a, b } = pair();
    setNature(a, 0.9);
    setNature(b, 0.9);
    expect(worthOf(a, b)).toBeCloseTo(COMPANY_BEST_PER_DAY);
    setNature(b, 0.4);
    expect(worthOf(a, b)).toBeCloseTo(COMPANY_WORST_PER_DAY);
    // Natures go round: 0.9 and 0.1 are as close as 0.1 and 0.3.
    setNature(b, 0.1);
    expect(worthOf(a, b)).toBeCloseTo(COMPANY_WORST_PER_DAY + 0.6 * (COMPANY_BEST_PER_DAY - COMPANY_WORST_PER_DAY));
    expect(worthOf(b, a)).toBe(worthOf(a, b));
    a.company = 20;
    b.mood = -1;
    a.mood = 1;
    days(world, a, 1);
    expect(a.companion).toBe(b.id);
    // They get to know each other in the course of it, which already counts a little.
    expect(a.company).toBeGreaterThan(20 + worthOf(a, b) - COMPANY_MOOD_PER_DAY);
    expect(a.company).toBeLessThan(20 + companyOf(world, a, b) - COMPANY_MOOD_PER_DAY);
  });

  it('brings a new mood every day, the same whenever the world is run', () => {
    const { world, a } = pair();
    const moods = [0, 1, 2, 3].map((day) => {
      world.tick = day * TICKS_PER_DAY;
      wakeUp(world);
      return a.mood;
    });
    expect(new Set(moods).size).toBe(4);
    expect(Math.max(...moods.map(Math.abs))).toBeLessThanOrEqual(1);
    world.tick = TICKS_PER_DAY;
    wakeUp(world);
    expect(a.mood).toBe(moods[1]);
  });

  it('is not there in a comparison without it', () => {
    const world = createWorld('riverbend', { company: false });
    live(world, 5);
    expect(world.villagers.every((v) => v.company === 100 && v.companion === null && v.timeSpent.visit === 0)).toBe(
      true,
    );
  });
});

describe('finding out whose company does one good', () => {
  it('starts out knowing nobody, and learns only from what it feels', () => {
    const { world, a, b } = pair();
    expect(a.mind.beliefs.company).toEqual(createCompanySense());
    expect(expectedCompany(world, a, b)).toBe(0);
    setNature(b, a.nature);
    a.company = 0.1;
    days(world, a, 1);
    expect(a.mind.beliefs.ties).toEqual([
      {
        id: b.id,
        company: { mean: expect.any(Number) as number, count: expect.closeTo(1) as number },
      },
    ]);
    // As good as it has been on average: better than on the first day, not yet what it has become since.
    expect(expectedCompany(world, a, b)).toBeGreaterThan(COMPANY_BEST_PER_DAY);
    expect(expectedCompany(world, a, b)).toBeLessThan(companyOf(world, a, b));
    // B has felt nothing: what is good for one isn't told to the other.
    expect(b.mind.beliefs.ties).toEqual([]);
  });

  it('learns nothing at the ends of the scale, where it feels nothing', () => {
    const { world, a, b } = pair();
    setNature(b, a.nature);
    a.company = 100;
    days(world, a, 1);
    expect(a.mind.beliefs.ties).toEqual([]);
  });

  it('expects of a stranger what people’s company has been like so far', () => {
    const { world, a, b } = pair();
    a.mind.beliefs.company.anyone = { mean: 12, count: 3 };
    expect(expectedCompany(world, a, b)).toBe(12);
  });

  it('turns to whoever it has found best company, and to nobody rather than to bad company', () => {
    const { world, a, b } = pair();
    const c = createWorld('riverbend').villagers[2]!;
    Object.assign(c, { x: a.x - 1, z: a.z });
    world.villagers.push(c);
    const ties = knows(a, [
      { id: b.id, mean: -30, count: 3 },
      { id: c.id, mean: 20, count: 3 },
    ]);
    a.mind.beliefs.company.alone = { mean: -ALONE_PER_DAY, count: 3 };
    let withC = 0;
    for (let i = 0; i < 200; i++, world.tick += COMPANY_INTERVAL_TICKS) {
      a.company = 50;
      ties[0]!.company.mean = -30;
      ties[1]!.company.mean = 20;
      world.tick -= (world.tick + a.id) % COMPANY_INTERVAL_TICKS;
      keepCompany(world, a);
      if (a.companion === c.id) withC++;
    }
    expect(withC).toBeGreaterThan(170);
    expect(withC).toBeLessThan(200);
    world.villagers = [a, b];
    settled(a);
    knows(a, [{ id: b.id, mean: -30, count: 3 }]);
    keepCompany(world, a);
    expect(a.companion).toBeNull();
  });

  it('writes the first good company down, once', () => {
    const { world, a, b } = pair();
    setNature(b, a.nature);
    a.company = 0.1;
    days(world, a, 2);
    const written = a.diary.filter((e) => e.kind === 'goodCompany');
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({ neighbourId: b.id });
    expect((written[0] as { perDay: number }).perDay).toBeGreaterThanOrEqual(DIARY_GOOD_COMPANY);
  });

  it('goes by what it learned of somebody else when ties are shuffled, and by the truth when told, in comparisons only', () => {
    const people = [
      { id: 1, mean: 30, count: 3 },
      { id: 2, mean: -10, count: 3 },
      { id: 3, mean: 5, count: 3 },
    ];
    const shuffled = pair(1, { shuffledTies: true });
    knows(shuffled.a, people);
    const others = people.map((p) => expectedCompany(shuffled.world, shuffled.a, { id: p.id } as Villager));
    expect([...others].sort()).toEqual(people.map((p) => p.mean).sort());
    people.forEach((p, i) => expect(others[i]).not.toBe(p.mean));
    const told = pair(1, { told: ['company'] });
    expect(expectedCompany(told.world, told.a, told.b)).toBe(companyOf(told.world, told.a, told.b));
    const { world } = pair();
    expect([world.shuffledTies, world.told]).toEqual([false, []]);
  });
});

describe('going to see someone', () => {
  it('counts for more the lonelier and the more sociable someone is', () => {
    expect(lonelinessCost(100)).toBe(0);
    expect(lonelinessCost(0)).toBeCloseTo(100 * LONELINESS_COST);
    expect(lonelinessCost(50)).toBeCloseTo(lonelinessCost(0) / 4);
    const { world, a, b } = pair(4);
    knows(a, [{ id: b.id, mean: 30, count: 3 }]);
    a.mind.beliefs.company.usual = { mean: -10, count: 3 };
    const gain = (company: number, sociability: number) => {
      a.company = company;
      a.traits.sociability = sociability;
      return planFor(world, a, 'visit').needs - planFor(world, a, 'wander').needs;
    };
    expect(gain(10, 1)).toBeGreaterThan(gain(60, 1));
    expect(gain(10, 1.5)).toBeGreaterThan(gain(10, 0.5));
  });

  it('is an option only while it needs company and somebody is about', () => {
    const { world, a, b } = pair(4);
    expect(validActivities(world, a)).toContain('visit');
    a.company = COMPANY_ENOUGH;
    expect(validActivities(world, a)).not.toContain('visit');
    a.company = 50;
    b.x = a.x + VISIT_MAX_DISTANCE + 2;
    expect(validActivities(world, a)).not.toContain('visit');
  });

  it('goes for the best company, unless somebody nearly as good is much nearer', () => {
    const { world, a, b } = pair(2);
    const c = createWorld('riverbend').villagers[2]!;
    Object.assign(c, { x: a.x, z: a.z + 9 });
    world.villagers.push(c);
    const ties = knows(a, [
      { id: b.id, mean: 10, count: 3 },
      { id: c.id, mean: 35, count: 3 },
    ]);
    expect(bestVisit(world, a)!.host.id).toBe(c.id);
    ties[1]!.company.mean = 12;
    expect(bestVisit(world, a)!.host.id).toBe(b.id);
    // Now and then it goes to see anyone.
    ties[1]!.company.mean = 35;
    const hosts = Array.from({ length: 300 }, () => chooseHost(world, a)!.id);
    const others = hosts.filter((id) => id === b.id).length;
    expect(others).toBeGreaterThan(2);
    expect(others).toBeLessThan(40);
  });

  it('walks over and keeps them company for as long as a visit lasts', () => {
    const world = createWorld('riverbend');
    let [there, withHost, visits] = [0, 0, 0];
    for (let i = 0; i < 25 * TICKS_PER_DAY; i++) {
      step(world);
      for (const v of world.villagers) {
        // Counted as they end: a villager keeps only its latest events.
        if (v.events.some((e) => e.kind === 'visited' && e.tick === world.tick - 1)) visits++;
        if (!v.alive || v.task.kind !== 'visit' || v.task.untilTick === null) continue;
        expect(v.task.untilTick - world.tick).toBeLessThanOrEqual(VISIT_TICKS);
        there++;
        if (v.companion === v.task.hostId) withHost++;
      }
    }
    expect(there).toBeGreaterThan(300);
    // Whoever they came to see may walk off: from world to world it is 71% to 91%.
    expect(withHost / there).toBeGreaterThan(0.7);
    expect(visits).toBeGreaterThan(5);
    expect(world.villagers.some((v) => v.timeSpent.visit > VISIT_TICKS)).toBe(true);
  });

  it('ends when the other turns in', () => {
    const { world, a, b } = pair(1);
    a.mind.current = 'visit';
    a.task = { kind: 'visit', hostId: b.id, destination: 0, untilTick: world.tick + VISIT_TICKS };
    b.task = { kind: 'rest', resting: true } as unknown as Villager['task'];
    decide(world, a);
    expect(a.task.kind).not.toBe('visit');
  });
});

describe('in a village', () => {
  it('leaves people knowing whose company does them good, near what it is really worth', () => {
    const world = createWorld('riverbend');
    live(world, 40);
    const errors: number[] = [];
    const guess: number[] = [];
    const truths: number[] = [];
    for (const v of world.villagers.filter((v) => v.alive))
      for (const { id, company } of v.mind.beliefs.ties) {
        const other = world.villagers.find((o) => o.id === id);
        if (!other || !company || company.count < 1) continue;
        errors.push(Math.abs(company.mean - companyOf(world, v, other)));
        truths.push(companyOf(world, v, other));
      }
    const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
    truths.forEach((t) => guess.push(Math.abs(t - mean(truths))));
    expect(errors.length).toBeGreaterThan(30);
    expect(mean(errors)).toBeLessThan(mean(guess) / 2);
  });

  it('gives everyone a nature from the seed that nothing in its beliefs or plan shows', () => {
    const world = createWorld('riverbend');
    expect(world.villagers.map((v) => v.nature)).toEqual(world.villagers.map((v) => createNature('riverbend', v.id)));
    expect(new Set(world.villagers.map((v) => v.nature)).size).toBe(world.villagers.length);
    const [a, b] = world.villagers as [Villager, Villager];
    Object.assign(b, { x: a.x + 3, z: a.z });
    a.company = 40;
    const before = [expectedCompany(world, a, b), planFor(world, a, 'visit'), bestVisit(world, a)?.expected];
    for (const v of world.villagers) setNature(v, 1 - v.nature);
    expect([expectedCompany(world, a, b), planFor(world, a, 'visit'), bestVisit(world, a)?.expected]).toEqual(before);
    expect(known(a.mind.beliefs.company.anyone)).toBe(0);
  });
});
