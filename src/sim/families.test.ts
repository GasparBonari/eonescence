import { describe, expect, it } from 'vitest';
import { isBaby, yearsOld } from './ages';
import { AVERAGE } from './body';
import { bearerOf } from './babies';
import {
  ADULT_YEARS,
  BABY_DAYS,
  CARE_POINTS,
  COTTAGE_CAPACITY,
  FLOOR_ROOM,
  OLD_YEARS,
  TENT_CAPACITY,
  TICKS_PER_DAY,
  YEAR_DAYS,
} from './constants';
import { cottageWorth, sharingCosts } from './activity';
import { areRelated, liveTogether, mayHaveChild } from './families';
import { bedsIn, homeDoor, moveIn } from './homes';
import { cellAt, cellX, cellZ } from './grid';
import { everyone } from './people';
import { step } from './step';
import type { Villager, World } from './types';
import { die, updateNeeds } from './villager';
import { addNewborn, createWorld } from './world';

const YEAR = YEAR_DAYS * TICKS_PER_DAY;

/** So many grown-ups, each in a tent of its own as far as there are tents, on the morning of day 11. Nobody else. */
function village(people: number): { world: World; people: Villager[] } {
  const world = createWorld('riverbend');
  world.tick = 10 * TICKS_PER_DAY;
  world.villagers = world.villagers.slice(0, people);
  for (const v of world.villagers) Object.assign(v, { born: -4 * YEAR, hunger: 20, home: v.id % world.homes.length });
  return { world, people: world.villagers };
}
/** What `b` has been worth to `a` so far. */
const owes = (a: Villager, b: Villager, points: number) =>
  a.mind.beliefs.ties.push({ id: b.id, company: { mean: points, count: 1 } });
function befriend(a: Villager, b: Villager, points = 2 * CARE_POINTS): void {
  owes(a, b, points);
  owes(b, a, points);
}
/** Everyone has learned what the cold costs in a tent and in a cottage. */
function learnOfHomes(world: World): void {
  for (const { mind } of world.villagers) {
    mind.beliefs.harm.cold.tent = { mean: 10, count: 3 };
    mind.beliefs.harm.cold.cottage = { mean: 0, count: 3 };
    mind.beliefs.sky.coldDays = 3;
  }
}
function cottage(world: World, plot = 0): number {
  const none = world.villagers;
  world.villagers = [];
  moveIn(world, 0, plot);
  world.villagers = none;
  return world.homes.length - 1;
}
function child(world: World, a: Villager, b: Villager, years: number): Villager {
  const c = addNewborn(world, [a, b]);
  return Object.assign(c, { born: world.tick - years * YEAR });
}
const setAge = (v: Villager, years: number, world: World) => Object.assign(v, { born: world.tick - years * YEAR });
const nextDay = (world: World) => {
  world.tick += TICKS_PER_DAY;
  liveTogether(world);
};

