import { describe, expect, it } from 'vitest';
import { isDecisionPoint, planFor } from './activity';
import {
  babyHeldBy,
  bearerOf,
  canFeed,
  carryAlong,
  cry,
  feedBaby,
  layBabyDown,
  mealSpares,
  needsHands,
  nextToFeed,
  takeUp,
} from './babies';
import {
  ADULT_YEARS,
  BABY_DAYS,
  BABY_MEAL,
  BABY_SIZE,
  CARE_POINTS,
  CRY_EVERY_HUNGER,
  PLAN_HORIZON_TICKS,
  SATED_HUNGER,
  TICKS_PER_DAY,
  URGENT_HUNGER,
  YEAR_DAYS,
} from './constants';
import { record } from './diary';
import { liveTogether, mayHaveChild } from './families';
import { cellAt, cellX, cellZ } from './grid';
import { homeDoor, isInside } from './homes';
import { findPath } from './pathfinding';
import { step } from './step';
import { experience } from './ties';
import type { Villager, World } from './types';
import { decide, die, isAsleep, move } from './villager';
import { addNewborn, createWorld } from './world';

/** Four grown-ups alike in everything, awake at the door of the first tent. The first two live there and have a hungry baby; the others live elsewhere. */
function family(hunger = 50): { world: World; people: [Villager, Villager, Villager, Villager]; baby: Villager } {
  const world = createWorld('riverbend');
  world.tick = 10 * TICKS_PER_DAY;
  world.villagers = world.villagers.slice(0, 4);
  const people = world.villagers as [Villager, Villager, Villager, Villager];
  const [first] = people;
  people.forEach((v, i) => {
    const { traits, talents } = structuredClone(first);
    Object.assign(v, { traits, talents, born: -4 * YEAR_DAYS * TICKS_PER_DAY, hunger: 20, home: i < 2 ? 0 : 1 });
    const door = homeDoor(world, first);
    Object.assign(v, {
      x: cellX(world.terrain, door),
      z: cellZ(world.terrain, door),
      task: { kind: 'idle', untilTick: 0 },
    });
  });
  const baby = addNewborn(world, [people[0], people[1]]);
  record(baby, { tick: world.tick, kind: 'born', parents: [people[0].id, people[1].id] });
  baby.hunger = hunger;
  return { world, people, baby };
}
const kinds = (v: Villager) => v.events.map((e) => e.kind);

describe('a baby in someone’s arms', () => {
  it('goes where they go, and sleeps where it is laid down', () => {
    const { world, people, baby } = family();
    const [a, b] = people;
    expect([isAsleep(baby), isInside(world, baby)]).toEqual([true, true]);
    takeUp(world, a, baby);
    expect([bearerOf(world, baby), babyHeldBy(world, a), a.carrying]).toEqual([a, baby, 'baby']);
    // Nobody can talk to it, and it is out of doors when they are.
    expect([isAsleep(baby), isInside(world, baby)]).toEqual([true, false]);
    a.x += 3;
    carryAlong(world, a);
    expect([baby.x, baby.z]).toEqual([a.x, a.z]);
    takeUp(world, b, baby);
    expect([a.carrying, b.carrying, baby.x]).toEqual([null, 'baby', b.x]);
    layBabyDown(world, b);
    expect([b.carrying, bearerOf(world, baby), babyHeldBy(world, b)]).toEqual([null, undefined, undefined]);
    expect(baby.task).toMatchObject({ kind: 'rest', resting: true });
  });

  it('is in the way of any work but looking for food', () => {
    const with_ = ['eat', 'rest', 'shelter', 'wander', 'visit', 'feed', 'scout'] as const;
    expect(with_.some(needsHands)).toBe(false);
    expect((['harvest', 'gatherWood', 'heal', 'bury', 'mend', 'buildCottage'] as const).every(needsHands)).toBe(true);
  });

  it('is laid down when they die, and out of their arms when it dies itself', () => {
    const { world, people, baby } = family();
    const [a, b] = people;
    takeUp(world, a, baby);
    die(world, a, 'cold');
    expect([a.carrying, baby.task.kind, baby.alive]).toEqual([null, 'rest', true]);
    takeUp(world, b, baby);
    die(world, baby, 'cold');
    expect([b.carrying, babyHeldBy(world, b)]).toEqual([null, undefined]);
  });
});

describe('a hungry baby', () => {
  it('cries about once a day, and whoever holds it thinks again', () => {
    const { world, people, baby } = family(URGENT_HUNGER - 1);
    const [a] = people;
    takeUp(world, a, baby);
    const cries = (hunger: number) => {
      a.mind.interrupted = false;
      const before = baby.hunger;
      baby.hunger = hunger;
      cry(world, baby, before);
      return a.mind.interrupted;
    };
    expect(
      [URGENT_HUNGER - 0.5, URGENT_HUNGER, URGENT_HUNGER + 5, URGENT_HUNGER + CRY_EVERY_HUNGER].map(cries),
    ).toEqual([false, true, false, true]);
    // With nobody holding it, nobody is called away.
    layBabyDown(world, a);
    expect(cries(URGENT_HUNGER + 3 * CRY_EVERY_HUNGER)).toBe(false);
  });
});

