import { describe, expect, it } from 'vitest';
import { illnessBand, isDecisionPoint, nextPatient, planFor, validActivities, WALK_PER_TICK } from './activity';
import { AVERAGE } from './body';
import {
  COLD_HARM_WARMTH,
  HEAL_FROM,
  HERB_CURE,
  HERB_DOSES,
  ILLNESS_BANDS,
  ILLNESS_HEALTH_PER_DAY,
  ILLNESS_PER_CHILL,
  ILLNESS_REST_RECOVERY_PER_DAY,
  ILLNESS_WARMTH,
  SERIOUS_ILLNESS,
  SERIOUS_ILLNESS_WORSENS_PER_DAY,
  SKILL_BONUS,
  TICKS_PER_DAY,
} from './constants';
import { catchIllness, giveHerbs, holdHerbs, updateIllness } from './illness';
import { step } from './step';
import { experience } from './ties';
import { HERBS, type Fact, type HerbKind, type Villager, type World } from './types';
import { startWork } from './villager';
import { updateWarmth } from './weather';
import { createWorld } from './world';

/** The same cost a point, however bad the illness. */
const costs = (f: Fact) => Array.from({ length: ILLNESS_BANDS }, () => ({ ...f }));

const dosesGiven = (world: World) => HERBS.reduce((sum, h) => sum + world.herbs.doses[h], 0);

/** As ill as can be and still get well without herbs. */
const MILD = SERIOUS_ILLNESS - 1;

const run = (world: World, v: Villager, ticks: number, resting: boolean) => {
  for (let t = 0; t < ticks && v.sick; t++, world.tick++) updateIllness(world, v, resting);
};

/** A healer and one other villager, alone in the village. Everyone is as good as the next with herbs. */
function pair() {
  const world = createWorld('riverbend', { sameTalents: true });
  const healer = world.villagers[9]!;
  const patient = world.villagers[0]!;
  for (const v of world.villagers) if (v !== healer && v !== patient) v.alive = false;
  for (const v of [healer, patient]) {
    v.hunger = 10;
    v.energy = 100;
    v.task = { kind: 'idle', untilTick: 0 };
  }
  return { world, healer, patient };
}

describe('an illness', () => {
  it('lasts for days, costs health all the while, and goes sooner with rest', () => {
    const outcome = (resting: boolean) => {
      const world = createWorld('riverbend');
      const v = world.villagers[0]!;
      catchIllness(world, v, MILD, 'food');
      run(world, v, 30 * TICKS_PER_DAY, resting);
      expect(v.sick).toBeNull();
      expect(v.events.at(-1)?.kind).toBe('recovered');
      return { days: world.tick / TICKS_PER_DAY, lost: 100 - v.health };
    };
    const rested = outcome(true);
    const active = outcome(false);
    expect(rested.days).toBeCloseTo(MILD / ILLNESS_REST_RECOVERY_PER_DAY, 1);
    expect(active.days).toBeGreaterThan(rested.days * 2);
    expect(rested.lost).toBeGreaterThan(3);
    expect(active.lost).toBeGreaterThan(rested.lost * 2);
  });

  it('keeps health from coming back until it is over', () => {
    const { world, patient } = pair();
    patient.health = 50;
    catchIllness(world, patient, 60, 'food');
    for (let t = 0; t < TICKS_PER_DAY; t++) step(world);
    expect(patient.sick).not.toBeNull();
    expect(patient.health).toBeLessThan(50);
    patient.sick = null;
    patient.hunger = 10;
    const before = patient.health;
    for (let t = 0; t < TICKS_PER_DAY / 2; t++) step(world);
    expect(patient.health).toBeGreaterThan(before);
  });

  it('can kill, and is then named as the cause', () => {
    const { world, patient } = pair();
    patient.health = 0.01;
    catchIllness(world, patient, 100, 'food');
    step(world);
    expect(patient.alive).toBe(false);
    expect(world.deaths).toMatchObject([{ id: patient.id, tick: 0, cause: 'sickness' }]);
  });

  it('comes once from nearly freezing, not from every tick of cold', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[0]!;
    world.sky.kind = 'storm';
    v.warmth = COLD_HARM_WARMTH;
    let ticks = 0;
    while (v.warmth >= ILLNESS_WARMTH && ticks++ < 1000) {
      expect(v.sick).toBeNull();
      updateWarmth(world, v);
    }
    for (let t = 0; t < 10; t++) updateWarmth(world, v);
    expect(v.sick).toMatchObject({ level: ILLNESS_PER_CHILL, worst: ILLNESS_PER_CHILL, cause: 'cold' });
    expect(v.events.filter((e) => e.kind === 'caughtCold')).toHaveLength(1);
  });

  it('teaches the ill, and neighbours who see them recover, what it costs', () => {
    const { world, healer, patient } = pair();
    healer.x = patient.x;
    healer.z = patient.z;
    Object.assign(patient, { traits: AVERAGE });
    catchIllness(world, patient, MILD, 'food');
    run(world, patient, 30 * TICKS_PER_DAY, true);
    const b = patient.mind.beliefs;
    const cost = (v: Villager) => v.mind.beliefs.illnessCost[illnessBand(MILD)]!;
    expect(cost(patient).mean).toBeCloseTo(
      (MILD / ILLNESS_REST_RECOVERY_PER_DAY / 2) * (ILLNESS_HEALTH_PER_DAY / 100),
      1,
    );
    expect(cost(healer).mean).toBeCloseTo(cost(patient).mean);
    // One that bad says nothing yet of milder or worse ones.
    expect(b.illnessCost.filter((f) => f.count > 0)).toHaveLength(1);
    expect(b.recoverResting.mean * TICKS_PER_DAY).toBeCloseTo(ILLNESS_REST_RECOVERY_PER_DAY);
    expect(b.recoverActive.count).toBe(0);
  });

  it('makes rest worth more in the plan only once it has learned that rest helps', () => {
    const { world, patient } = pair();
    const edge = () => planFor(world, patient, 'rest').needs - planFor(world, patient, 'wander').needs;
    catchIllness(world, patient, MILD, 'food');
    expect(validActivities(world, patient)).toContain('rest');
    const before = edge();
    const b = patient.mind.beliefs;
    b.illnessCost = costs({ mean: 0.3, count: 1 });
    b.recoverResting = { mean: 20 / TICKS_PER_DAY, count: 5 };
    b.recoverActive = { mean: 8 / TICKS_PER_DAY, count: 5 };
    expect(edge()).toBeGreaterThan(before);
  });
});

