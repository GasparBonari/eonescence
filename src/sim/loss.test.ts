import { describe, expect, it } from 'vitest';
import { companyOf, expectedCompany, keepCompany, worthOf } from './company';
import {
  CLOSEST_KEPT,
  COMPANY_BEST_PER_DAY,
  COMPANY_INTERVAL_TICKS,
  KNOWING_HALF_DAYS,
  KNOWING_MOST,
  TICKS_PER_DAY,
} from './constants';
import { noteCompany, unmatched } from './diary';
import type { DiaryEntry, Villager, World } from './types';
import { die } from './villager';
import { addNewborn, createWorld } from './world';

const only = <K extends DiaryEntry['kind']>(v: Villager, kind: K) =>
  v.diary.filter((e): e is Extract<DiaryEntry, { kind: K }> => e.kind === kind);

const setNature = (v: Villager, nature: number) => ((v as { nature: number }).nature = nature);

/** `v` remembers so many days with each, and what one of them did for it. */
function knows(v: Villager, people: readonly { id: number; perDay: number; days: number }[]): void {
  v.mind.beliefs.ties = people.map(({ id, perDay, days }) => ({ id, company: { mean: perDay, count: days } }));
}

/** Five people of different homes, none of them children. */
function five(): { world: World; people: [Villager, Villager, Villager, Villager, Villager] } {
  const world = createWorld('riverbend');
  const homes = new Set<number | null>();
  const people = world.villagers.filter((v) => {
    if (homes.has(v.home)) return false;
    homes.add(v.home);
    (v as { born: number }).born = -4 * 120 * TICKS_PER_DAY;
    return true;
  });
  return { world, people: people.slice(0, 5) as [Villager, Villager, Villager, Villager, Villager] };
}

describe('getting to know someone', () => {
  it('makes company count for more the longer two have been together, good or bad', () => {
    const { world, people } = five();
    const [a, b] = people;
    setNature(a, 0.3);
    setNature(b, 0.3);
    const after = (days: number) => {
      knows(a, [{ id: b.id, perDay: 20, days }]);
      return companyOf(world, a, b) / worthOf(a, b);
    };
    expect(companyOf(world, b, a) / worthOf(b, a)).toBeCloseTo(1);
    expect(after(KNOWING_HALF_DAYS)).toBeCloseTo((1 + KNOWING_MOST) / 2);
    expect(after(2)).toBeGreaterThan(after(1));
    expect(after(1000)).toBeLessThan(KNOWING_MOST);
    setNature(b, 0.8);
    expect(worthOf(a, b)).toBeLessThan(0);
    expect(after(KNOWING_HALF_DAYS)).toBeCloseTo((1 + KNOWING_MOST) / 2);
  });

  it('isn’t known beforehand: what someone expects is what it has felt', () => {
    const { world, people } = five();
    const [a, b] = people;
    setNature(a, 0.3);
    setNature(b, 0.3);
    knows(a, [{ id: b.id, perDay: 12, days: 8 }]);
    expect(expectedCompany(world, a, b)).toBe(12);
    Object.assign(b, { x: a.x, z: a.z, mood: 0 });
    a.task = b.task = { kind: 'idle', untilTick: Infinity };
    world.villagers = [a, b];
    a.mind.beliefs.company.alone = { mean: -15, count: 5 };
    for (let i = 0; i < TICKS_PER_DAY / COMPANY_INTERVAL_TICKS; i++) {
      a.company = 50;
      world.tick += COMPANY_INTERVAL_TICKS - ((world.tick + a.id) % COMPANY_INTERVAL_TICKS);
      keepCompany(world, a);
    }
    expect(expectedCompany(world, a, b)).toBeGreaterThan(12);
    expect(expectedCompany(world, a, b)).toBeLessThan(companyOf(world, a, b));
  });

  it('goes for babies too, apart from what they are like later, and not for children, who take people as they come', () => {
    const { world, people } = five();
    const [a, b] = people;
    const baby = addNewborn(world, [a, b]);
    expect(companyOf(world, a, baby)).toBe(COMPANY_BEST_PER_DAY);
    a.mind.beliefs.ties = [{ id: baby.id, baby: { mean: 40, count: KNOWING_HALF_DAYS } }];
    expect(companyOf(world, a, baby)).toBeCloseTo((COMPANY_BEST_PER_DAY * (1 + KNOWING_MOST)) / 2);
    (baby as { born: number }).born = -4 * 120 * TICKS_PER_DAY;
    expect(companyOf(world, a, baby)).toBeCloseTo(worthOf(a, baby));

    (a as { born: number }).born = world.tick - 120 * TICKS_PER_DAY;
    const first = companyOf(world, a, b);
    knows(a, [{ id: b.id, perDay: 20, days: 20 }]);
    expect(companyOf(world, a, b)).toBe(first);
  });
});

