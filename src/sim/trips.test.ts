import { describe, expect, it } from 'vitest';
import { createWorld, step, TICKS_PER_DAY, treeOf, type Villager, type World } from '.';
import { planFor, validActivities } from './activity';
import { bestTrip } from './company';
import { writeChronicle } from './chronicle';
import { FACT_MEMORY, VISIT_TICKS } from './constants';
import { settle } from './founding';
import { homeDoor } from './homes';
import { cellAt, cellX, cellZ } from './grid';
import { homePart, thinkOfLeaving } from './moving';
import { layToRest } from './people';
import { talk } from './talk';
import { partOf } from './terrain';
import { twoVillages } from './twoVillages';
import { decide, die, move } from './villager';

/** Two villages, and one of each: `a` is used to little company, and knows that `b`'s does it good. */
function apart(usual = 10) {
  const world = twoVillages('two-1');
  const [a, b] = [world.villagers[0]!, world.villagers[1]!] as [Villager, Villager];
  a.company = usual;
  a.hunger = 0;
  a.mind.beliefs.mornings.company = { mean: usual, count: 20 };
  a.mind.beliefs.company.alone = { mean: -25, count: 5 };
  a.mind.beliefs.ties = [{ id: b.id, company: { mean: 90, count: 5 } }];
  for (const v of world.villagers) v.diary = [{ tick: 0, kind: 'arrived' }];
  // Nobody else is about.
  for (const v of world.villagers) if (v !== a && v !== b) v.task = { kind: 'rest', destination: 0, resting: true };
  return { world, a, b };
}
const place = (world: World, v: Villager, cell: number) =>
  Object.assign(v, { x: cellX(world.terrain, cell), z: cellZ(world.terrain, cell), path: [], pathIndex: 0 });
const partAt = (world: World, v: Villager) => partOf(world.terrain, cellAt(world.terrain, v.x, v.z));
/** It means to go and see somebody. */
function setOut(world: World, v: Villager): void {
  Object.assign(v, { task: { kind: 'idle', untilTick: 0 } });
  Object.assign(v.mind, { current: 'travel', lastChoice: { tick: world.tick }, interrupted: false });
  decide(world, v);
}

describe('going to see someone in another village', () => {
  it('is an option for whoever knows somebody there, and nobody else', () => {
    const { world, a, b } = apart();
    expect(bestTrip(world, a)!.host).toBe(b);
    expect(validActivities(world, a)).toContain('travel');
    expect(validActivities(world, b)).not.toContain('travel');
    b.alive = false;
    expect(validActivities(world, a)).not.toContain('travel');
    const alone = createWorld('two-1');
    alone.villagers[0]!.mind.beliefs.ties = [{ id: 1, company: { mean: 90, count: 5 } }];
    expect(bestTrip(alone, alone.villagers[0]!)).toBeNull();
  });

  it('is worth more the lonelier somebody usually is, the better the company and the shorter the way', () => {
    const worth = (usual: number, company = 90, near = false) => {
      const { world, a, b } = apart(usual);
      a.mind.beliefs.ties[0]!.company!.mean = company;
      if (near) place(world, a, homeDoor(world, b));
      return bestTrip(world, a)!.worth;
    };
    expect(worth(0)).toBeGreaterThan(worth(30));
    expect(worth(0)).toBeGreaterThan(0);
    // With enough company at home, days alone on the way cost more than the visit gives.
    expect(worth(80)).toBeLessThan(0);
    expect(worth(10)).toBeGreaterThan(worth(10, 20));
    expect(worth(30, 90, true)).toBeGreaterThan(worth(30));
  });

  it('goes by what trips have been worth, the more of them it has made', () => {
    const { world, a } = apart();
    const guess = bestTrip(world, a)!.worth;
    a.mind.beliefs.trips = { mean: -8, count: FACT_MEMORY / 2 };
    expect(bestTrip(world, a)!.worth).toBeCloseTo((guess - 8) / 2);
    a.mind.beliefs.trips.count = FACT_MEMORY;
    expect(bestTrip(world, a)!.worth).toBeCloseTo(-8);
    expect(planFor(world, a, 'travel').later).toBeCloseTo(-8);
  });

  it('walks to their home, asks there where they are, and stays as long as the way took', () => {
    const { world, a, b } = apart();
    const { stay } = bestTrip(world, a)!;
    setOut(world, a);
    expect(a.task).toMatchObject({
      kind: 'visit',
      hostId: b.id,
      untilTick: null,
      away: { village: world.villages[1]!.name },
    });
    expect(a.mind.trip).toBe(world.tick);
    expect(a.path.at(-1)).toBe(homeDoor(world, b));
    // Asleep, or away: it can't know before it is there.
    b.task = { kind: 'rest', destination: 0, resting: true };
    place(world, a, homeDoor(world, b));
    decide(world, a);
    expect(a.task).toEqual({ kind: 'idle', untilTick: world.tick + VISIT_TICKS / 2 });

    b.task = { kind: 'idle', untilTick: 9999 };
    place(world, b, world.villages[1]!.places.plaza);
    setOut(world, a);
    for (let i = 0; i < 200 && a.path.length > a.pathIndex; i++) move(world, a);
    expect(a.task).toMatchObject({ hostId: b.id });
    expect((a.task as { untilTick: number }).untilTick).toBeGreaterThanOrEqual(world.tick + VISIT_TICKS);
    expect(stay).toBeGreaterThan(3 * TICKS_PER_DAY);
    const went = { kind: 'visited', neighbourId: b.id, village: world.villages[1]!.name };
    expect(a.diary.filter((e) => e.kind === 'visited')).toEqual([expect.objectContaining(went)]);
  });

  it('knows that somebody is out only in their part of the land', () => {
    const { world, a, b } = apart();
    place(world, b, world.villages[0]!.places.plaza);
    expect(bestTrip(world, a)!.host).toBe(b);
    place(world, a, homeDoor(world, b));
    expect(bestTrip(world, a)).toBeNull();
  });

  it('finds out every morning away how the day was against one at home, and leaves its mornings at home alone', () => {
    const { world, a, b } = apart();
    const { mornings, trips } = a.mind.beliefs;
    mornings.hunger = { mean: 20, count: 20 };
    mornings.energy = { mean: 80, count: 20 };
    const dawn = (company: number) => {
      world.tick += TICKS_PER_DAY - (world.tick % TICKS_PER_DAY);
      Object.assign(a, { hunger: 20, energy: 80, company });
      thinkOfLeaving(world);
    };
    // Looking for food there is no trip.
    place(world, a, homeDoor(world, b));
    dawn(10);
    expect(trips.count).toBe(0);
    a.mind.trip = world.tick;
    dawn(100);
    expect(trips).toMatchObject({ count: 1 });
    expect(trips.mean).toBeCloseTo(0.15 * 81 * a.traits.sociability);
    expect(mornings.company.count).toBe(21);
    a.healthLost += 30;
    dawn(10);
    expect(trips.mean).toBeCloseTo((0.15 * 81 * a.traits.sociability - 30) / 2);
    // Home again.
    place(world, a, homeDoor(world, a));
    dawn(10);
    expect([a.mind.trip, trips.count, mornings.company.count]).toEqual([null, 2, 22]);
  });

  it('is over for whoever makes its home there', () => {
    const { world, a } = apart();
    a.mind.trip = 5;
    settle(world, [a], 1);
    expect(a.mind.trip).toBeNull();
  });
});

