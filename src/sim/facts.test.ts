import { describe, expect, it } from 'vitest';
import {
  cellX,
  cellZ,
  createWorld,
  CLOUDS_TICKS,
  FACTS_OF_LIFE,
  FIRE_WOOD_CAPACITY,
  FIRE_WOOD_PER_DAY,
  GRAIN_HUNGER_RELIEF,
  HERB_CURE,
  HERBS,
  ILLNESS_BANDS,
  STARVATION_HEALTH_PER_DAY,
  STARVING_HUNGER,
  step,
  STORM_TICKS,
  TICKS_PER_DAY,
  type Fact,
  type FactOfLife,
  type World,
} from '.';
import { chooseActivity, planFor } from './activity';
import { lightCampfire } from './fire';
import { giveHerbs, holdHerbs } from './illness';
import { die, updateNeeds } from './villager';
import { startStorm } from './weather';

/** The same cost a point, however bad the illness. */
const costs = (f: Fact) => Array.from({ length: ILLNESS_BANDS }, () => ({ ...f }));

/** A world under a clear sky, with everyone but the first `awake` villagers far from sight and asleep. */
function quietWorld(told: readonly FactOfLife[] = [], awake = 1): World {
  const world = createWorld('riverbend', { sameTalents: true, told });
  world.sky.nextEventTick = 1e9;
  const spot = world.villages[0]!.places.plaza;
  for (const v of world.villagers) {
    v.x = cellX(world.terrain, spot);
    v.z = cellZ(world.terrain, spot);
    v.path = [];
    v.task = v.id < awake ? { kind: 'idle', untilTick: 1e9 } : { kind: 'rest', destination: spot, resting: true };
    v.nextDecisionTick = 1e9;
    v.hunger = 20;
    v.energy = 90;
  }
  return world;
}

const facts = (world: World, id = 0) => world.villagers[id]!.mind.beliefs;