describe('couples', () => {
  it('are two grown-ups who are friends to each other', () => {
    const { world, people } = village(6);
    const [a, b, c, d, e, f] = people as [Villager, Villager, Villager, Villager, Villager, Villager];
    befriend(a, b);
    owes(c, d, 2 * CARE_POINTS);
    owes(d, c, CARE_POINTS / 2);
    befriend(e, f);
    setAge(f, ADULT_YEARS - 0.1, world);
    liveTogether(world);
    expect([a, b, c, d, e, f].map((v) => v.partner)).toEqual([b.id, a.id, null, null, null, null]);
    expect(a.events).toContainEqual({ tick: world.tick, kind: 'becameCouple', neighbourId: b.id });
    // It isn't seen to on any other tick than a day's first.
    setAge(f, ADULT_YEARS, world);
    world.tick += 1;
    liveTogether(world);
    expect(e.partner).toBeNull();
  });

  it('brings the closest together first, and nobody twice', () => {
    const { world, people } = village(4);
    const [a, b, c, d] = people as [Villager, Villager, Villager, Villager];
    befriend(a, b, 150);
    befriend(b, c, 300);
    befriend(a, d, 120);
    liveTogether(world);
    expect(people.map((v) => v.partner)).toEqual([d.id, c.id, b.id, a.id]);
  });

  it('are never close relatives: not parents, grandparents, brothers and sisters or aunts, but cousins may be', () => {
    const { world, people } = village(5);
    const [a, b, c, d, e] = people as [Villager, Villager, Villager, Villager, Villager];
    const one = child(world, a, b, 5);
    const half = child(world, b, c, 5);
    // Cousins by their grandmother b.
    const [niece, cousin] = [child(world, one, d, 3), child(world, half, e, 3)];
    expect([areRelated(world, niece, cousin), areRelated(world, cousin, niece)]).toEqual([false, false]);
    const second = child(world, niece, c, 2);
    const related = (x: Villager, y: Villager) => areRelated(world, x, y) && areRelated(world, y, x);
    expect([related(one, a), related(one, half), related(niece, a), related(niece, half)]).toEqual(Array(4).fill(true));
    const strangers = [
      [a, b],
      [one, c],
      [one, d],
    ] as const;
    expect(strangers.some(([x, y]) => related(x, y))).toBe(false);
    expect(areRelated(world, second, a)).toBe(false);
    befriend(one, half);
    liveTogether(world);
    expect([one.partner, half.partner]).toEqual([null, null]);
    // The buried count too.
    world.villagers = world.villagers.filter((v) => v !== b);
    world.ancestors.push({ ...b, death: null!, life: '' });
    expect(related(one, half)).toBe(true);
  });

  it('are over when one dies, or is worth nothing to the other any more', () => {
    const { world, people } = village(4);
    const [a, b, c, d] = people as [Villager, Villager, Villager, Villager];
    befriend(a, b);
    befriend(c, d);
    liveTogether(world);
    die(world, b, 'cold');
    d.mind.beliefs.ties = [];
    nextDay(world);
    expect([a.partner, c.partner, d.partner]).toEqual([null, null, null]);
    expect(c.events.at(-1)).toMatchObject({ kind: 'parted', neighbourId: d.id });
    expect(a.events.some((e) => e.kind === 'parted')).toBe(false);
  });
});