describe('a serious illness', () => {
  it('does not fade: rest keeps it as it is, being up and about makes it worse', () => {
    const level = (resting: boolean) => {
      const { world, patient } = pair();
      catchIllness(world, patient, SERIOUS_ILLNESS, 'food');
      run(world, patient, 3 * TICKS_PER_DAY, resting);
      return patient.sick?.level;
    };
    expect(level(true)).toBe(SERIOUS_ILLNESS);
    expect(level(false)).toBeCloseTo(SERIOUS_ILLNESS + 3 * SERIOUS_ILLNESS_WORSENS_PER_DAY, 6);
  });

  it('kills in the end without herbs, and fades away once they have made it mild', () => {
    const { world, patient, healer } = pair();
    catchIllness(world, patient, SERIOUS_ILLNESS + 10, 'food');
    holdHerbs(healer, [world.herbs.heals]);
    const other = structuredClone({ world, id: patient.id });
    giveHerbs(world, healer, patient);
    run(world, patient, 5 * TICKS_PER_DAY, true);
    expect(patient.sick).toBeNull();
    const untreated = other.world.villagers[other.id]!;
    run(other.world, untreated, 20 * TICKS_PER_DAY, true);
    expect(untreated.health).toBe(0);
  });

  it('teaches its own facts, apart from those of a mild one, and the plan uses them', () => {
    const { world, patient } = pair();
    catchIllness(world, patient, SERIOUS_ILLNESS, 'food');
    run(world, patient, 10, true);
    run(world, patient, 10, false);
    const b = patient.mind.beliefs;
    expect(b.recoverResting.count + b.recoverActive.count).toBe(0);
    expect(b.seriousResting).toMatchObject({ mean: 0, count: 10 });
    expect(b.seriousActive.mean * TICKS_PER_DAY).toBeCloseTo(-SERIOUS_ILLNESS_WORSENS_PER_DAY, 6);
    // Believing that rest cures mild illness gives a serious one nothing to hope for.
    const needs = planFor(world, patient, 'rest').needs;
    b.illnessCost = costs({ mean: 0.3, count: 1 });
    const costly = planFor(world, patient, 'rest').needs;
    b.recoverResting = { mean: 20 / TICKS_PER_DAY, count: 5 };
    expect(costly).toBeLessThan(needs);
    expect(planFor(world, patient, 'rest').needs).toBe(costly);
  });
});

