import { describe, expect, it } from 'vitest';
import { freeGrain, isDecisionPoint, loadOf, planFor } from './activity';
import { HARVEST_BASKET, PLAN_HORIZON_TICKS, SKILL_BONUS, SKILL_RATE, TICKS_PER_DAY } from './constants';
import { cellX, cellZ } from './grid';
import { ROLE_WORK, abilityFor, canDo, practise, roleFor } from './skills';
import { step } from './step';
import { ROLES, type Traits, type Villager, type World } from './types';
import { startWork, tellNeighbours } from './villager';
import { createWorld } from './world';

function atPlotWithWood(world: World, v: Villager): void {
  const door = world.terrain.plots[0]!.door;
  v.x = cellX(door);
  v.z = cellZ(door);
  v.carrying = 'wood';
  v.carryCount = 1;
}

describe('skills', () => {
  it('a delivered load is practice, faster for the intelligent, and counts as strength for that work only', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[3]!;
    v.traits.strength = 1;
    v.traits.intelligence = 1.2;
    atPlotWithWood(world, v);
    startWork(world, v, 'buildCottage');
    expect(v.skills).toEqual({
      building: { level: SKILL_RATE * 1.2, loads: 1 },
      farming: { level: 0, loads: 0 },
      healing: { level: 0, loads: 0 },
    });
    expect(abilityFor(v, 'building')).toBeCloseTo(1 + SKILL_BONUS * SKILL_RATE * 1.2);
    expect(abilityFor(v, 'farming')).toBe(1);
    for (let k = 0; k < 50; k++) practise(world, v, 'building');
    expect(v.skills.building.level).toBeLessThanOrEqual(1);
    expect(v.skills.building.level).toBeGreaterThan(0.99);
  });

  it('practice raises what harvesting is worth in its own plan', () => {
    const world = createWorld('riverbend');
    world.granary.built = true;
    const v = world.villagers[3]!;
    v.traits.strength = 1;
    v.mind.beliefs.foodShortage = { mean: 0.5, count: 4 };
    v.mind.beliefs.grainRelief = { mean: 30, count: 1 };
    const before = planFor(world, v, 'harvest').later;
    v.skills.farming.level = 1;
    expect(before).toBeGreaterThan(0);
    expect(planFor(world, v, 'harvest').later / before).toBeCloseTo(loadOf(1 + SKILL_BONUS, 'grain') / HARVEST_BASKET);
  });

  it('grain is worth less to bring as the granary fills', () => {
    const world = createWorld('riverbend');
    world.granary.built = true;
    const site = world.patches[world.granary.patchId]!;
    const v = world.villagers[3]!;
    v.mind.beliefs.foodShortage = { mean: 0.5, count: 4 };
    v.mind.beliefs.grainRelief = { mean: 30, count: 1 };
    const empty = planFor(world, v, 'harvest').later;
    site.portions = site.capacity / 2;
    expect(planFor(world, v, 'harvest').later).toBeCloseTo(empty / 2);
  });

  it('without skills (headless comparison only) loads are counted but nothing improves', () => {
    const world = createWorld('riverbend', { skills: false });
    practise(world, world.villagers[0]!, 'farming');
    expect(world.villagers[0]!.skills.farming).toEqual({ level: 0, loads: 1 });
  });
});

describe('finishing work', () => {
  it('delivers a load in hand before thinking again a day later, unless an instinct fires', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[3]!;
    v.hunger = 40;
    v.energy = 60;
    v.mind.current = 'buildCottage';
    v.mind.lastChoice = { tick: world.tick, values: {}, chosen: 'buildCottage', reason: 'learned' };
    v.task = { kind: 'deliver', destination: world.terrain.plots[0]!.door, to: 0 };
    world.tick += PLAN_HORIZON_TICKS;
    expect(isDecisionPoint(world, v)).toBe(true);
    v.carrying = 'wood';
    v.carryCount = 1;
    expect(isDecisionPoint(world, v)).toBe(false);
    v.hunger = 90;
    expect(isDecisionPoint(world, v)).toBe(true);
  });

  it('does not count grain that someone else is already on the way to reap', () => {
    const world = createWorld('riverbend');
    const [a, b] = [world.villagers[1]!, world.villagers[2]!];
    b.traits.strength = 1;
    world.fields[0]!.grain = 6;
    b.task = { kind: 'harvest', field: 0, destination: 0, untilTick: null };
    expect(freeGrain(world, 0, a)).toBe(6 - HARVEST_BASKET);
    expect(freeGrain(world, 0, b)).toBe(6);
  });
});

