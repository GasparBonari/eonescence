import { describe, expect, it } from 'vitest';
import { planFor } from './activity';
import { isCatching, learnFromTheIll, riskOf, suspect } from './catching';
import { bestVisit, keepCompany } from './company';
import { CATCHING_PER_DAY, COMPANY_INTERVAL_TICKS, ILLNESS_PER_PERSON, TICKS_PER_DAY } from './constants';
import { catchIllness } from './illness';
import { step } from './step';
import type { Villager, World } from './types';
import { createWorld, type WorldOptions } from './world';

/** Some of the settlers beside each other in the plaza, awake, and nobody else. They never try anyone at random. */
function together(count: number, options: WorldOptions = {}): { world: World; people: Villager[] } {
  const world = createWorld('riverbend', options);
  const people = (world.villagers = world.villagers.slice(0, count));
  const { companyRng } = createWorld('settled').villagers[0]!;
  people.forEach((v, i) => {
    Object.assign(v, { x: people[0]!.x + i * 0.5, z: people[0]!.z, company: 50, companyRng: { ...companyRng } });
    v.mind.beliefs.company.alone = { mean: -25, count: 5 };
  });
  return { world, people };
}
const makeIll = (world: World, v: Villager) => catchIllness(world, v, 30, 'food');
/** What it has found the company of someone to do for it. */
const likes = (v: Villager, other: Villager, mean: number) =>
  v.mind.beliefs.ties.push({ id: other.id, company: { mean, count: 5 } });
/** It has learned what being ill costs, and what a day with the ill brings. */
function fears(v: Villager, points: number): void {
  v.mind.beliefs.illnessCost[0] = { mean: 0.3, count: 5 };
  v.mind.beliefs.catching = { mean: points, count: 5 };
}
/** So many times somebody well sits with somebody ill for as long as people look whom they are with. */
function sittings(world: World, v: Villager, other: Villager, times: number): number {
  let caught = 0;
  likes(v, other, 40);
  for (let i = 0; i < times; i++) {
    keepCompany(world, v);
    expect(v.companion).toBe(other.id);
    if (v.sick) caught += 1;
    v.sick = null;
    world.tick += COMPANY_INTERVAL_TICKS;
  }
  return caught;
}

describe('whether illness passes between people', () => {
  it('is so in about half of all worlds, and nobody knows', () => {
    const seeds = Array.from({ length: 200 }, (_, i) => `half-${i}`);
    const catching = seeds.filter(isCatching).length;
    expect(catching).toBeGreaterThan(80);
    expect(catching).toBeLessThan(120);
    for (const seed of seeds.slice(0, 12)) {
      const world = createWorld(seed);
      expect(world.catching).toBe(isCatching(seed));
      for (const { mind } of world.villagers) expect(mind.beliefs.catching).toEqual({ mean: 0, count: 0 });
    }
  });

  it('changes nothing until somebody has caught something: no choice reads it', () => {
    const [does, doesNot] = [true, false].map((catching) => createWorld('p55-1', { catching })) as [World, World];
    const seen = ({ villagers, tick }: World) => JSON.stringify([tick, villagers]);
    let ticks = 0;
    for (; ticks < 30 * TICKS_PER_DAY; ticks++) {
      step(does);
      step(doesNot);
      if (does.villagers.some((v) => v.sick?.cause === 'person')) break;
      if (ticks % 20 === 0) expect(seen(does)).toBe(seen(doesNot));
    }
    expect(ticks).toBeGreaterThan(TICKS_PER_DAY);
    expect(ticks).toBeLessThan(30 * TICKS_PER_DAY);
  });
});