describe('where people live', () => {
  it('has a couple move in together, where there are beds for both, and only in good weather', () => {
    const { world, people } = village(2 + 3 * TENT_CAPACITY);
    const [a, b, ...others] = people as [Villager, Villager, ...Villager[]];
    // Three full tents, with one bed in the first given to each of the couple's neighbours.
    others.forEach((v, i) => (v.home = 2 + Math.floor(i / TENT_CAPACITY)));
    [a.home, b.home] = [0, 1];
    for (const home of world.homes.slice(5)) home.active = false;
    befriend(a, b);
    world.sky.kind = 'storm';
    liveTogether(world);
    expect([a.home, b.home]).toEqual([0, 1]);
    world.sky.kind = 'clear';
    nextDay(world);
    expect(a.home).toBe(b.home);
    const [stays, moves] = a.home === 0 ? [a, b] : [b, a];
    expect(moves.events.at(-1)).toMatchObject({ kind: 'movedHome', why: 'partner', with: stays.id });
    expect(stays.events.some((e) => e.kind === 'movedHome')).toBe(false);
    // The tent it left is taken down.
    expect([world.homes[0]!.active, world.homes[1]!.active].filter(Boolean)).toHaveLength(1);
  });

  it('lets anyone leave a tent for a bed in a cottage, once it has learned that a cottage is warmer', () => {
    const { world, people } = village(COTTAGE_CAPACITY + 1);
    const home = cottage(world);
    liveTogether(world);
    expect(people.some((v) => v.home === home)).toBe(false);
    learnOfHomes(world);
    nextDay(world);
    expect(people.filter((v) => v.home === home)).toHaveLength(COTTAGE_CAPACITY);
    expect(people[0]!.events.at(-1)).toMatchObject({ kind: 'movedHome', why: 'cottage', to: 'cottage' });
  });

  it('lets anyone leave a home with no bed left for one with a bed to spare, until there is one again', () => {
    const { world, people } = village(2 * TENT_CAPACITY - 1);
    people.forEach((v, i) => (v.home = i < TENT_CAPACITY ? 0 : 1));
    for (const home of world.homes.slice(2)) home.active = false;
    liveTogether(world);
    // One bed is free there, and it would be the last.
    expect(people.filter((v) => v.home === 0)).toHaveLength(TENT_CAPACITY);
    people.at(-1)!.alive = false;
    nextDay(world);
    expect(people.filter((v) => v.alive && v.home === 0)).toHaveLength(TENT_CAPACITY - 1);
    expect(people[0]!.events.at(-1)).toMatchObject({ kind: 'movedHome', why: 'room', with: null });
    nextDay(world);
    expect(people.filter((v) => v.alive && v.home === 0)).toHaveLength(TENT_CAPACITY - 1);
  });

  it('moves a family together, or not at all, and to more room when there is no bed left at home', () => {
    const { world, people } = village(5);
    const [a, b, c, d, e] = people as [Villager, Villager, Villager, Villager, Villager];
    learnOfHomes(world);
    const [small, big] = [cottage(world, 0), cottage(world, 1)];
    befriend(a, b);
    [a, b, c, d].forEach((v) => (v.home = small));
    const baby = child(world, a, b, 0.1);
    // Its other parent isn't here, so it goes where this one goes.
    const step = child(world, a, e, 1.5);
    const grown = child(world, a, b, 2.5);
    [c, d].forEach((v) => (v.home = big));
    [baby, step, grown].forEach((v) => (v.home = small));
    e.home = 0;
    // The others are empty, and so taken down.
    for (const home of world.homes.slice(1, small)) home.active = false;
    liveTogether(world);
    // The four of them are too many for the three beds left in the other cottage. Their grown-up child isn't.
    expect([a, b, baby, step].map((v) => v.home)).toEqual(Array(4).fill(small));
    expect(grown.home).toBe(big);
    [c, d, e].forEach((v) => (v.home = 0));
    grown.home = small;
    nextDay(world);
    expect([a, b, baby, step].map((v) => v.home)).toEqual(Array(4).fill(big));
    expect(grown.home).toBe(small);
    expect(cellAt(world.terrain, baby.x, baby.z)).toBe(homeDoor(world, baby));
    expect(step.events.at(-1)).toMatchObject({ kind: 'movedHome', why: 'child', with: a.id });
    expect(a.events.at(-1)).toMatchObject({ kind: 'movedHome', why: 'room' });
  });
});

describe('a home with too few beds', () => {
  const RESTED = 40 / TICKS_PER_DAY;
  /** Six grown-ups, all in one tent of four beds, or as many of them as `there`. */
  function full(there = 6) {
    const { world, people } = village(6);
    people.forEach((v, i) => Object.assign(v, { home: i < there ? 0 : 1, traits: AVERAGE }));
    world.homes.forEach((h, i) => (h.active = i < (there < 6 ? 2 : 1)));
    return { world, people };
  }
  /** Everyone rests at home for a tick. */
  function rest(world: World): void {
    for (const v of world.villagers) {
      const door = homeDoor(world, v);
      Object.assign(v, { x: cellX(world.terrain, door), z: cellZ(world.terrain, door), energy: 50 });
      v.task = { kind: 'rest', destination: door, resting: true };
      updateNeeds(world, v);
    }
  }

  it('gives everyone there less rest, and only they find out what that costs', () => {
    const { world, people } = full(5);
    rest(world);
    const [a, , , , , f] = people as [Villager, Villager, Villager, Villager, Villager, Villager];
    expect(a.energy - 50).toBeCloseTo((RESTED * 4) / 5);
    expect(f.energy - 50).toBeCloseTo(RESTED);
    expect([a, f].map(({ mind }) => mind.beliefs.restShared.count)).toEqual([1, 0]);
    for (const v of people) {
      v.mind.beliefs.restPerTick = { mean: RESTED, count: 5 };
      v.mind.beliefs.activePerTick = { mean: 5 / TICKS_PER_DAY, count: 5 };
    }
    expect([sharingCosts(a) > 0, sharingCosts(f)]).toEqual([true, 0]);
  });

  it('makes a cottage worth building to those who know, until there is room elsewhere', () => {
    const { world, people } = full();
    const [a, b] = people as [Villager, Villager];
    // It knows nothing of weather in tents.
    a.mind.beliefs.restPerTick = { mean: RESTED, count: 5 };
    a.mind.beliefs.activePerTick = { mean: 5 / TICKS_PER_DAY, count: 5 };
    a.mind.beliefs.restShared = { mean: (RESTED * 4) / 6, count: 5 };
    expect([cottageWorth(world, a) > 0, cottageWorth(world, b)]).toEqual([true, 0]);
    world.homes[1]!.active = true;
    expect(cottageWorth(world, a)).toBe(0);
  });

  it('is nobody’s reason to build, nor are tents, once all live in cottages with a bed', () => {
    const { world, people } = village(4);
    learnOfHomes(world);
    const [a] = people as [Villager];
    expect(cottageWorth(world, a)).toBeGreaterThan(0);
    const home = cottage(world);
    for (const v of people) v.home = home;
    expect(cottageWorth(world, a)).toBe(0);
  });
});

