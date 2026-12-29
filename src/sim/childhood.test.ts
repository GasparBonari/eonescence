import { describe, expect, it } from 'vitest';
import { known, planFor, validActivities } from './activity';
import { canFeed, feedBaby, nextToFeed } from './babies';
import { expectedCare, isChild, leaderOf, noteAlong, sizeOf, trusts, whomToFollow } from './childhood';
import { alonePerDay, expectedCompany, keepCompany } from './company';
import {
  ADULT_YEARS,
  ALONE_PER_DAY,
  BABY_DAYS,
  BABY_MEAL,
  BABY_SIZE,
  CARE_POINTS,
  CHILD_ALONE_PER_DAY,
  CHILD_TRUST,
  COMPANY_BEST_PER_DAY,
  COMPANY_INTERVAL_TICKS,
  COMPANY_WORST_PER_DAY,
  FEED_TICKS,
  GROWN_UP_FOR_CHILD_PER_DAY,
  TICKS_PER_DAY,
  VISIT_MAX_DISTANCE,
  VISIT_REACH,
  YEAR_DAYS,
} from './constants';
import { cellX, cellZ, cellsApart } from './grid';
import { homeDoor, isInside } from './homes';
import { findPath } from './pathfinding';
import { step } from './step';
import { talk } from './talk';
import { experience } from './ties';
import type { Task, Villager, World } from './types';
import { decide, die, isAsleep, move, updateNeeds } from './villager';
import { addNewborn, createWorld, setOut } from './world';

const YEAR = YEAR_DAYS * TICKS_PER_DAY;

/**
 * Four grown-ups alike in everything, awake at the door of the first tent. The
 * first two live there and have a child who sets out today: the first fed it
 * most, the third did once. The third and fourth live next door.
 */
function family(years = BABY_DAYS / YEAR_DAYS): {
  world: World;
  people: [Villager, Villager, Villager, Villager];
  child: Villager;
} {
  const world = createWorld('riverbend');
  world.tick = 2 * YEAR;
  world.villagers = world.villagers.slice(0, 4);
  const people = world.villagers as [Villager, Villager, Villager, Villager];
  const [first] = people;
  people.forEach((v, i) => {
    const { traits, talents } = structuredClone(first);
    Object.assign(v, { traits, talents, born: -2 * YEAR, hunger: 20, home: i < 2 ? 0 : 1 });
    const door = homeDoor(world, first);
    Object.assign(v, {
      x: cellX(world.terrain, door),
      z: cellZ(world.terrain, door),
      task: { kind: 'idle', untilTick: world.tick },
    });
  });
  const child = addNewborn(world, [people[0], people[1]]);
  experience(child, people[0].id, 'nursed', BABY_MEAL, 9);
  experience(child, people[1].id, 'nursed', BABY_MEAL, 5);
  experience(child, people[2].id, 'nursed', BABY_MEAL, 1);
  setOut(world, child);
  Object.assign(child, { born: world.tick - years * YEAR, hunger: 50 });
  return { world, people, child };
}
const follow = (v: Villager): Task => ({ kind: 'follow', leaderId: v.id, destination: 0, resting: false });
/** Puts someone so many steps along the way from their door to the nearest wood. */
function walkOff(world: World, v: Villager, steps: number): void {
  const path = findPath(world.terrain, homeDoor(world, v), world.terrain.woodcuts[0]!)!;
  const cell = path[Math.min(steps, path.length - 1)]!;
  Object.assign(v, { x: cellX(world.terrain, cell), z: cellZ(world.terrain, cell) });
}

describe('a child', () => {
  it('is as small as a baby when it sets out, and grows evenly', () => {
    const half = BABY_DAYS / YEAR_DAYS;
    const size = (years: number) => {
      const { world, child } = family(years);
      return sizeOf(world, child);
    };
    expect(size(half / 2)).toBe(BABY_SIZE);
    expect(size(half)).toBeCloseTo(BABY_SIZE);
    expect(size((half + ADULT_YEARS) / 2)).toBeCloseTo((1 + BABY_SIZE) / 2);
    expect(size(ADULT_YEARS)).toBe(1);
  });

  it('knows nothing when it sets out but who fed it, and how much', () => {
    const { people, child } = family();
    const { ties, fedAlong, childMeal, portion } = child.mind.beliefs;
    expect(ties.map((t) => t.id)).toEqual(people.slice(0, 3).map((v) => v.id));
    expect(fedAlong.mean).toBeCloseTo((15 * BABY_MEAL) / BABY_DAYS);
    expect([childMeal.relief.count, portion.amber.relief.count, portion.violet.illChance.count]).toEqual([0, 0, 0]);
  });
});

