import { describe, expect, it } from 'vitest';
import { expectedLoad, loadOf, observe } from './activity';
import { createAge, stageOf, strengthOf, vigour, yearsOld } from './ages';
import { AVERAGE, oldFrom } from './body';
import { applyCommand } from './commands';
import {
  ADULT_YEARS,
  CHALLENGES,
  ELDER_COUNT,
  LIFE_YEARS_MAX,
  LIFE_YEARS_MIN,
  NEWBORN_STRENGTH,
  NEWCOMER_YEARS,
  OLD_YEARS,
  SETTLER_YEARS,
  TICKS_PER_DAY,
  YEAR_DAYS,
} from './constants';
import { everyDeath } from './burial';
import { everyone } from './people';
import { abilityFor } from './skills';
import { step } from './step';
import type { Villager, World } from './types';
import { createWorld } from './world';

const YEAR = YEAR_DAYS * TICKS_PER_DAY;
const setAge = (v: Villager, years: number, tick = 0) => Object.assign(v, { born: tick - Math.round(years * YEAR) });
const live = (world: World, days: number) => {
  for (let i = 0; i < days * TICKS_PER_DAY; i++) step(world);
};

describe('growing up and growing old', () => {
  it('has strength grow until two, stay until eight, and fade after that', () => {
    expect(vigour(0)).toBe(NEWBORN_STRENGTH);
    expect(vigour(1)).toBeCloseTo((NEWBORN_STRENGTH + 1) / 2);
    for (const years of [ADULT_YEARS, 5, OLD_YEARS]) expect(vigour(years)).toBe(1);
    expect(vigour(9)).toBeLessThan(1);
    expect(vigour(10)).toBeLessThan(vigour(9));
    expect(vigour(LIFE_YEARS_MAX)).toBeCloseTo(0.5);
    // No jumps.
    for (let y = 0; y < LIFE_YEARS_MAX; y += 0.01) expect(Math.abs(vigour(y + 0.01) - vigour(y))).toBeLessThan(0.01);
    expect([1.99, 2, 7.99, 8].map((y) => stageOf(y))).toEqual(['child', 'adult', 'adult', 'old']);
  });

  it('changes how much someone carries and how fast it works, but not the trait', () => {
    const v = createWorld('riverbend').villagers[0]!;
    v.traits.strength = 1;
    (v.talents as { farming: number }).farming = 1;
    const loads = [1, 5, 10.5].map((years) => {
      setAge(v, years);
      expect(strengthOf(v, 0)).toBeCloseTo(vigour(years));
      return loadOf(abilityFor(v, 'farming', 0), 'grain');
    });
    expect(loads[0]).toBeLessThan(loads[1]!);
    expect(loads[2]).toBeLessThan(loads[1]!);
    expect(v.traits.strength).toBe(1);
  });

  it('is found out only from what its trips bring: nothing tells the old that they are weaker', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[0]!;
    setAge(v, 5);
    for (let i = 0; i < 10; i++) observe(v.mind.beliefs.brings.farming, 6);
    setAge(v, 10.5);
    expect(expectedLoad(world, v, 'grain')).toBe(6);
    for (let i = 0; i < 40; i++) observe(v.mind.beliefs.brings.farming, 3);
    expect(expectedLoad(world, v, 'grain')).toBeCloseTo(3, 0);
  });

  it('goes into the diary on the day it happens, once', () => {
    const world = createWorld('riverbend');
    const [child, adult, settled] = world.villagers as [Villager, Villager, Villager];
    for (const v of [adult, settled]) Object.assign(v, { traits: AVERAGE });
    setAge(child, ADULT_YEARS - 1.5 / YEAR_DAYS);
    setAge(adult, OLD_YEARS - 2.5 / YEAR_DAYS);
    // Turned old the day before it came: that is not part of its life here.
    setAge(settled, OLD_YEARS + 0.5 / YEAR_DAYS);
    live(world, 5);
    const grew = (v: Villager) => v.diary.filter((e) => e.kind === 'grewUp' || e.kind === 'grewOld');
    expect(grew(child)).toEqual([{ tick: 2 * TICKS_PER_DAY, kind: 'grewUp' }]);
    expect(grew(adult)).toEqual([{ tick: 3 * TICKS_PER_DAY, kind: 'grewOld' }]);
    expect(grew(settled)).toEqual([]);
  });
});