describe('births', () => {
  /** A couple at home who may have a child today. */
  function couple() {
    const { world, people } = village(3);
    const [a, b, c] = people as [Villager, Villager, Villager];
    befriend(a, b);
    liveTogether(world);
    expect(a.home).toBe(b.home);
    expect(mayHaveChild(world, a, b)).toBe(true);
    return { world, a, b, c };
  }

  it('take two grown-ups who both eat well, room at home, and no baby there yet', () => {
    const { world, a, b, c } = couple();
    const may = (change: () => void, back: () => void) => {
      change();
      const answer = mayHaveChild(world, a, b);
      back();
      expect(mayHaveChild(world, a, b)).toBe(true);
      return answer;
    };
    expect(
      may(
        () => (a.hunger = 60),
        () => (a.hunger = 20),
      ),
    ).toBe(false);
    const ill = { level: 20, worst: 20, healthLost: 0, since: 0, cause: 'food' as const };
    expect(
      may(
        () => (b.sick = ill),
        () => (b.sick = null),
      ),
    ).toBe(false);
    expect(
      may(
        () => setAge(b, OLD_YEARS, world),
        () => setAge(b, 4, world),
      ),
    ).toBe(false);
    expect(
      may(
        () => (b.home = c.home),
        () => (b.home = a.home),
      ),
    ).toBe(false);
    const all = world.villagers;
    // Beside the two of them, up to one more than it has beds: then the child is the last it takes in.
    const with_ = (lodgers: number) => {
      const more = Array.from({ length: lodgers }, (_, n) => ({ ...c, id: 90 + n, home: a.home }));
      return may(
        () => (world.villagers = [...all, ...more]),
        () => (world.villagers = all),
      );
    };
    expect([with_(TENT_CAPACITY + FLOOR_ROOM - 3), with_(TENT_CAPACITY + FLOOR_ROOM - 2)]).toEqual([true, false]);
    const first = child(world, a, b, 0);
    expect(mayHaveChild(world, a, b)).toBe(false);
    setAge(first, BABY_DAYS / YEAR_DAYS, world);
    expect(mayHaveChild(world, a, b)).toBe(true);
    // Their own family doesn't outgrow the beds.
    child(world, a, b, BABY_DAYS / YEAR_DAYS);
    expect(mayHaveChild(world, a, b)).toBe(false);
  });

  it('bring somebody new, into the arms of a parent, who sets out after half a year knowing only who fed it', () => {
    const { world, a, b } = couple();
    const before = world.villagers.length;
    for (let day = 0; day < 2 * YEAR_DAYS && world.villagers.length === before; day++) nextDay(world);
    const baby = world.villagers.at(-1)!;
    expect(baby).toMatchObject({ id: before, parents: [a.id, b.id], home: a.home, born: world.tick, created: false });
    expect(yearsOld(baby, world.tick)).toBe(0);
    expect(world.villagers.filter((v) => v.name === baby.name)).toEqual([baby]);
    expect(baby.diary).toEqual([{ tick: world.tick, kind: 'born', parents: [a.id, b.id] }]);
    for (const [parent, other] of [
      [a, b],
      [b, a],
    ] as const)
      expect(parent.diary.at(-1)).toMatchObject({ kind: 'hadChild', childId: baby.id, neighbourId: other.id });

    expect([a, b].map((v) => v.carrying).sort()).toEqual(['baby', null]);

    const end = baby.born! + BABY_DAYS * TICKS_PER_DAY;
    let hungriest = 0;
    while (world.tick < end) {
      step(world);
      hungriest = Math.max(hungriest, baby.hunger);
      // The three of them would have to find all their food themselves, at the end of their first summer.
      for (const v of world.villagers.slice(0, before)) v.hunger = Math.min(v.hunger, 40);
      // Nor is this about whether three people get a baby through the winter.
      baby.health = Math.max(baby.health, 50);
    }
    expect(baby.alive).toBe(true);
    expect(hungriest).toBeGreaterThan(30);
    expect(baby.memory).toEqual([]);
    expect(baby.mind.choices).toBe(0);
    step(world);
    expect(baby.diary).toContainEqual({ tick: end, kind: 'setOut' });
    expect(baby.mind.beliefs.sky.since).toBe(end);
    expect(baby.mind.beliefs.sky.storms + baby.mind.beliefs.sky.coldSpells).toBe(0);
    expect(baby.mind.beliefs.ties.length).toBeGreaterThan(0);
    expect(baby.mind.beliefs.ties.every((t) => t.nursed)).toBe(true);
    for (let t = 0; t < 2 * TICKS_PER_DAY; t++) step(world);
    expect(baby.mind.choices).toBeGreaterThan(0);
  });
});