describe('news from one village in another', () => {
  it('can be followed through whoever told it, and where', () => {
    const { world, a, b } = apart();
    const { heals } = world.herbs;
    world.tick = 300 - b.id;
    b.diary.push({ tick: 100, kind: 'foundHerb', herb: heals, patientId: b.id });
    b.mind.beliefs.herbRelief[heals] = { mean: 18, count: 2 };
    b.task = { kind: 'idle', untilTick: 9999 };
    place(world, a, cellAt(world.terrain, b.x, b.z));
    talk(world, b);
    const { knowers, villages } = treeOf(world, 'herbs');
    expect(knowers).toEqual([
      expect.objectContaining({ id: b.id, village: 1, across: null }),
      expect.objectContaining({ id: a.id, from: b.id, village: 0, across: { from: 1, at: 1 } }),
    ]);
    expect(villages).toEqual([
      { id: a.id, tick: world.tick, movedFrom: null },
      { id: b.id, tick: 100, movedFrom: null },
    ]);
  });

  it('comes with whoever knew it and moved, and in the village they left stays with those who learned it there', () => {
    const { world, a, b } = apart();
    const { heals } = world.herbs;
    const name = (n: number) => world.villages[n]!.name;
    a.diary.push({ tick: 100, kind: 'foundHerb', herb: heals, patientId: a.id });
    a.diary.push({ tick: 200, kind: 'settled', village: name(1), from: name(0), founded: false, others: 0 });
    settle(world, [a], 1);
    a.diary.pop();
    b.diary.push({ tick: 300, kind: 'toldFact', neighbourId: a.id, topic: 'herbs', from: a.id, herb: heals });
    const { knowers, villages } = treeOf(world, 'herbs');
    expect(knowers.map(({ id, village, across }) => [id, village, across])).toEqual([
      [a.id, 0, null],
      [b.id, 1, null],
    ]);
    expect(villages).toEqual([
      { id: a.id, tick: 100, movedFrom: null },
      { id: a.id, tick: 201, movedFrom: 0 },
    ]);
  });
});

describe('the dead', () => {
  it('count for the village they lived in, wherever they are buried', () => {
    const { world, b } = apart();
    const { heals } = world.herbs;
    b.diary.push({ tick: 100, kind: 'foundHerb', herb: heals, patientId: b.id });
    die(world, b, 'cold');
    world.tick += 1;
    writeChronicle(world);
    world.deaths[0]!.grave = { village: 0, plot: 0, by: 0, tick: 5 };
    layToRest(world);
    expect(world.ancestors).toHaveLength(1);
    expect(treeOf(world, 'herbs').villages).toEqual([null, { id: b.id, tick: 100, movedFrom: null }]);
  });
});

describe('in worlds with two villages', () => {
  it('whoever is left alone in one sets out to see friends in the other by itself, and finds out what that is worth', () => {
    const world = twoVillages('two-5');
    const last = world.villagers.filter((v) => homePart(world, v) === 0).slice(0, 4);
    world.villagers = world.villagers.filter((v) => homePart(world, v) !== 0 || last.includes(v));
    const friends = world.villagers.filter((v) => !last.includes(v));
    last.forEach((v, i) => {
      v.mind.beliefs.ties = [{ id: friends[i]!.id, company: { mean: 90, count: 5 } }];
    });
    const guests = new Set<Villager>();
    for (let t = 0; t < 40 * TICKS_PER_DAY; t++) {
      step(world);
      for (const v of last)
        if (v.task.kind === 'visit' && v.task.away && homePart(world, v) !== partAt(world, v)) guests.add(v);
    }
    expect(guests.size).toBeGreaterThan(0);
    for (const v of guests) expect(v.mind.beliefs.trips.count).toBeGreaterThan(0);
  });
});
