import { describe, expect, it } from 'vitest';
import { edibleCounts } from './food';
import { worldStats } from './stats';
import { step } from './step';
import { twoVillages } from './twoVillages';
import { villageNumber } from './village';

describe('the figures of each village', () => {
  it('add up to those of the valley, with everyone counted where they live', () => {
    const world = twoVillages('riverbend');
    for (let tick = 0; tick < 300; tick++) step(world);
    for (const v of world.villagers.filter((v) => v.alive && v.id % 5 === 0)) {
      v.sick = { level: 10, worst: 10, healthLost: 0, since: world.tick, cause: 'cold' };
      v.mind.beliefs.herbRelief[world.herbs.heals].count += 1;
    }
    const stats = worldStats(world);
    const sum = (of: (village: (typeof stats.villages)[number]) => number) =>
      stats.villages.reduce((n, village) => n + of(village), 0);

    expect(stats.villages.map((v) => v.people.length > 10)).toEqual([true, true]);
    for (const [k, { people }] of stats.villages.entries())
      expect(people).toEqual(world.villagers.filter((v) => v.alive && villageNumber(world, v) === k).map((v) => v.id));
    expect(sum((v) => v.people.length)).toBe(stats.alive);
    expect(stats.sick).toBeGreaterThan(0);
    expect(sum((v) => v.sick)).toBe(stats.sick);
    expect(stats.herbs.know).toBeGreaterThan(0);
    expect(sum((v) => v.herbs.know)).toBe(stats.herbs.know);
    for (const stage of ['child', 'adult', 'old'] as const) expect(sum((v) => v.ages[stage])).toBe(stats.ages[stage]);
    for (const kind of ['tent', 'cottage'] as const) expect(sum((v) => v.housed[kind])).toBe(stats.housed[kind]);
  });

  it('count the berries of its own part of the land', () => {
    const world = twoVillages('riverbend');
    const parts = [0, 1, 2, 3].map((part) => edibleCounts(world, part).amber);
    const { food, villages } = worldStats(world);
    expect(parts.reduce((n, amber) => n + amber, 0)).toBe(food.amber);
    expect(villages.map((v) => v.food.amber)).toEqual([parts[0], parts[3]]);
  });
});