describe('keeping the ill company', () => {
  it('makes whoever does it ill where illness passes between people, and nobody where it doesn’t', () => {
    for (const catching of [true, false]) {
      const { world, people } = together(2, { catching, wary: false });
      const [v, other] = people as [Villager, Villager];
      makeIll(world, other);
      const caught = sittings(world, v, other, 600);
      const expected = (600 * CATCHING_PER_DAY * COMPANY_INTERVAL_TICKS) / TICKS_PER_DAY;
      if (!catching) expect(caught).toBe(0);
      else expect(Math.abs(caught - expected)).toBeLessThan(30);
      expect(v.diary.some((e) => e.kind === 'foundOut' && e.topic === 'catching' && e.of === other.id)).toBe(catching);
    }
  });

  it('teaches what it brings at the end of the day, those who see it less', () => {
    const { world, people } = together(3, { catching: true });
    const [v, other, watcher] = people as [Villager, Villager, Villager];
    v.withIll = { days: 0.5, points: ILLNESS_PER_PERSON };
    world.tick = TICKS_PER_DAY - 1;
    learnFromTheIll(world);
    expect(v.mind.beliefs.catching.count).toBe(0);
    world.tick = TICKS_PER_DAY;
    learnFromTheIll(world);
    expect(v.mind.beliefs.catching).toEqual({ mean: 2 * ILLNESS_PER_PERSON, count: 0.5 });
    expect(v.withIll).toEqual({ days: 0, points: 0 });
    for (const n of [other, watcher]) {
      expect(n.mind.beliefs.catching.mean).toBe(2 * ILLNESS_PER_PERSON);
      expect(n.mind.beliefs.catching.count).toBeLessThan(0.5);
    }
    // A day on which nothing came of it says something too.
    v.withIll = { days: 0.5, points: 0 };
    learnFromTheIll(world);
    expect(v.mind.beliefs.catching.mean).toBe(ILLNESS_PER_PERSON);
  });

  it('is suspected when a berry made it ill that day: by how likely each has seemed so far', () => {
    const { people } = together(1);
    const v = people[0]!;
    const { portion, catching } = v.mind.beliefs;
    const blamed = () => {
      v.withIll = { days: 0.5, points: 0 };
      suspect(v, 'amber', 20);
      return v.withIll.points;
    };
    // Knowing nothing of either, half each.
    expect(blamed()).toBe(10);
    // This berry has often made people ill, and about the ill it still knows nothing.
    Object.assign(portion.amber.illChance, { mean: 0.8, count: 5 });
    expect(blamed()).toBeCloseTo(20 / 1.8);
    // It has been with the ill often, and nothing ever came of it.
    Object.assign(catching, { mean: 0, count: 5 });
    expect(blamed()).toBe(0);
    Object.assign(catching, { mean: 32, count: 5 });
    expect(blamed()).toBeCloseTo(10);
    // It wasn't with anyone ill, or the berry did it no harm.
    v.withIll = { days: 0, points: 0 };
    suspect(v, 'amber', 20);
    expect(v.withIll.points).toBe(0);
  });
});

describe('keeping away from the ill', () => {
  /** An ill person whose company it likes better than that of the other one, who is well. */
  function choice(options: WorldOptions = {}) {
    const { world, people } = together(3, options);
    const [v, ill, well] = people as [Villager, Villager, Villager];
    likes(v, ill, 40);
    likes(v, well, 20);
    makeIll(world, ill);
    return { world, v, ill, well };
  }

  it('is no rule: somebody who has learned nothing of it goes on as before', () => {
    const { world, v, ill } = choice();
    v.mind.beliefs.illnessCost[0] = { mean: 0.3, count: 5 };
    expect(riskOf(world, v, ill)).toBe(0);
    keepCompany(world, v);
    expect(v.companion).toBe(ill.id);
    expect(v.shuns).toBeNull();
  });

  it('comes from what it has learned, and is weighed against what their company does for it', () => {
    const { world, v, ill, well } = choice();
    fears(v, 20);
    keepCompany(world, v);
    expect(v.companion).toBe(well.id);
    expect(v.shuns).toBe(ill.id);
    // A little of it is worth the risk.
    fears(v, 1);
    v.company = 20;
    keepCompany(world, v);
    expect(v.companion).toBe(ill.id);
    expect(v.shuns).toBeNull();
  });

  it('is nothing for somebody ill already, nor in a comparison without it', () => {
    const { world, v, ill } = choice();
    fears(v, 20);
    makeIll(world, v);
    expect(riskOf(world, v, ill)).toBe(0);
    const without = choice({ wary: false });
    fears(without.v, 20);
    keepCompany(without.world, without.v);
    expect(without.v.companion).toBe(without.ill.id);
  });

  it('counts when it thinks of a visit', () => {
    const { world, v, ill, well } = choice();
    expect(bestVisit(world, v)!.host).toBe(ill);
    fears(v, 20);
    expect(bestVisit(world, v)!.host).toBe(well);
    // With nobody else to see, a visit to the ill is worth less than to them well.
    world.villagers = [v, ill];
    const now = planFor(world, v, 'visit').needs;
    ill.sick = null;
    expect(planFor(world, v, 'visit').needs).toBeGreaterThan(now);
  });
});
