import { describe, expect, it } from 'vitest';
import { known, planFor } from './activity';
import { DECISION_INTERVAL_TICKS, ELDER_COUNT, GRANARY_WOOD, TICKS_PER_DAY } from './constants';
import { foodGrowth } from './food';
import { cellX, cellZ } from './grid';
import { comingSeason } from './seasons';
import { step } from './step';
import type { Season, Villager, World } from './types';
import { tellOfSeason } from './villager';
import { createWorld } from './world';

const elderOf = (world: World) => world.villagers.find((v) => v.elder)!;
const others = (world: World) => world.villagers.filter((v) => !v.elder);

/** Puts an elder and one neighbour side by side, awake, and everyone else out of earshot. */
function pair(startSeason: Season): { world: World; elder: Villager; neighbour: Villager } {
  const world = createWorld('riverbend', { startSeason });
  const elder = elderOf(world);
  const neighbour = others(world)[0]!;
  for (const v of world.villagers) if (v !== elder && v !== neighbour) v.alive = false;
  for (const v of [elder, neighbour]) {
    v.x = cellX(world.terrain, world.villages[0]!.places.plaza);
    v.z = cellZ(world.terrain, world.villages[0]!.places.plaza);
    v.task = { kind: 'idle', untilTick: 0 };
  }
  return { world, elder, neighbour };
}

describe('elders', () => {
  it('are ELDER_COUNT settlers in every world, the same for a seed', () => {
    for (const seed of ['riverbend', 'alpha', 'beta']) {
      const ids = createWorld(seed)
        .villagers.filter((v) => v.elder)
        .map((v) => v.id);
      expect(ids).toHaveLength(ELDER_COUNT);
      expect(
        createWorld(seed)
          .villagers.filter((v) => v.elder)
          .map((v) => v.id),
      ).toEqual(ids);
    }
    expect(createWorld('riverbend', { elders: 0 }).villagers.some((v) => v.elder)).toBe(false);
  });

  it('remember what really grows in each season; the others start knowing nothing of it', () => {
    for (const startSeason of ['spring', 'summer', 'autumn', 'winter'] as const) {
      const world = createWorld('riverbend', { startSeason });
      expect(known(elderOf(world).mind.beliefs.seasonGrowth[startSeason])).toBeCloseTo(
        foodGrowth(world, world.villages[0]!),
        6,
      );
      expect(others(world)[0]!.mind.beliefs.seasonGrowth[startSeason].count).toBe(0);
    }
  });

  it('warn a neighbour in autumn of a leaner winter, once, and are believed part of the way', () => {
    const { world, elder, neighbour } = pair('autumn');
    // Long enough for the elder to look around once.
    for (let t = 0; t < DECISION_INTERVAL_TICKS; t++) step(world);
    const told = neighbour.mind.beliefs.seasonGrowth.winter;
    const now = known(neighbour.mind.beliefs.seasonGrowth.autumn);
    expect(told.mean).toBeLessThan(now);
    expect(told.mean).toBeGreaterThan(known(elder.mind.beliefs.seasonGrowth.winter));
    const warnings = () => neighbour.events.filter((e) => e.kind === 'toldSeason').length;
    expect(warnings()).toBe(1);
    tellOfSeason(world, elder);
    expect(warnings()).toBe(1);
  });

  it('say nothing when the coming season grows more', () => {
    const { world, elder, neighbour } = pair('winter');
    tellOfSeason(world, elder);
    expect(neighbour.mind.beliefs.seasonGrowth[comingSeason(world)].count).toBe(0);
  });
});

describe('preparing for winter', () => {
  it('values storing grain more once it knows a leaner season is coming', () => {
    const world = createWorld('riverbend', { startSeason: 'autumn', elders: 0 });
    world.villages[0]!.granary.built = true;
    world.villages[0]!.granary.wood = GRANARY_WOOD;
    const site = world.patches[world.villages[0]!.granary.patchId]!;
    site.active = true;
    site.portions = 60;
    const farmer = world.villagers[1]!;
    const b = farmer.mind.beliefs;
    b.foodShortage = { count: 10, mean: 0.4 };
    b.grainRelief = { count: 1, mean: 30 };
    b.seasonGrowth.autumn = { count: 10, mean: 17 };
    const unaware = planFor(world, farmer, 'harvest').later;
    b.seasonGrowth.winter = { count: 1, mean: 9 };
    const warned = planFor(world, farmer, 'harvest').later;
    expect(unaware).toBeGreaterThan(0);
    expect(warned).toBeGreaterThan(unaware * 1.5);
  });

  it('is learned by living through a season', () => {
    const world = createWorld('riverbend', { elders: 0 });
    while (world.tick < 2 * TICKS_PER_DAY) step(world);
    const b = world.villagers.find((v) => v.alive)!.mind.beliefs;
    expect(b.seasonGrowth.spring.count).toBe(2);
    expect(b.seasonGrowth.summer.count).toBe(0);
  });
});
