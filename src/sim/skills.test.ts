import { describe, expect, it } from 'vitest';
import { freeGrain, isDecisionPoint, planFor } from './activity';
import {
  HARVEST_BASKET,
  MEMORY_SIZE,
  PLAN_HORIZON_TICKS,
  SKILL_BONUS,
  SKILL_RATE,
  TICKS_PER_DAY,
  WORK_LOG_DAYS,
} from './constants';
import { cellX, cellZ } from './grid';
import { JOB_WORK, ROLE_WORK, abilityFor, canDo, mainWork, practise, roleFor } from './skills';
import { step } from './step';
import { ACTIVITIES, JOBS, ROLES, type Job, type Traits, type Villager, type VillagerRole, type World } from './types';
import { startWork, tellNeighbours } from './villager';
import { createWorld } from './world';

function atPlotWithWood(world: World, v: Villager): void {
  const door = world.villages[0]!.places.plots[0]!.door;
  v.x = cellX(world.terrain, door);
  v.z = cellZ(world.terrain, door);
  v.carrying = 'wood';
  v.carryCount = 1;
}

describe('skills', () => {
  it('a delivered load is practice, faster for the intelligent, and counts as strength for that work only', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[3]!;
    v.traits.strength = 1;
    v.traits.intelligence = 1.2;
    const { building, farming } = v.talents;
    atPlotWithWood(world, v);
    startWork(world, v, 'buildCottage');
    expect(v.skills).toEqual({
      building: { level: SKILL_RATE * 1.2, loads: 1 },
      farming: { level: 0, loads: 0 },
      healing: { level: 0, loads: 0 },
    });
    expect(abilityFor(v, 'building', world.tick)).toBeCloseTo(building * (1 + SKILL_BONUS * SKILL_RATE * 1.2));
    expect(abilityFor(v, 'farming', world.tick)).toBe(farming);
    for (let k = 0; k < 50; k++) practise(world, v, 'building');
    expect(v.skills.building.level).toBeLessThanOrEqual(1);
    expect(v.skills.building.level).toBeGreaterThan(0.99);
  });

  it('grain is worth less to bring as the granary fills', () => {
    const world = createWorld('riverbend');
    world.villages[0]!.granary.built = true;
    const site = world.patches[world.villages[0]!.granary.patchId]!;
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
    v.task = { kind: 'deliver', destination: world.villages[0]!.places.plots[0]!.door, to: 0 };
    world.tick += PLAN_HORIZON_TICKS;
    expect(isDecisionPoint(world, v)).toBe(true);
    v.carrying = 'wood';
    v.carryCount = 1;
    expect(isDecisionPoint(world, v)).toBe(false);
    v.hunger = 90;
    expect(isDecisionPoint(world, v)).toBe(true);
  });

  it('does not count grain that someone else is already on the way to reap', () => {
    const world = createWorld('riverbend', { sameTalents: true });
    const [a, b] = [world.villagers[1]!, world.villagers[2]!];
    b.traits.strength = 1;
    world.villages[0]!.fields[0]!.grain = 6;
    b.task = { kind: 'harvest', field: 0, destination: 0, untilTick: null };
    expect(freeGrain(world, 0, a)).toBe(6 - HARVEST_BASKET);
    expect(freeGrain(world, 0, b)).toBe(6);
  });
});