describe('whom a child stays with', () => {
  it('is whoever did it most good, for the way there, and is somebody grown', () => {
    const { world, people, child } = family();
    const [a, b, c, d] = people;
    expect(whomToFollow(world, child)).toBe(a);
    // Its parents or not: somebody who did it more good comes first.
    experience(child, d.id, 'fed', 30, 20);
    expect(whomToFollow(world, child)).toBe(d);
    Object.assign(d, { born: world.tick - YEAR });
    expect(isChild(world, d)).toBe(true);
    expect(whomToFollow(world, child)).toBe(a);
    die(world, a, 'cold');
    expect(whomToFollow(world, child)).toBe(b);
    for (const v of [b, c]) die(world, v, 'cold');
    expect(whomToFollow(world, child)).toBeNull();
    expect(validActivities(world, child)).not.toContain('follow');
  });

  it('is only a question for children', () => {
    const { world, people, child } = family();
    experience(people[1], people[0].id, 'fed', 30, 20);
    expect(validActivities(world, people[1])).not.toContain('follow');
    expect(validActivities(world, child)).toContain('follow');
    Object.assign(child, { born: world.tick - ADULT_YEARS * YEAR });
    expect(validActivities(world, child)).not.toContain('follow');
  });

  it('goes along until it chooses something else, or they are gone', () => {
    const { world, people, child } = family();
    const [a] = people;
    child.task = follow(a);
    child.mind.current = 'follow';
    child.mind.skySeen = world.sky.kind;
    child.mind.lastChoice = { tick: world.tick, values: {}, chosen: 'follow', reason: 'learned' };
    walkOff(world, a, 12);
    expect(cellsApart(world.terrain, a, child)).toBeGreaterThan(3 * VISIT_REACH);
    decide(world, child);
    for (let i = 0; i < 400 && child.pathIndex < child.path.length; i++) move(world, child);
    decide(world, child);
    expect(cellsApart(world.terrain, a, child)).toBeLessThanOrEqual(2 * VISIT_REACH);
    expect(leaderOf(world, child)).toBe(a);
    die(world, a, 'cold');
    expect(leaderOf(world, child)).toBeUndefined();
    decide(world, child);
    expect(child.task.kind).not.toBe('follow');
  });

  it('goes in with them wherever they live, and sleeps when they do', () => {
    const { world, people, child } = family();
    const [, , c] = people;
    const door = homeDoor(world, c);
    Object.assign(c, {
      x: cellX(world.terrain, door),
      z: cellZ(world.terrain, door),
      task: { kind: 'rest', destination: door, resting: true },
    });
    Object.assign(child, { task: follow(c), energy: 50 });
    child.mind.current = 'follow';
    child.x = c.x + 1;
    updateNeeds(world, child);
    expect([isInside(world, child), isAsleep(child), child.energy < 50]).toEqual([false, false, true]);
    child.x = c.x;
    const { energy } = child;
    updateNeeds(world, child);
    expect([isInside(world, child), isAsleep(child), child.energy > energy]).toEqual([true, true, true]);
    c.task = { kind: 'idle', untilTick: world.tick };
    updateNeeds(world, child);
    expect([isInside(world, child), isAsleep(child)]).toEqual([false, false]);
  });
});

