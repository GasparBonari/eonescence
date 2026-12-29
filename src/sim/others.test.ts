import { describe, expect, it } from 'vitest';
import { createWorld, HERB_CURE, LONG_HORIZON_DAYS, TICKS_PER_DAY, type Job, type Villager, type World } from '.';
import { chooseActivity, expectedLoad, loadOf, planFor } from './activity';
import { cellX, cellZ } from './grid';
import { catchIllness, giveHerbs, holdHerbs } from './illness';
import { added, GRANARY, noteLeft, seeDone, wordOfWork } from './others';
import { startWork } from './villager';

const WAIT = LONG_HORIZON_DAYS * TICKS_PER_DAY;
const knows = (v: Villager, job: Job, brings: number, stepIn: number) => {
  v.mind.beliefs.others[job] = { brings: { mean: brings, count: 5 }, stepIn: { mean: stepIn, count: 5 } };
};
const at = (world: World, v: Villager, cell: number) => {
  v.x = cellX(world.terrain, cell);
  v.z = cellZ(world.terrain, cell);
};
/** The granary stands, empty, and `v` knows what stored grain is worth. */
function withGranary(world: World, v: Villager) {
  world.villages[0]!.granary.built = true;
  const site = world.patches[world.villages[0]!.granary.patchId]!;
  site.active = true;
  v.mind.beliefs.foodShortage = { mean: 0.5, count: 4 };
  v.mind.beliefs.grainRelief = { mean: 30, count: 1 };
  return site;
}

describe('leaving work to others', () => {
  it('counts only what its own work adds, by how soon others step in and what they bring', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[3]!;
    const adds = (mine: number) => added(world, v, 'farming', mine, (n) => n);
    // It knows nothing of the others yet.
    expect(adds(3)).toBe(3);
    knows(v, 'farming', 4, 0.5);
    expect(adds(3)).toBe(1);
    expect(adds(6)).toBe(4);
    // Someone better would do it anyway.
    knows(v, 'farming', 4, 1);
    expect(adds(3)).toBe(0);
    expect(adds(6)).toBe(2);
    // Nobody else does it.
    knows(v, 'farming', 4, 0);
    expect(adds(3)).toBe(3);
  });

  it('makes the plan value a job less where a better one steps in, but not a load already in hand', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[3]!;
    withGranary(world, v);
    v.mind.beliefs.brings.farming = { mean: 3, count: 2 };
    const alone = planFor(world, v, 'harvest').later;
    expect(alone).toBeGreaterThan(0);
    knows(v, 'farming', 5, 1);
    expect(planFor(world, v, 'harvest').later).toBe(0);
    v.carrying = 'grain';
    v.carryCount = 3;
    expect(planFor(world, v, 'harvest').later).toBeCloseTo(alone);
  });

  it('goes to the ill when nobody else does, and leaves them to better healers who do', () => {
    const world = createWorld('riverbend');
    const [healer, patient] = [world.villagers[9]!, world.villagers[0]!];
    catchIllness(world, patient, 80, 'food');
    const b = healer.mind.beliefs;
    b.illnessCost.forEach((f) => Object.assign(f, { mean: 0.5, count: 3 }));
    b.herbRelief[world.herbs.heals] = { mean: HERB_CURE, count: 3 };
    b.brings.healing = { mean: 20, count: 3 };
    knows(healer, 'healing', 50, 0);
    const needed = planFor(world, healer, 'heal').later;
    expect(needed).toBeGreaterThan(0);
    knows(healer, 'healing', 50, 0.9);
    expect(planFor(world, healer, 'heal').later).toBe(0);
    // Herbs already in hand are not left with nobody.
    holdHerbs(healer, [world.herbs.heals]);
    expect(planFor(world, healer, 'heal').later).toBeCloseTo(needed);
    holdHerbs(healer, []);
    // Better than the others, it goes all the same.
    b.brings.healing.mean = 60;
    expect(planFor(world, healer, 'heal').later).toBeGreaterThan(0);
  });
});