describe('facts of life are found out, not told', () => {
  it('nobody knows any of them at the start', () => {
    const world = createWorld('riverbend');
    expect(world.told).toEqual([]);
    for (const { mind } of world.villagers) {
      const b = mind.beliefs;
      const unknown = [
        b.starvingAt,
        b.starvingPerDay,
        b.grainRelief,
        ...Object.values(b.herbRelief),
        b.firewoodPerDay,
        b.collapseTicks,
      ];
      for (const f of [...unknown, ...Object.values(b.skyTicks)]) expect(f.count).toBe(0);
    }
  });

  it('starving teaches when it begins and what it costs, and only then does the plan fear it', () => {
    const world = quietWorld();
    const v = world.villagers[0]!;
    v.hunger = STARVING_HUNGER - 1;
    facts(world).hungerPerTick = { mean: 0.5, count: 20 };
    const fearless = planFor(world, v, 'wander').needs;
    while (facts(world).starvingPerDay.count < 5) updateNeeds(world, v);
    expect(facts(world).starvingAt.mean).toBeCloseTo(STARVING_HUNGER, 0);
    expect(facts(world).starvingPerDay.mean).toBeCloseTo(STARVATION_HEALTH_PER_DAY, 6);
    v.hunger = STARVING_HUNGER - 1;
    expect(planFor(world, v, 'wander').needs).toBeLessThan(fearless - 1);
  });

  it('whoever sees a neighbour starve to death learns from it; whoever sleeps does not', () => {
    const world = quietWorld([], 2);
    const v = world.villagers[0]!;
    v.hunger = 95;
    updateNeeds(world, v);
    updateNeeds(world, v);
    v.health = 0;
    die(world, v);
    expect(facts(world, 1).starvingPerDay.mean).toBeCloseTo(STARVATION_HEALTH_PER_DAY, 6);
    expect(facts(world, 1).starvingPerDay.count).toBeLessThan(1);
    expect(facts(world, 2).starvingPerDay.count).toBe(0);
  });

  it('a dose of herbs teaches the healer, the patient and whoever watches what herbs do', () => {
    const world = quietWorld([], 3);
    const [healer, patient] = world.villagers as [World['villagers'][0], World['villagers'][0]];
    const { heals } = world.herbs;
    const other = HERBS.find((h) => h !== heals)!;
    holdHerbs(healer, [other, heals]);
    patient.sick = { level: 80, worst: 80, healthLost: 0, since: 0, cause: 'cold' };
    giveHerbs(world, healer, patient);
    giveHerbs(world, healer, patient);
    for (const id of [0, 1, 2]) {
      expect(facts(world, id).herbRelief[heals].mean).toBeCloseTo(HERB_CURE, 6);
      expect(facts(world, id).herbRelief[other].mean).toBe(0);
      expect(facts(world, id).herbRelief[other].count).toBeGreaterThan(0);
    }
    expect(facts(world, 2).herbRelief[heals].count).toBeLessThan(facts(world, 0).herbRelief[heals].count);
    expect(facts(world, 3).herbRelief[heals].count).toBe(0);
  });

  it('a healer hopes untried herbs cure an illness outright, and believes its experience afterwards', () => {
    const world = quietWorld();
    const healer = world.villagers[9]!;
    const patient = world.villagers[0]!;
    patient.sick = { level: 80, worst: 80, healthLost: 0, since: 0, cause: 'cold' };
    healer.mind.beliefs.illnessCost = costs({ mean: 1, count: 5 });
    const hoped = planFor(world, healer, 'heal').later;
    const { herbRelief } = healer.mind.beliefs;
    herbRelief[world.herbs.heals] = { mean: HERB_CURE, count: 1 };
    expect(planFor(world, healer, 'heal').later).toBeCloseTo((hoped * HERB_CURE) / 80, 6);
    for (const herb of HERBS) herbRelief[herb] = { mean: 0, count: 1 };
    expect(planFor(world, healer, 'heal').later).toBe(0);
  });

  it('watching the sky teaches how long clouds and storms last, and the fire how fast it burns', () => {
    const world = quietWorld();
    startStorm(world);
    world.villages[0]!.campfire.wood = FIRE_WOOD_CAPACITY;
    for (let t = 0; t < CLOUDS_TICKS + STORM_TICKS + 2; t++) {
      if (world.sky.kind === 'storm' && !world.villages[0]!.campfire.burning) lightCampfire(world, world.villages[0]!);
      step(world);
    }
    expect(world.sky.kind).toBe('clear');
    const b = facts(world);
    expect(b.skyTicks.clouds.mean).toBeCloseTo(CLOUDS_TICKS, -1);
    expect(b.skyTicks.storm.mean).toBeCloseTo(STORM_TICKS, -1);
    expect(b.skyTicks.cold.count).toBe(0);
    expect(b.firewoodPerDay.mean).toBeCloseTo(FIRE_WOOD_PER_DAY, 0);
  });

  it('eating grain teaches how filling a portion is', () => {
    const world = createWorld('riverbend');
    while (world.villages[0]!.granary.eaten < 5 && world.tick < 60 * TICKS_PER_DAY) step(world);
    const knowing = world.villagers.filter((v) => v.mind.beliefs.grainRelief.count > 0);
    expect(knowing.length).toBeGreaterThan(0);
    for (const v of knowing) {
      // A last portion only takes away the hunger that is left.
      expect(v.mind.beliefs.grainRelief.mean).toBeGreaterThan(GRAIN_HUNGER_RELIEF * 0.6);
      expect(v.mind.beliefs.grainRelief.mean).toBeLessThanOrEqual(GRAIN_HUNGER_RELIEF + 1e-9);
    }
  });

  it('running out of energy teaches how long the rest takes', () => {
    const world = quietWorld();
    const v = world.villagers[0]!;
    v.energy = 0;
    expect(chooseActivity(world, v)).toMatchObject({ chosen: 'rest', reason: 'instinct' });
    world.tick += 70;
    v.energy = 96;
    v.task = { kind: 'idle', untilTick: world.tick };
    chooseActivity(world, v);
    expect(v.mind.beliefs.collapseTicks).toMatchObject({ mean: 70, count: 1 });
  });

  it('told everything, a villager plans with it from the first day', () => {
    const world = quietWorld(FACTS_OF_LIFE);
    const v = world.villagers[0]!;
    facts(world).hungerPerTick = { mean: 0.5, count: 20 };
    const told = planFor(world, v, 'wander').needs;
    v.hunger = STARVING_HUNGER - 1;
    expect(planFor(world, v, 'wander').needs).toBeLessThan(told);
  });
});