describe('roles', () => {
  const average: Traits = { curiosity: 1, stamina: 1, sociability: 1, restfulness: 1, strength: 1, intelligence: 1 };

  it('come from the traits that suit them', () => {
    expect(roleFor({ ...average, strength: 1.3 })).toBe('builder');
    expect(roleFor({ ...average, stamina: 1.3 })).toBe('builder');
    expect(roleFor({ ...average, sociability: 1.3 })).toBe('farmer');
    expect(roleFor({ ...average, restfulness: 0.7 })).toBe('farmer');
    expect(roleFor({ ...average, curiosity: 1.3 })).toBe('forager');
    expect(roleFor({ ...average, intelligence: 1.3 })).toBe('forager');
    expect(roleFor({ ...average, sociability: 1.3, intelligence: 1.3 })).toBe('healer');
    expect(roleFor(average)).toBe('builder');
  });

  it('every village has all four, and nobody ever does the work of another role', () => {
    for (const policy of ['learning', 'random'] as const) {
      const world = createWorld('riverbend', { activityPolicy: policy });
      for (const r of ROLES) expect(world.villagers.filter((v) => v.role === r).length).toBeGreaterThan(3);
      for (let t = 0; t < 12 * TICKS_PER_DAY; t++) step(world);
      const worked = { builder: 0, farmer: 0, forager: 0, healer: 0 };
      for (const v of world.villagers) {
        for (const r of ROLES)
          for (const kind of ROLE_WORK[r]) {
            if (r === v.role) worked[r] += v.timeSpent[kind];
            else expect(v.timeSpent[kind]).toBe(0);
          }
        expect(v.timeSpent.eat).toBeGreaterThan(0);
      }
      expect(worked.builder).toBeGreaterThan(0);
      expect(worked.forager).toBeGreaterThan(0);
      expect(worked.healer).toBeGreaterThan(0);
    }
  });

  it('are off only for a headless comparison', () => {
    const v = createWorld('riverbend').villagers.find((x) => x.role === 'farmer')!;
    expect(canDo(createWorld('riverbend'), v, 'buildCottage')).toBe(false);
    expect(canDo(createWorld('riverbend'), v, 'mend')).toBe(true);
    expect(canDo(createWorld('riverbend', { dividedWork: false }), v, 'buildCottage')).toBe(true);
  });

  it('time spent adds up to the life lived since the first choice', () => {
    const world = createWorld('riverbend');
    for (let t = 0; t < 3 * TICKS_PER_DAY; t++) step(world);
    for (const v of world.villagers) {
      const total = Object.values(v.timeSpent).reduce((a, b) => a + b, 0);
      expect(total).toBeGreaterThan(2 * TICKS_PER_DAY);
      expect(total).toBeLessThanOrEqual(3 * TICKS_PER_DAY);
    }
  });
});

describe('news from foragers', () => {
  /** A forager beside a neighbour, each knowing only what the test gives them. */
  function meeting() {
    const world = createWorld('riverbend');
    world.tick = 100;
    const forager = world.villagers.find((v) => v.role === 'forager')!;
    const other = world.villagers.find((v) => v.role === 'builder')!;
    for (const v of world.villagers) if (v !== forager && v !== other) v.alive = false;
    other.x = forager.x;
    other.z = forager.z;
    for (const v of [forager, other]) {
      v.task = { kind: 'idle', untilTick: 0 };
      v.memory = [];
      v.events = [];
    }
    return { world, forager, other };
  }
  const saw = (patchId: number, portionsSeen: number, tickSeen: number) => ({ patchId, portionsSeen, tickSeen });

  it('saves a neighbour a walk to a bush that is empty by now', () => {
    const { world, forager, other } = meeting();
    other.memory = [saw(0, 5, 10), saw(1, 5, 10)];
    other.task = { kind: 'forage', patchId: 0, destination: world.patches[0]!.cell, secondHelping: false };
    forager.memory = [saw(0, 0, 90)];
    tellNeighbours(world, forager);
    expect(other.memory[0]).toEqual(saw(0, 0, 90));
    expect(other.events).toEqual([
      expect.objectContaining({ kind: 'told', neighbourId: forager.id, food: world.patches[0]!.kind, empty: true }),
    ]);
    expect(forager.mind).toMatchObject({ newsTold: 1, helped: 1 });
    // Older news changes nothing, and the same news is not told twice.
    forager.memory = [saw(1, 0, 5), saw(0, 0, 90)];
    tellNeighbours(world, forager);
    expect(other.memory[1]).toEqual(saw(1, 5, 10));
    expect(forager.mind.newsTold).toBe(1);
  });

  it('names a new bush only to someone who knows of no food', () => {
    const { world, forager, other } = meeting();
    forager.memory = [saw(2, 6, 90)];
    other.memory = [saw(0, 5, 95)];
    tellNeighbours(world, forager);
    expect(other.memory).toHaveLength(1);
    other.memory = [];
    tellNeighbours(world, forager);
    expect(other.memory).toEqual([saw(2, 6, 90)]);
    expect(forager.mind.helped).toBe(1);
  });

  it('does not reach someone asleep', () => {
    const { world, forager, other } = meeting();
    forager.memory = [saw(2, 6, 90)];
    other.task = { kind: 'rest', destination: 0, resting: true };
    tellNeighbours(world, forager);
    expect(other.memory).toEqual([]);
  });
});