describe('what staying with someone brings', () => {
  it('is learned after every day of it, from what it was given', () => {
    const { child } = family();
    const before = { ...child.mind.beliefs.fedAlong };
    child.mind.along.points = 40;
    for (let i = 1; i < TICKS_PER_DAY; i++) noteAlong(child);
    expect(child.mind.beliefs.fedAlong).toEqual(before);
    noteAlong(child);
    expect(expectedCare(child)).toBeGreaterThan(before.mean);
    expect(child.mind.along).toEqual({ ticks: 0, points: 0 });
  });

  it('decides whether it stays: the more it was given, the better the plan', () => {
    const { world, child } = family();
    const plan = () => planFor(world, child, 'follow').needs;
    const some = plan();
    child.mind.beliefs.fedAlong.mean += 20;
    expect(plan()).toBeGreaterThan(some);
  });

  it('is company too, and the smaller it is, the lonelier alone', () => {
    const { world, people, child } = family();
    const [a, , , d] = people;
    expect(alonePerDay(world, child)).toBeCloseTo(CHILD_ALONE_PER_DAY);
    expect(alonePerDay(world, a)).toBe(ALONE_PER_DAY);
    // Of opposite natures, and yet.
    Object.assign(d, { nature: (child.nature + 0.5) % 1 });
    world.villagers = [d, child];
    Object.assign(child, { company: 50, task: follow(d) });
    const usual = { ...child.mind.beliefs.company.usual };
    d.mood = 0;
    while ((world.tick + child.id) % COMPANY_INTERVAL_TICKS !== 0) world.tick += 1;
    keepCompany(world, child);
    expect(expectedCompany(world, child, d)).toBeCloseTo(GROWN_UP_FOR_CHILD_PER_DAY);
    // What it is like otherwise is another matter.
    expect(child.mind.beliefs.company.usual).toEqual(usual);
  });

  it('is not all: children are glad of each other, and grown-ups of whoever suits them', () => {
    const { world, people, child } = family();
    const [a, , , d] = people;
    Object.assign(d, { nature: (child.nature + 0.5) % 1, born: world.tick - YEAR, mood: 0 });
    Object.assign(a, { nature: d.nature });
    /** What a day beside this one does, as it feels it. */
    const felt = (v: Villager, other: Villager) => {
      world.villagers = [v, other];
      Object.assign(v, { company: 50, task: { kind: 'idle', untilTick: world.tick } });
      other.mood = 0;
      do world.tick += 1;
      while ((world.tick + v.id) % COMPANY_INTERVAL_TICKS !== 0);
      keepCompany(world, v);
      return ((v.company - 50) * TICKS_PER_DAY) / COMPANY_INTERVAL_TICKS;
    };
    expect(felt(child, d)).toBeCloseTo(COMPANY_BEST_PER_DAY);
    expect(felt(d, child)).toBeCloseTo(COMPANY_BEST_PER_DAY);
    expect(felt(a, child)).toBeCloseTo(COMPANY_WORST_PER_DAY);
  });
});

describe('feeding a child', () => {
  it('costs more the bigger it is, and is learned apart from feeding a baby', () => {
    const { world, people, child } = family(1.25);
    const [a, b] = people;
    const size = (1 + BABY_SIZE) / 2;
    expect(sizeOf(world, child)).toBeCloseTo(size);
    feedBaby(world, a, child.id);
    expect(child.hunger).toBe(50 - BABY_MEAL);
    expect(a.hunger).toBeCloseTo(20 + BABY_MEAL * size);
    const { feeding, childMeal } = a.mind.beliefs;
    expect([feeding.relief.count, known(childMeal.relief), childMeal.cost.mean]).toEqual([
      0,
      BABY_MEAL,
      expect.closeTo(BABY_MEAL * size),
    ]);
    expect([b.mind.beliefs.childMeal.relief.mean, b.mind.beliefs.feeding.relief.count]).toEqual([BABY_MEAL, 0]);
  });

  it('is for grown-ups who are near enough to see that it is hungry', () => {
    const { world, people, child } = family();
    const [a, b] = people;
    expect(nextToFeed(world, a)).toBe(child);
    expect(validActivities(world, a)).toContain('feed');
    a.x += VISIT_MAX_DISTANCE + 1;
    expect(canFeed(world, a, child)).toBe(false);
    Object.assign(b, { born: world.tick - YEAR });
    expect(nextToFeed(world, b)).not.toBeNull();
    expect(validActivities(world, b)).not.toContain('feed');
    // It sees to itself.
    child.task = { kind: 'eat', patchId: 0, untilTick: world.tick + 5 };
    expect(canFeed(world, b, child)).toBe(false);
  });

  it('is done where it is: it stands still for it, and remembers who it was', () => {
    const { world, people, child } = family();
    const [, , , d] = people;
    d.mind.skySeen = world.sky.kind;
    d.mind.current = 'feed';
    d.mind.lastChoice = { tick: world.tick, values: {}, chosen: 'feed', reason: 'learned' };
    d.task = { kind: 'feed', babyId: child.id, destination: 0, untilTick: null };
    walkOff(world, child, 3);
    child.task = { kind: 'wander', destination: 0 };
    d.x = child.x;
    d.z = child.z;
    decide(world, d);
    expect(d.task).toMatchObject({ kind: 'feed', untilTick: world.tick + FEED_TICKS });
    expect([d.carrying, child.task]).toEqual([null, { kind: 'idle', untilTick: world.tick + FEED_TICKS }]);
    feedBaby(world, d, child.id);
    expect(child.mind.beliefs.ties.find((t) => t.id === d.id)?.nursed?.count).toBe(1);
  });

  it('is weighed the same by its parents as by anyone who cares as much', () => {
    const { world, people, child } = family();
    const [a, , c] = people;
    c.home = a.home;
    c.mind = structuredClone(a.mind);
    const plans = () => [a, c].map((v) => planFor(world, v, 'feed'));
    const [parent, stranger] = plans();
    expect(parent).toEqual(stranger);
    experience(c, child.id, 'baby', CARE_POINTS);
    expect(plans()[1]!.later).toBeGreaterThan(stranger!.later);
  });
});