describe('someone with a baby in their arms who means to work', () => {
  /** The first of the family, far from home with the baby, thinks of gathering wood a day after its last choice. */
  function away() {
    const { world, people, baby } = family(0);
    const [a] = people;
    takeUp(world, a, baby);
    const path = findPath(world.terrain, homeDoor(world, a), world.terrain.woodcuts[0]!)!;
    const cell = path[Math.min(20, path.length - 1)]!;
    Object.assign(a, { x: cellX(world.terrain, cell), z: cellZ(world.terrain, cell) });
    carryAlong(world, a);
    a.mind.current = 'gatherWood';
    a.mind.skySeen = world.sky.kind;
    a.mind.lastChoice = { tick: world.tick, values: {}, chosen: 'gatherWood', reason: 'learned' };
    a.task = { kind: 'idle', untilTick: world.tick + 1 };
    return { world, a, baby };
  }

  it('brings it home first, and lays it down there', () => {
    const { world, a, baby } = away();
    decide(world, a);
    expect(a.task.kind).toBe('bringHome');
    for (let i = 0; i < 400 && a.task.kind === 'bringHome'; i++) move(world, a);
    expect([babyHeldBy(world, a), isInside(world, baby)]).toEqual([undefined, true]);
    expect([a.mind.current, a.task.kind]).toEqual(['gatherWood', 'gather']);
  });

  it('thinks of nothing else on the way, unless an instinct fires', () => {
    const { world, a } = away();
    decide(world, a);
    world.tick += PLAN_HORIZON_TICKS;
    expect(isDecisionPoint(world, a)).toBe(false);
    a.hunger = 90;
    expect(isDecisionPoint(world, a)).toBe(true);
  });
});

describe('feeding a baby', () => {
  it('takes away its hunger and costs some of one’s own, and both are found out by doing it', () => {
    const { world, people, baby } = family();
    const [a, b, c, d] = people;
    // One is asleep, one far away.
    c.task = { kind: 'rest', destination: cellAt(world.terrain, c.x, c.z), resting: true };
    d.x += 25;
    takeUp(world, a, baby);
    feedBaby(world, a, baby.id);
    expect([baby.hunger, a.hunger]).toEqual([50 - BABY_MEAL, 20 + BABY_MEAL * BABY_SIZE]);
    expect(a.mind.beliefs.feeding).toEqual({
      relief: { mean: BABY_MEAL, count: 1 },
      cost: { mean: BABY_MEAL * BABY_SIZE, count: 1 },
    });
    expect(b.mind.beliefs.feeding.relief.mean).toBe(BABY_MEAL);
    // What it costs can't be seen.
    expect(b.mind.beliefs.feeding.cost.count).toBe(0);
    expect([c, d].map((v) => v.mind.beliefs.feeding.relief.count)).toEqual([0, 0]);
    expect(baby.mind.beliefs.ties).toEqual([{ id: a.id, nursed: { mean: BABY_MEAL, count: 1 } }]);
    expect(a.diary.at(-1)).toMatchObject({ kind: 'fedBaby', babyId: baby.id });
    // It has it at home still in its arms.
    expect(a.carrying).toBe('baby');
  });

  it('takes no more than whoever feeds it has to give', () => {
    const { world, people, baby } = family();
    const [a] = people;
    a.hunger = 95;
    takeUp(world, a, baby);
    feedBaby(world, a, baby.id);
    expect([a.hunger, baby.hunger]).toEqual([100, 50 - 5 / BABY_SIZE]);
  });

  it('is weighed the same by its parents as by anyone who cares as much', () => {
    const { world, people, baby } = family();
    const [a, , c] = people;
    c.home = a.home;
    c.mind = structuredClone(a.mind);
    const plans = () => [a, c].map((v) => planFor(world, v, 'feed'));
    const [parent, stranger] = plans();
    expect(parent).toEqual(stranger);
    // What sets them apart is what they have had of it.
    experience(c, baby.id, 'baby', CARE_POINTS);
    expect(plans()[1]!.later).toBeGreaterThan(stranger!.later);
  });

  it('spares a hungrier baby more, and is only thought of once it is hungry', () => {
    const { world, people, baby } = family(SATED_HUNGER - 1);
    const [a] = people;
    expect(nextToFeed(world, a)).toBeNull();
    baby.hunger = SATED_HUNGER;
    expect(nextToFeed(world, a)).toBe(baby);
    const little = mealSpares(world, a, baby);
    baby.hunger = 80;
    expect(mealSpares(world, a, baby)).toBeGreaterThan(little);
  });

  it('is left to whoever is feeding it, or is on the way and nearer', () => {
    const { world, people, baby } = family();
    const [a, , c] = people;
    const feed = (untilTick: number | null) => ({ kind: 'feed', babyId: baby.id, destination: 0, untilTick }) as const;
    a.x += 5;
    a.task = feed(null);
    // Someone on the way from further off keeps nobody from it.
    expect(canFeed(world, c, baby)).toBe(true);
    expect(canFeed(world, a, baby)).toBe(true);
    c.task = feed(null);
    expect([canFeed(world, a, baby), canFeed(world, c, baby)]).toEqual([false, true]);
    c.task = { kind: 'idle', untilTick: 0 };
    a.task = feed(world.tick + 5);
    expect(canFeed(world, c, baby)).toBe(false);
  });

  it('hands it only to those it lives with, and leaves a neighbour’s baby at its home', () => {
    const { world, people, baby } = family();
    const [a, b, c] = people;
    takeUp(world, a, baby);
    expect([canFeed(world, b, baby), canFeed(world, c, baby)]).toEqual([true, false]);
    layBabyDown(world, a);
    takeUp(world, c, baby);
    feedBaby(world, c, baby.id);
    expect([c.carrying, isInside(world, baby), baby.home]).toEqual([null, true, a.home]);
  });

  it('is not done: then it starves', () => {
    const { world, baby } = family(0);
    world.villagers = [baby];
    const end = world.tick + BABY_DAYS * TICKS_PER_DAY;
    while (baby.alive && world.tick < end) step(world);
    expect(baby.events.at(-1)).toMatchObject({ kind: 'died', cause: 'starvation' });
  });
});