describe('open work', () => {
  it('anyone may do any job, and villages get all of them done', () => {
    const world = createWorld('riverbend');
    for (const kind of ACTIVITIES) expect(world.villagers.every((v) => canDo(world, v, kind))).toBe(true);
    for (let t = 0; t < 20 * TICKS_PER_DAY; t++) step(world);
    const doing = (r: VillagerRole) =>
      world.villagers.filter((v) => ROLE_WORK[r].some((kind) => v.timeSpent[kind] > 0)).length;
    for (const r of ROLES) expect(doing(r)).toBeGreaterThan(5);
    const kinds = (v: Villager) => ROLES.filter((r) => ROLE_WORK[r].some((kind) => v.timeSpent[kind] > 0)).length;
    expect(world.villagers.filter((v) => kinds(v) > 1).length).toBeGreaterThan(10);
  });

  it('is divided by traits only for a headless comparison', () => {
    const world = createWorld('riverbend', { dividedWork: true });
    const average: Traits = {
      curiosity: 1,
      stamina: 1,
      sociability: 1,
      restfulness: 1,
      strength: 1,
      intelligence: 1,
    };
    expect(roleFor({ ...average, strength: 1.3 })).toBe('builder');
    expect(roleFor({ ...average, sociability: 1.3 })).toBe('farmer');
    expect(roleFor({ ...average, curiosity: 1.3 })).toBe('forager');
    expect(roleFor({ ...average, sociability: 1.3, intelligence: 1.3 })).toBe('healer');
    const farmer = world.villagers.find((v) => roleFor(v.traits) === 'farmer')!;
    expect(canDo(world, farmer, 'harvest')).toBe(true);
    expect(canDo(world, farmer, 'buildCottage')).toBe(false);
    expect(canDo(world, farmer, 'mend')).toBe(true);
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

describe('news of food', () => {
  /** Someone back from a trip beside a neighbour, each knowing only what the test gives them. */
  function meeting() {
    const world = createWorld('riverbend');
    world.tick = 100;
    const teller = world.villagers[3]!;
    const other = world.villagers[0]!;
    for (const v of world.villagers) if (v !== teller && v !== other) v.alive = false;
    other.x = teller.x;
    other.z = teller.z;
    for (const v of [teller, other]) {
      v.task = { kind: 'idle', untilTick: 0 };
      v.memory = [];
      v.events = [];
    }
    return { world, teller, other };
  }
  const saw = (patchId: number, portionsSeen: number, tickSeen: number) => ({ patchId, portionsSeen, tickSeen });

  it('saves a neighbour a walk to a bush that is empty by now', () => {
    const { world, teller, other } = meeting();
    other.memory = [saw(0, 5, 10), saw(1, 5, 10)];
    other.task = {
      kind: 'forage',
      patchId: 0,
      destination: world.patches[0]!.cell,
      secondHelping: false,
      seen: { portionsSeen: 1, tickSeen: 0 },
    };
    teller.memory = [saw(0, 0, 90)];
    tellNeighbours(world, teller);
    expect(other.memory[0]).toEqual(saw(0, 0, 90));
    expect(other.events).toEqual([
      expect.objectContaining({ kind: 'told', neighbourId: teller.id, food: world.patches[0]!.kind, empty: true }),
    ]);
    expect(teller.mind).toMatchObject({ newsTold: 1, helped: 1 });
    // Older news changes nothing, and the same news is not told twice.
    teller.memory = [saw(1, 0, 5), saw(0, 0, 90)];
    tellNeighbours(world, teller);
    expect(other.memory[1]).toEqual(saw(1, 5, 10));
    expect(teller.mind.newsTold).toBe(1);
  });

  it('names a new bush only to someone who knows of no food', () => {
    const { world, teller, other } = meeting();
    teller.memory = [saw(2, 6, 90)];
    other.memory = [saw(0, 5, 95)];
    tellNeighbours(world, teller);
    expect(other.memory).toHaveLength(1);
    other.memory = [];
    tellNeighbours(world, teller);
    // It remembers whose word it has for it.
    expect(other.memory).toEqual([{ ...saw(2, 6, 90), by: teller.id }]);
    expect(teller.mind.helped).toBe(1);
  });

  it('names a bush again when the neighbour forgot it to remember another one', () => {
    const { world, teller, other } = meeting();
    // As many bushes as anyone can remember, all seen empty just now. Bush 5 was seen first, so it is forgotten first.
    other.memory = [saw(5, 0, 96), ...[0, 1, 2, 3, 4, 6, 7].map((id) => saw(id, 0, 97))];
    teller.memory = [saw(9, 6, 98), saw(5, 6, 98)];
    tellNeighbours(world, teller);
    expect(other.memory).toHaveLength(MEMORY_SIZE);
    expect(other.memory.slice(-2)).toEqual([saw(9, 6, 98), saw(5, 6, 98)].map((m) => ({ ...m, by: teller.id })));
    expect(teller.mind).toMatchObject({ newsTold: 1, helped: 1 });
  });

  it('does not reach someone asleep', () => {
    const { world, teller, other } = meeting();
    teller.memory = [saw(2, 6, 90)];
    other.task = { kind: 'rest', destination: 0, resting: true };
    tellNeighbours(world, teller);
    expect(other.memory).toEqual([]);
  });

  it('counts as a result of scouting only if it was seen on a scouting trip', () => {
    const { world, teller, other } = meeting();
    teller.memory = [saw(2, 6, 90)];
    tellNeighbours(world, teller);
    expect(teller.mind).toMatchObject({ helped: 1, helpedSinceScout: 0 });
    other.memory = [];
    teller.memory = [{ ...saw(2, 6, 90), scouted: true }];
    tellNeighbours(world, teller);
    expect(teller.mind).toMatchObject({ helped: 2, helpedSinceScout: 1 });
    // It wasn't the neighbour who scouted.
    expect(other.memory).toEqual([{ ...saw(2, 6, 90), by: teller.id }]);
  });

  it('names a main work by the time spent on it lately, and only when that is clear', () => {
    const v = createWorld('riverbend').villagers[0]!;
    const day = (work: Partial<Record<Job, number>>) => ({
      ...{ building: 0, farming: 0, healing: 0, foraging: 0 },
      ...Object.fromEntries(Object.entries(work).map(([job, share]) => [job, share * TICKS_PER_DAY])),
    });
    expect(mainWork(v)).toEqual({ job: null, days: 0, worked: 0, share: 0 });
    // Too little work to tell.
    v.recentWork = [day({ healing: 1 }), day({ healing: 1 }), day({})];
    expect(mainWork(v)).toEqual({ job: null, days: 3, worked: 2, share: 1 });
    v.recentWork.push(day({ healing: 0.5, foraging: 0.5 }));
    expect(mainWork(v)).toMatchObject({ job: 'healing', worked: 3 });
    // Half of it isn't more than half.
    v.recentWork = [day({ healing: 1 }), day({ building: 1 }), day({ healing: 1 }), day({ farming: 1 })];
    expect(mainWork(v)).toMatchObject({ job: null, share: 0.5 });
  });

  it('keeps the work of the last days only, and no choice reads it', () => {
    const [world, forgetful] = [createWorld('riverbend'), createWorld('riverbend')];
    for (let t = 0; t < (WORK_LOG_DAYS + 5) * TICKS_PER_DAY; t++) {
      for (const w of [world, forgetful]) step(w);
      for (const v of forgetful.villagers) v.recentWork = [];
      if (t !== WORK_LOG_DAYS * TICKS_PER_DAY - 1) continue;
      // Until then it holds all they ever did.
      const young = world.villagers.filter((x) => x.alive && x.recentWork.length < WORK_LOG_DAYS);
      expect(
        young.every((v) => v.born! > 0 && v.recentWork.length <= Math.ceil((world.tick - v.born!) / TICKS_PER_DAY)),
      ).toBe(true);
      for (const v of world.villagers.filter((x) => x.alive && !young.includes(x))) {
        const all = JOBS.flatMap((job) => JOB_WORK[job]).reduce((sum, a) => sum + v.timeSpent[a], 0);
        expect(mainWork(v).worked).toBeCloseTo(all / TICKS_PER_DAY, 6);
      }
    }
    for (const v of world.villagers) expect(v.recentWork.length).toBeLessThanOrEqual(WORK_LOG_DAYS);
    const life = (v: Villager) => [v.alive, v.x, v.z, v.hunger, v.timeSpent];
    expect(world.villagers.map(life)).toEqual(forgetful.villagers.map(life));
    expect(new Set(world.villagers.map((v) => mainWork(v).job)).size).toBeGreaterThan(2);
  });
});