describe('a child who has nobody left', () => {
  it('belongs with whoever feeds it, and moves in if there is a bed', () => {
    const { world, people, child } = family();
    const [a, b, c] = people;
    die(world, a, 'cold');
    feedBaby(world, c, child.id);
    expect(child.raisedBy).toBeNull();
    die(world, b, 'cold');
    child.hunger = 50;
    const full = structuredClone(world);
    feedBaby(world, c, child.id);
    expect([child.raisedBy, child.home]).toEqual([c.id, c.home]);
    // The same with the tent next door full.
    const [cc, twin] = [c.id, child.id].map((id) => full.villagers.find((v) => v.id === id)!) as [Villager, Villager];
    for (let i = 0; i < 8; i++) full.villagers.push({ ...structuredClone(cc), id: 100 + i });
    feedBaby(full, cc, twin.id);
    expect([twin.raisedBy, twin.home]).toEqual([cc.id, 0]);
  });
});

describe('what a child is told', () => {
  /** Someone who has learned what a good portion does tells everyone in earshot. */
  function told(points: number): number {
    const { world, people, child } = family();
    const [, , , d] = people;
    world.villagers = [d, child];
    d.mind.beliefs.grainRelief = { mean: 35, count: 20 };
    if (points > 0) experience(child, d.id, 'fed', points);
    expect(trusts(world, child, d)).toBe(points >= CHILD_TRUST);
    for (let i = 0; i < TICKS_PER_DAY; i++) {
      talk(world, d);
      world.tick += 1;
    }
    return child.mind.beliefs.grainRelief.count;
  }

  it('it believes only of someone who did it good', () => {
    expect(told(0)).toBe(0);
    expect(told(CHILD_TRUST - 1)).toBe(0);
    expect(told(CHILD_TRUST)).toBeGreaterThan(0);
  });

  it('makes no difference to grown-ups', () => {
    const { world, people } = family();
    expect(trusts(world, people[0], people[3])).toBe(true);
  });
});

describe('a village', () => {
  it('has children who stay with someone, and are fed', () => {
    const world = createWorld('elm');
    let stayed = 0;
    let fed = 0;
    for (let i = 0; i < 40 * TICKS_PER_DAY; i++) {
      step(world);
      for (const v of world.villagers) {
        if (v.task.kind === 'follow') stayed += 1;
        const last = v.events.at(-1);
        if (last?.kind === 'wasFed' && last.tick === world.tick - 1 && v.task.kind !== 'held') fed += 1;
      }
    }
    expect(stayed).toBeGreaterThan(0);
    expect(fed).toBeGreaterThan(0);
  });
});