describe('a village over three years', () => {
  const world = createWorld('grow-3');
  let crowded = 0;
  let astray = 0;
  let held = 0;
  let dropped = 0;
  let taught = 0;
  while (world.tick < 3 * YEAR) {
    step(world);
    // Whoever has a baby in their arms has one there that knows it, and the other way round.
    const bearers = world.villagers.filter((v) => v.carrying === 'baby');
    const babies = world.villagers.filter((v) => v.task.kind === 'held');
    held += babies.length;
    for (const v of babies) {
      const by = bearerOf(world, v);
      if (!by?.alive || !v.alive || by.carrying !== 'baby' || by.x !== v.x || by.z !== v.z) dropped += 1;
    }
    if (new Set(babies.map((v) => bearerOf(world, v))).size !== bearers.length) dropped += 1;
    if (world.tick % TICKS_PER_DAY !== 0) continue;
    world.homes.forEach((home, i) => {
      const living = world.villagers.filter((v) => v.alive && v.home === i).length;
      if (living > bedsIn(home) + FLOOR_ROOM || (living > 0 && !home.active)) crowded += 1;
    });
    for (const v of world.villagers) {
      if (v.partner === v.id) astray += 1;
      if (v.alive && isBaby(v, world.tick) && (v.learning.lastSeen || v.memory.length > 0)) taught += 1;
    }
  }
  const born = everyone(world).filter((p) => p.parents);

  it('has babies in arms, each in one pair of them, who learn nothing yet', () => {
    expect(held).toBeGreaterThan(TICKS_PER_DAY);
    expect([dropped, taught]).toEqual([0, 0]);
  });

  it('has children, a home for everyone, and tells of each birth once', () => {
    expect(born.length).toBeGreaterThan(5);
    expect([crowded, astray]).toEqual([0, 0]);
    const told = world.chronicle.entries.filter((e) => e.kind === 'born');
    expect(told.map((e) => [e.id, e.parents, e.tick])).toEqual(born.map((p) => [p.id, p.parents, p.born]));
    expect(new Set(everyone(world).map((p) => p.name)).size).toBe(everyone(world).length);
    expect(everyone(world).map((p) => p.id)).toEqual(everyone(world).map((_, i) => i));
  });

  it('never has close relatives as parents', () => {
    const person = new Map(everyone(world).map((p) => [p.id, p]));
    for (const { parents } of born) {
      const [a, b] = parents!.map((id) => person.get(id)!);
      expect(areRelated(world, a!, b!)).toBe(false);
    }
  });
});