describe('how old people are when they come', () => {
  it('has settlers of all ages, and elders who have begun to grow old', () => {
    for (const seed of ['riverbend', 'meadow-3', 'heron-7']) {
      const { villagers } = createWorld(seed);
      const ages = villagers.map((v) => yearsOld(v, 0)!);
      const elders = villagers.filter((v) => v.elder);
      expect(elders).toHaveLength(ELDER_COUNT);
      for (const v of villagers) expect(yearsOld(v, 0)! >= oldFrom(v.traits) - 1e-3).toBe(v.elder);
      expect(Math.min(...ages)).toBeGreaterThanOrEqual(SETTLER_YEARS[0]);
      expect(ages.filter((a) => a < ADULT_YEARS).length).toBeGreaterThan(0);
      expect(ages.filter((a) => a < 5).length).toBeGreaterThan(10);
      expect(ages.filter((a) => a >= 5).length).toBeGreaterThan(10);
    }
  });

  it('has the same people of the same ages whether elders remember or not', () => {
    const [none, all] = [createWorld('riverbend', { elders: 0 }), createWorld('riverbend', { elders: 50 })];
    expect(none.villagers.map((v) => v.born)).toEqual(all.villagers.map((v) => v.born));
  });

  it('has whoever the player adds come grown up', () => {
    const world = createWorld('riverbend');
    live(world, 2);
    applyCommand(world, { type: 'addVillager', name: 'Keeper', traits: AVERAGE });
    const years = yearsOld(world.villagers.at(-1)!, world.tick)!;
    expect(years).toBeGreaterThanOrEqual(NEWCOMER_YEARS[0]);
    expect(years).toBeLessThanOrEqual(NEWCOMER_YEARS[1]);
  });
});

describe('dying of old age', () => {
  it('comes between nine and eleven years, for most near ten', () => {
    const lives = Array.from({ length: 2000 }, (_, id) => createAge('riverbend', id, 0, [2, 5]).lifespan / YEAR);
    expect(Math.min(...lives)).toBeGreaterThanOrEqual(LIFE_YEARS_MIN);
    expect(Math.max(...lives)).toBeLessThanOrEqual(LIFE_YEARS_MAX);
    expect(lives.filter((y) => y > 9.5 && y < 10.5).length / lives.length).toBeGreaterThan(0.7);
  });

  it('happens to someone well fed and healthy when its time has come, and it is buried and remembered like anyone', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[0]!;
    Object.assign(v, { born: 2 * TICKS_PER_DAY - v.lifespan });
    while (v.alive) step(world);
    expect(world.tick).toBe(2 * TICKS_PER_DAY + 1);
    expect(v.diary.at(-1)).toMatchObject({ kind: 'died', cause: 'old age' });
    const housemates = world.villagers.filter((n) => n.alive && n.home === v.home);
    expect(housemates.length).toBeGreaterThan(0);
    for (const n of housemates)
      expect(n.diary.at(-1)).toMatchObject({
        kind: expect.stringMatching(/^lost(Housemate|Close)$/),
        cause: 'old age',
      });
    // Nobody learns about starving, illness or the cold from it.
    expect(world.villagers.every((n) => !n.diary.some((e) => e.kind === 'foundOut' && e.of === v.id))).toBe(true);
    live(world, 25);
    expect(everyDeath(world).find((d) => d.id === v.id)!.grave).not.toBeNull();
    expect(everyone(world)[v.id]!.born).toBe(v.born);
    expect(world.chronicle.entries.filter((e) => e.kind === 'died' && e.cause === 'old age')).toHaveLength(1);
  });

  it('cannot decide a challenge: nobody comes so old that it would die during one', () => {
    const longest = Math.max(...Object.values(CHALLENGES).map((c) => c.days)) * TICKS_PER_DAY;
    for (let i = 0; i < 20; i++)
      for (const v of createWorld(`ages-${i}`, { challenge: 'winter' }).villagers)
        expect(v.lifespan + v.born!).toBeGreaterThanOrEqual(longest);
  });
});