describe('a baby whose parents are both dead', () => {
  it('belongs with whoever feeds it next, and moves in with them', () => {
    const { world, people, baby } = family();
    const [a, b, c, d] = people;
    die(world, a, 'cold');
    takeUp(world, c, baby);
    feedBaby(world, c, baby.id);
    // One of its parents is still there.
    expect(baby.raisedBy).toBeNull();
    die(world, b, 'cold');
    baby.hunger = 50;
    takeUp(world, c, baby);
    feedBaby(world, c, baby.id);
    expect([baby.raisedBy, baby.home, c.carrying]).toEqual([c.id, c.home, 'baby']);
    expect(kinds(c)).toContain('tookIn');
    expect(baby.diary.at(-1)).toMatchObject({ kind: 'takenIn', neighbourId: c.id });
    expect(world.chronicle.entries.some((e) => e.kind === 'takenIn')).toBe(false);
    step(world);
    expect(world.chronicle.entries.at(-1)).toMatchObject({ kind: 'takenIn', id: baby.id, by: c.id });
    // Someone who has a baby gets no other.
    d.home = c.home;
    Object.assign(c, { hunger: 20 });
    expect(mayHaveChild(world, c, d)).toBe(false);
    baby.raisedBy = null;
    expect(mayHaveChild(world, c, d)).toBe(true);
  });

  it('is taken in by nobody if it grows up over the meal', () => {
    const { world, people, baby } = family();
    const [a, b, c] = people;
    die(world, a, 'cold');
    die(world, b, 'cold');
    Object.assign(baby, { born: world.tick - ADULT_YEARS * YEAR_DAYS * TICKS_PER_DAY });
    feedBaby(world, c, baby.id);
    expect(baby.hunger).toBeLessThan(50);
    expect([baby.raisedBy, kinds(c).includes('tookIn')]).toEqual([null, false]);
  });

  it.each([
    ['may become a couple with a neighbour who fed it, as with anyone', false],
    ['never becomes a couple with whoever took it in', true],
  ])('%s, and keeps knowing who fed it', (_, tookIn) => {
    const { world, people, baby } = family();
    const [, , c, d] = people;
    takeUp(world, c, baby);
    feedBaby(world, c, baby.id);
    if (tookIn) baby.raisedBy = c.id;
    Object.assign(baby, { born: world.tick - BABY_DAYS * TICKS_PER_DAY });
    liveTogether(world);
    expect([baby.task.kind, c.carrying]).toEqual(['idle', null]);
    expect(baby.mind.beliefs.ties.map((t) => [t.id, t.nursed?.count])).toEqual([[c.id, 1]]);
    expect(baby.mind.beliefs.feeding.relief.count).toBe(0);
    Object.assign(baby, { born: c.born });
    for (const v of [c, d]) {
      experience(v, baby.id, 'company', 2 * CARE_POINTS);
      experience(baby, v.id, 'company', (v === c ? 3 : 2) * CARE_POINTS);
    }
    world.tick += TICKS_PER_DAY;
    liveTogether(world);
    // Nobody is closer to it than whoever fed it.
    expect([baby.partner, c.partner, d.partner]).toEqual(tookIn ? [d.id, null, baby.id] : [c.id, baby.id, null]);
  });
});
