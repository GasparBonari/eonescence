import { describe, expect, it } from 'vitest';
import { chooseActivity } from './activity';
import { strengthOf, yearsOld } from './ages';
import { AVERAGE, birthChance, oldFrom } from './body';
import { BIRTH_CHANCE_PER_DAY, TICKS_PER_DAY, YEAR_DAYS } from './constants';
import { startStorm } from './weather';
import { catchIllness } from './illness';
import { step } from './step';
import { BODY_TRAITS, type Traits, type Villager } from './types';
import { updateNeeds } from './villager';
import { addCreatedVillager, createWorld } from './world';

/** The same villager at the same moment, but for its body, after so many days of nothing but what `set` makes of it. */
function after(days: number, traits: Partial<Traits>, set: Partial<Villager>, storm = false): Villager {
  const world = createWorld('riverbend');
  const v = world.villagers[0]!;
  if (storm) {
    startStorm(world);
    world.sky.kind = 'storm';
  }
  Object.assign(v, { traits: { ...AVERAGE, ...traits }, warmth: 100, hunger: 10, energy: 50, health: 50 });
  Object.assign(v, structuredClone(set));
  for (let i = 0; i < days * TICKS_PER_DAY; i++) updateNeeds(world, v);
  return v;
}
/** With a trait at 1.4, and at 0.6. */
const both = (key: keyof Traits, days: number, set: Partial<Villager> = {}, storm = false) =>
  [1.4, 0.6].map((x) => after(days, { [key]: x }, set, storm)) as [Villager, Villager];

const outside = { task: { kind: 'idle', untilTick: 0 } } as const;
const asleep = { task: { kind: 'rest', destination: 0, resting: true } } as const;

describe('someone who resists the cold', () => {
  it('stays warmer in a storm, and is the hungrier for it', () => {
    const [hardy, other] = both('coldResistance', 0.5, outside, true);
    expect(hardy.warmth).toBeGreaterThan(other.warmth + 5);
    expect(hardy.hunger).toBeGreaterThan(other.hunger + 1);
  });
});

describe('someone who resists illness', () => {
  it('loses less health while ill, and mends more slowly when well', () => {
    const sick = { level: 30, worst: 30, healthLost: 0, since: 0, cause: 'food' } as const;
    const [hardy, other] = both('illnessResistance', 1, { ...outside, sick });
    expect(50 - hardy.health).toBeLessThan((50 - other.health) * 0.8);
    const [slow, fast] = both('illnessResistance', 1, outside);
    expect(slow.health).toBeGreaterThan(50);
    expect(fast.health - 50).toBeGreaterThan((slow.health - 50) * 1.4);
  });

  it('falls as ill as anyone', () => {
    const world = createWorld('riverbend');
    const levels = [0.6, 1.4].map((illnessResistance, i) => {
      const v = world.villagers[i]!;
      Object.assign(v, { traits: { ...AVERAGE, illnessResistance } });
      return catchIllness(world, v, 30, 'food');
    });
    expect(levels).toEqual([30, 30]);
  });
});

describe('someone with a fast metabolism', () => {
  it('gets more out of its rest and mends sooner, and is hungry sooner', () => {
    const [fast, slow] = both('metabolism', 1, asleep);
    expect(fast.energy).toBeGreaterThan(slow.energy + 5);
    expect(fast.health).toBeGreaterThan(slow.health + 2);
    expect(fast.hunger).toBeGreaterThan(slow.hunger + 2);
  });
});

describe('someone who ages late', () => {
  it('keeps its strength longer and lives longer', () => {
    const world = createWorld('riverbend');
    const [late, early] = [1.4, 0.6].map((longevity, i) =>
      addCreatedVillager(world, `Keeper ${i}`, { ...AVERAGE, longevity }),
    ) as [Villager, Villager];
    for (const v of [late, early]) Object.assign(v, { born: -9 * YEAR_DAYS * TICKS_PER_DAY });
    expect(strengthOf(late, 0)).toBe(1);
    expect(strengthOf(early, 0)).toBeLessThan(0.7);
    // Each against what it would live with a longevity of 1.
    const twin = createWorld('riverbend');
    const usual = [0, 1].map((i) => addCreatedVillager(twin, `Keeper ${i}`, AVERAGE).lifespan);
    expect(late.lifespan / usual[0]!).toBeCloseTo(1.2, 3);
    expect(early.lifespan / usual[1]!).toBeCloseTo(0.8, 3);
  });

  it('has children more rarely, the more so if its partner ages late too', () => {
    const late = { ...AVERAGE, longevity: 1.4 };
    const chances = [birthChance(AVERAGE, AVERAGE), birthChance(late, AVERAGE), birthChance(late, late)];
    expect(chances[0]).toBe(BIRTH_CHANCE_PER_DAY);
    expect(chances[1]! / chances[0]!).toBeCloseTo(0.7);
    expect(chances[2]! / chances[0]!).toBeCloseTo(0.4);
  });
});

describe('a body', () => {
  it('differs between settlers, of whom none is older than its own body can get, and only the elders are old', () => {
    const world = createWorld('riverbend');
    for (const key of BODY_TRAITS) {
      const values = world.villagers.map((v) => v.traits[key]);
      expect(Math.min(...values)).toBeLessThan(0.75);
      expect(Math.max(...values)).toBeGreaterThan(1.25);
    }
    for (const v of world.villagers) {
      expect(yearsOld(v, 0)! >= oldFrom(v.traits) - 1e-3).toBe(v.elder);
      expect(v.born! + v.lifespan).toBeGreaterThan(0);
    }
  });

  it('is nothing a choice reads: two who know and feel the same choose the same', () => {
    const chosen = [0.5, 1.5].map((x) => {
      const world = createWorld('riverbend');
      for (let i = 0; i < 3 * TICKS_PER_DAY; i++) step(world);
      // All of an age at which nobody is weaker yet: everyone knows its own strength.
      for (const v of world.villagers)
        Object.assign(v, {
          born: -4 * YEAR_DAYS * TICKS_PER_DAY,
          traits: { ...v.traits, ...Object.fromEntries(BODY_TRAITS.map((key) => [key, x])) },
        });
      return world.villagers.map((v) => chooseActivity(world, v));
    });
    expect(chosen[0]).toEqual(chosen[1]);
  });

  it('is found out by living in it: how fast it gets hungry and what rest gives back', () => {
    const [fast, slow] = both('metabolism', 1, asleep);
    const known = (v: Villager) => v.mind.beliefs;
    expect(known(fast).hungerPerTick.mean).toBeGreaterThan(known(slow).hungerPerTick.mean * 1.3);
    expect(known(fast).restPerTick.mean).toBeGreaterThan(known(slow).restPerTick.mean * 1.3);
  });
});