describe('healers', () => {
  it('go to the seriously ill first, even past someone mildly ill', () => {
    const { world, healer, patient } = pair();
    const near = world.villagers[1]!;
    near.alive = true;
    near.x = healer.x;
    near.z = healer.z;
    patient.x = healer.x + 5;
    catchIllness(world, near, MILD, 'food');
    catchIllness(world, patient, HEAL_FROM, 'food');
    expect(nextPatient(world, healer)).toBe(near);
    catchIllness(world, patient, SERIOUS_ILLNESS, 'food');
    expect(nextPatient(world, healer)).toBe(patient);
  });

  it('go to a friend before a stranger, unless the stranger is much nearer or worse off', () => {
    const { world, healer, patient: friend } = pair();
    const stranger = world.villagers[1]!;
    stranger.alive = true;
    healer.x = -20;
    const lay = (v: Villager, cells: number) => Object.assign(v, { x: healer.x + cells, z: healer.z });
    for (const p of [stranger, friend]) catchIllness(world, p, SERIOUS_ILLNESS, 'food');
    lay(stranger, 4);
    lay(friend, 8);
    expect(nextPatient(world, healer)).toBe(stranger);
    experience(healer, friend.id, 'company', 30, 4);
    expect(nextPatient(world, healer)).toBe(friend);
    // Days on the way are too many, and so is the stranger's life.
    lay(friend, 40);
    expect(40 / WALK_PER_TICK).toBeGreaterThan(3 * TICKS_PER_DAY);
    expect(nextPatient(world, healer)).toBe(stranger);
    lay(friend, 1);
    friend.sick!.level = MILD;
    expect(nextPatient(world, healer)).toBe(stranger);
  });

  it('find it worth more to go for a friend, and less for whoever did them harm', () => {
    const { world, healer, patient } = pair();
    catchIllness(world, patient, 60, 'food');
    healer.mind.beliefs.illnessCost = costs({ mean: 0.5, count: 5 });
    healer.mind.beliefs.herbRelief[world.herbs.heals] = { mean: HERB_CURE, count: 1 };
    const worth = () => planFor(world, healer, 'heal').later;
    const forStranger = worth();
    expect(forStranger).toBeGreaterThan(0);
    experience(healer, patient.id, 'company', 25, 4);
    expect(worth()).toBeCloseTo(2 * forStranger);
    experience(healer, patient.id, 'misled', -50, 3);
    expect(worth()).toBeCloseTo(forStranger / 2);
  });

  it('pick herbs, take them to the sick and make them better', () => {
    const { world, healer, patient } = pair();
    // No storm to make the patient worse on the way.
    world.sky.nextEventTick = Infinity;
    catchIllness(world, patient, 60, 'food');
    healer.mind.beliefs.illnessCost = costs({ mean: 0.5, count: 5 });
    healer.mind.beliefs.herbRelief[world.herbs.heals] = { mean: HERB_CURE, count: 1 };
    healer.mind.current = 'heal';
    healer.mind.lastChoice = { tick: 0, values: {}, chosen: 'heal', reason: 'learned' };
    startWork(world, healer, 'heal');
    expect(healer.task.kind).toBe('pickHerbs');
    let treated = false;
    for (let t = 0; t < 10 * TICKS_PER_DAY && !treated; t++) {
      // The herbs are more than a day's walk away. Whether it would still go on then is another question.
      healer.mind.lastChoice = { ...healer.mind.lastChoice!, tick: world.tick };
      step(world);
      treated = patient.events.some((e) => e.kind === 'tookHerbs' && e.healerId === healer.id);
    }
    expect(treated).toBe(true);
    expect(healer.events.some((e) => e.kind === 'gaveHerbs' && e.patientId === patient.id)).toBe(true);
    expect(healer.skills.healing.loads).toBeGreaterThan(0);
    expect(dosesGiven(world)).toBeGreaterThan(0);
  });

  it('one dose takes HERB_CURE points away, more with practice, and is used up', () => {
    const { world, healer, patient } = pair();
    catchIllness(world, patient, 100, 'food');
    holdHerbs(healer, new Array<HerbKind>(HERB_DOSES).fill(world.herbs.heals));
    giveHerbs(world, healer, patient);
    expect(patient.sick?.level).toBeCloseTo(100 - HERB_CURE);
    expect(healer.carryCount).toBe(HERB_DOSES - 1);
    healer.skills.healing.level = 1;
    patient.sick!.level = 100;
    giveHerbs(world, healer, patient);
    expect(patient.sick?.level).toBeCloseTo(100 - HERB_CURE * (1 + SKILL_BONUS));
    for (let dose = 2; dose < HERB_DOSES; dose++) {
      patient.sick!.level = 100;
      giveHerbs(world, healer, patient);
    }
    expect(healer.carrying).toBeNull();
    giveHerbs(world, healer, patient);
    expect(dosesGiven(world)).toBe(HERB_DOSES);
  });

  it('have work only when someone is ill enough that no other healer is going to', () => {
    const { world, healer, patient } = pair();
    expect(validActivities(world, healer)).not.toContain('heal');
    catchIllness(world, patient, HEAL_FROM - 1, 'food');
    expect(validActivities(world, healer)).not.toContain('heal');
    catchIllness(world, patient, 30, 'food');
    expect(validActivities(world, healer)).toContain('heal');
    const second = world.villagers[2]!;
    second.alive = true;
    second.task = { kind: 'treat', patientId: patient.id, destination: 0 };
    expect(nextPatient(world, healer)).toBeNull();
  });

  it('with herbs in hand, see it through before thinking again', () => {
    const { world, healer, patient } = pair();
    catchIllness(world, patient, 60, 'food');
    holdHerbs(healer, [world.herbs.heals]);
    healer.mind.current = 'heal';
    healer.mind.lastChoice = { tick: world.tick - 2 * TICKS_PER_DAY, values: {}, chosen: 'heal', reason: 'learned' };
    healer.task = { kind: 'treat', patientId: patient.id, destination: 0 };
    expect(isDecisionPoint(world, healer)).toBe(false);
  });

  it('do nothing for the sick only in a headless comparison', () => {
    const world = createWorld('riverbend', { healing: false });
    for (let t = 0; t < 12 * TICKS_PER_DAY; t++) step(world);
    expect(dosesGiven(world)).toBe(0);
    for (const v of world.villagers) expect(v.timeSpent.heal).toBe(0);
  });
});