describe('finding out what others do', () => {
  it('learns what their trips bring by seeing them deliver', () => {
    const world = createWorld('riverbend');
    const [farmer, watcher, far] = [world.villagers[3]!, world.villagers[4]!, world.villagers[5]!];
    withGranary(world, farmer);
    const door = world.villages[0]!.places.granary!.door;
    at(world, farmer, door);
    at(world, watcher, door + 1);
    at(world, far, 0);
    farmer.carrying = 'grain';
    farmer.carryCount = 6;
    startWork(world, farmer, 'harvest');
    expect(watcher.mind.beliefs.others.farming.brings.mean).toBe(6);
    expect(far.mind.beliefs.others.farming.brings.count).toBe(0);
    expect(farmer.mind.beliefs.others.farming.brings.count).toBe(0);
    // Before its own first trip it expects as much of itself.
    expect(expectedLoad(world, watcher, 'grain')).toBe(6);
    expect(expectedLoad(world, far, 'grain')).toBe(loadOf(far.traits.strength, 'grain'));
  });

  it('learns from what became of work it left: done soon, done late, or not at all', () => {
    const world = createWorld('riverbend');
    const [v, doer] = [world.villagers[3]!, world.villagers[4]!];
    const { stepIn } = v.mind.beliefs.others.building;
    noteLeft(world, v, ['buildCottage', 'buildGranary', 'eat'], 'eat');
    expect(v.mind.left.building.open).toEqual({ tick: world.tick, about: GRANARY });
    // Another building is another job.
    seeDone(world, v, doer, 'building', 0);
    expect(stepIn.count).toBe(0);
    world.tick += WAIT / 4;
    wordOfWork(world, doer, 'building', GRANARY);
    expect(stepIn).toEqual({ mean: 0.75, count: 1 });
    expect(v.mind.left.building).toEqual({ open: null, times: 1, done: 1, by: doer.id });
    noteLeft(world, v, ['buildCottage'], 'eat');
    world.tick += WAIT;
    noteLeft(world, v, ['buildCottage'], 'eat');
    expect(stepIn).toEqual({ mean: 0.375, count: 2 });
    expect(v.mind.left.building).toMatchObject({ times: 2, done: 1, by: doer.id });
  });

  it('learns nothing from work it does itself, or from someone who got well alone', () => {
    const world = createWorld('riverbend');
    const [v, patient] = [world.villagers[3]!, world.villagers[0]!];
    noteLeft(world, v, ['harvest'], 'eat');
    noteLeft(world, v, ['harvest'], 'harvest');
    expect(v.mind.left.farming).toEqual({ open: null, times: 0, done: 0, by: null });
    catchIllness(world, patient, 20, 'food');
    noteLeft(world, v, ['heal'], 'eat');
    expect(v.mind.left.healing.open?.about).toBe(patient.id);
    patient.sick = null;
    world.tick += WAIT;
    noteLeft(world, v, ['eat'], 'eat');
    expect(v.mind.left.healing).toEqual({ open: null, times: 0, done: 0, by: null });
  });

  it('counts a patient as treated once somebody gives it a herb that helps', () => {
    const world = createWorld('riverbend');
    const [healer, patient, other] = [world.villagers[9]!, world.villagers[0]!, world.villagers[3]!];
    catchIllness(world, patient, 90, 'food');
    noteLeft(world, other, ['heal'], 'eat');
    const { heals } = world.herbs;
    holdHerbs(healer, [heals === 'yarrow' ? 'tansy' : 'yarrow']);
    giveHerbs(world, healer, patient);
    expect(other.mind.left.healing.done).toBe(0);
    holdHerbs(healer, [heals]);
    giveHerbs(world, healer, patient);
    expect(other.mind.left.healing).toMatchObject({ open: null, done: 1, by: healer.id });
  });

  it('doesn’t take one more basket for the harvest it left: only bare fields or a full granary', () => {
    const world = createWorld('riverbend');
    const [farmer, other] = [world.villagers[3]!, world.villagers[4]!];
    const site = withGranary(world, farmer);
    noteLeft(world, other, ['harvest'], 'eat');
    at(world, farmer, world.villages[0]!.places.granary!.door);
    const deliver = () => {
      farmer.carrying = 'grain';
      farmer.carryCount = 4;
      startWork(world, farmer, 'harvest');
    };
    deliver();
    expect(other.mind.left.farming.open).not.toBeNull();
    site.portions = site.capacity - 2;
    deliver();
    expect(other.mind.left.farming).toMatchObject({ open: null, done: 1, by: farmer.id });
  });

  it('is off in a headless comparison where nobody counts on the others', () => {
    const world = createWorld('riverbend', { leaving: false });
    const v = world.villagers[3]!;
    knows(v, 'farming', 5, 1);
    expect(added(world, v, 'farming', 3, (n) => n)).toBe(3);
    chooseActivity(world, v);
    expect(Object.values(v.mind.left).every((l) => l.open === null)).toBe(true);
  });
});