describe('losing someone', () => {
  it('changes nothing in what others feel, need or believe: there is no rule about grief', () => {
    const { world, people } = five();
    const [x, ...others] = people;
    others.forEach((v) => knows(v, [{ id: x.id, perDay: 40, days: 10 }]));
    x.partner = others[0].id;
    others[0].partner = x.id;
    const state = () =>
      structuredClone(world.villagers.filter((v) => v.id !== x.id)).map((v) => ({ ...v, diary: null, partner: null }));
    const before = state();
    die(world, x, 'old age');
    expect(state()).toEqual(before);
    expect(others[0].partner).toBeNull();
  });

  it('is in the diary of whoever it was closest to of all the living, and in nobody else’s', () => {
    const { world, people } = five();
    const [x, near, far, stranger, dead] = people;
    const rest = world.villagers.filter((v) => !people.includes(v));
    die(world, dead, 'cold');
    const three = rest.slice(0, CLOSEST_KEPT).map((v, i) => ({ id: v.id, perDay: 30 - i, days: 5 }));
    // The dead don't count: whoever comes after them is as close as anyone alive.
    knows(near, [{ id: dead.id, perDay: 40, days: 9 }, ...three.slice(1), { id: x.id, perDay: 20, days: 5 }]);
    knows(far, [...three, { id: x.id, perDay: 20, days: 5 }]);
    die(world, x, 'old age');
    expect(only(near, 'lostClose')).toEqual([
      {
        tick: world.tick,
        kind: 'lostClose',
        neighbourId: x.id,
        cause: 'old age',
        partner: false,
        home: null,
        company: { days: 5, perDay: 20 },
        asGood: three[1]!.id,
      },
    ]);
    for (const v of [far, stranger]) expect(only(v, 'lostClose')).toEqual([]);
    for (const v of rest) expect(only(v, 'lostClose')).toEqual([]);
    const mates = world.villagers.filter((v) => v.alive && v.home === x.home);
    expect(mates.length).toBeGreaterThan(0);
    for (const v of mates) expect(only(v, 'lostHousemate')).toHaveLength(1);
  });

  it('is in a partner’s diary however close they were, and stands there once for a housemate', () => {
    const { world, people } = five();
    const [x, partner] = people;
    x.partner = partner.id;
    partner.partner = x.id;
    partner.home = x.home;
    die(world, x, 'sickness');
    expect(only(partner, 'lostClose')).toMatchObject([{ partner: true, home: 'tent', company: null, asGood: null }]);
    expect(only(partner, 'lostHousemate')).toEqual([]);
  });

  it('lasts until somebody’s company does as much good', () => {
    const { world, people } = five();
    const [x, v, other, third] = people;
    knows(v, [
      { id: x.id, perDay: 35, days: 6 },
      { id: other.id, perDay: 20, days: 4 },
    ]);
    die(world, x, 'old age');
    expect(only(v, 'lostClose')).toMatchObject([{ company: { days: 6, perDay: 35 }, asGood: null }]);
    noteCompany(v, 100, other.id, { mean: 34, count: 7 });
    // A good hour says little yet.
    noteCompany(v, 100, third.id, { mean: 60, count: 0.2 });
    expect(only(v, 'asGoodAs')).toEqual([]);
    expect(unmatched(v.diary).map((e) => e.neighbourId)).toEqual([x.id]);
    noteCompany(v, 200, other.id, { mean: 36, count: 9 });
    noteCompany(v, 205, other.id, { mean: 37, count: 9.1 });
    expect(only(v, 'asGoodAs')).toEqual([
      { tick: 200, kind: 'asGoodAs', neighbourId: other.id, lost: [x.id], perDay: 36 },
    ]);
    expect(unmatched(v.diary)).toEqual([]);
  });

  it('is nothing a baby keeps', () => {
    const { world, people } = five();
    const [a, b] = people;
    const baby = addNewborn(world, [a, b]);
    baby.mind.beliefs.ties = [{ id: a.id, nursed: { mean: 30, count: 5 } }];
    die(world, a, 'old age');
    expect(only(baby, 'lostClose')).toEqual([]);
  });
});
