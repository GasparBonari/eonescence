import { describe, expect, it } from 'vitest';
import {
  cellX,
  cellZ,
  createWorld,
  HARDY_HUNGER_RELIEF,
  ILLNESS_FELT_COST,
  ILLNESS_PER_PORTION,
  SATED_HUNGER,
  SEEN_WEIGHT,
  step,
  TICKS_PER_DAY,
  type BerryColour,
  type FoodPatch,
  type Villager,
  type World,
  type WorldOptions,
} from '.';
import { illnessToll, learnFromPortion } from './activity';
import { hardyColour } from './experiments';
import { catchIllness } from './illness';
import { beginChoice, choiceReward, noteMeal, resolveChoice, weighPortion } from './learning';
import { die } from './villager';

/** Two villagers awake at a full bush of the harmful berry, everyone else dead. */
function atHarmfulBush(options: WorldOptions = {}) {
  const world = createWorld('riverbend', options);
  world.sky.nextEventTick = 1e9;
  const food = hardyColour(world);
  const bush = world.patches.find((p) => p.kind === food)!;
  bush.portions = bush.capacity;
  const [eater, neighbour] = world.villagers as [Villager, Villager];
  for (const v of world.villagers) if (v.id > 1) v.alive = false;
  for (const v of [eater, neighbour]) {
    v.x = cellX(world.terrain, bush.cell);
    v.z = cellZ(world.terrain, bush.cell);
    v.path = [];
    v.energy = 100;
    v.task = { kind: 'idle', untilTick: 1e9 };
    v.nextDecisionTick = 1e9;
  }
  return { world, food, bush, eater, neighbour };
}

const fact = (mean: number, count = 5) => ({ mean, count });

/** Someone who knows this berry harms, and what an illness costs: little while mild, a lot once it is bad. */
function wise(v: Villager, food: BerryColour): void {
  const b = v.mind.beliefs;
  b.portion[food] = { relief: fact(HARDY_HUNGER_RELIEF), illChance: fact(0.7), illness: fact(ILLNESS_PER_PORTION) };
  b.illnessCost = [fact(0.1), fact(0.2), fact(1.5), fact(1.5), fact(1)];
  b.hungerPerTick = fact(8 / TICKS_PER_DAY);
  b.mealTicks = fact(TICKS_PER_DAY);
}

/** Portions it eats once it has begun a meal at this bush. */
function mealSize(world: World, v: Villager, bush: FoodPatch): number {
  const eaten = v.learning.eaten[bush.kind as BerryColour];
  const before = eaten.portions;
  v.task = {
    kind: 'forage',
    patchId: bush.id,
    destination: bush.cell,
    secondHelping: false,
    seen: { portionsSeen: 1, tickSeen: 0 },
  };
  const atTheMeal = () => v.task.kind === 'forage' || v.task.kind === 'eat';
  for (let t = 0; t < TICKS_PER_DAY && atTheMeal(); t++) step(world);
  return eaten.portions - before;
}

describe('weighing hunger against illness', () => {
  it('holds nothing against a berry it knows nothing of', () => {
    const { world, food, eater } = atHarmfulBush();
    eater.hunger = 30;
    expect(weighPortion(world, eater, food)).toMatchObject({ cost: 0, ate: true });
    expect(eater.learning.lastPortion).toMatchObject({ food, hunger: 30, ate: true });
  });

  it('leaves the rest when the illness would cost more than the hunger does', () => {
    const { world, food, bush, eater } = atHarmfulBush();
    wise(eater, food);
    catchIllness(world, eater, ILLNESS_PER_PORTION, 'food');
    eater.hunger = 60;
    expect(mealSize(world, eater, bush)).toBe(1);
    expect(eater.hunger).toBeGreaterThan(SATED_HUNGER);
    expect(eater.events.at(-1)).toMatchObject({ kind: 'leftBerries', food });
    expect(eater.learning.lastPortion).toMatchObject({ food, ate: false });
  });

  it('eats on, ill or not, when it would starve otherwise', () => {
    const { world, food, eater } = atHarmfulBush();
    wise(eater, food);
    catchIllness(world, eater, ILLNESS_PER_PORTION, 'food');
    eater.hunger = 70;
    expect(weighPortion(world, eater, food).ate).toBe(false);
    // It doesn't know yet what starving does...
    eater.hunger = 88;
    const { cost, gain } = weighPortion(world, eater, food);
    // ...and once it does, the same portion is worth more.
    eater.mind.beliefs.starvingAt = fact(90);
    eater.mind.beliefs.starvingPerDay = fact(25);
    const afraid = weighPortion(world, eater, food);
    expect(afraid.cost).toBeCloseTo(cost);
    expect(afraid.gain).toBeGreaterThan(gain);
    expect(afraid.ate).toBe(true);
  });

  it('is more careful the more ill it already is', () => {
    const { world, food, eater } = atHarmfulBush();
    wise(eater, food);
    eater.hunger = 60;
    const well = weighPortion(world, eater, food).cost;
    catchIllness(world, eater, ILLNESS_PER_PORTION, 'food');
    expect(weighPortion(world, eater, food).cost).toBeGreaterThan(3 * well);
  });

  it('is off only for headless comparisons, which eat until sated', () => {
    const { world, food, bush, eater } = atHarmfulBush({ weighing: false });
    wise(eater, food);
    eater.hunger = 60;
    mealSize(world, eater, bush);
    expect(eater.hunger).toBeLessThan(SATED_HUNGER + 1);
    expect(eater.learning.lastPortion).toBeNull();
    expect(createWorld('riverbend').weighing).toBe(true);
    expect(createWorld('riverbend', { challenge: 'longDry' }).weighing).toBe(true);
  });
});

describe('finding out what a portion does', () => {
  it('teaches the eater, and at half the weight whoever sees it', () => {
    const { world, food, eater, neighbour } = atHarmfulBush();
    eater.hunger = 40;
    learnFromPortion(world, eater, food, 25, 20);
    learnFromPortion(world, eater, food, 25, 0);
    const own = eater.mind.beliefs.portion[food];
    expect(own.relief).toMatchObject({ mean: 25, count: 2 });
    expect(own.illChance).toMatchObject({ mean: 0.5, count: 2 });
    expect(own.illness).toMatchObject({ mean: 20, count: 1 });
    const seen = neighbour.mind.beliefs.portion[food];
    expect(seen.illChance.mean).toBeCloseTo(0.5);
    expect(seen.illChance.count).toBeCloseTo(2 * SEEN_WEIGHT * neighbour.traits.intelligence);
  });

  it('says nothing of how filling it is when no hunger was left', () => {
    const { world, food, eater } = atHarmfulBush();
    eater.hunger = 0;
    learnFromPortion(world, eater, food, 12, 0);
    expect(eater.mind.beliefs.portion[food].relief.count).toBe(0);
  });
});

describe('finding out what an illness costs', () => {
  it('goes by the nearest band it knows, and by its guess when it knows none', () => {
    const { eater } = atHarmfulBush();
    const b = eater.mind.beliefs;
    expect(illnessToll(b, 50)).toBe(0);
    expect(illnessToll(b, 50, ILLNESS_FELT_COST)).toBeCloseTo(50 * ILLNESS_FELT_COST);
    b.illnessCost[2] = fact(1);
    expect(illnessToll(b, 20)).toBeCloseTo(20);
    b.illnessCost[1] = fact(0.2);
    expect(illnessToll(b, 20)).toBeCloseTo(4);
    expect(illnessToll(b, 50)).toBeCloseTo(50);
    expect(illnessToll(b, 100)).toBeCloseTo(100);
    expect(illnessToll(b, 0)).toBe(0);
    expect(illnessToll(b, -5)).toBe(0);
  });

  it('never expects a worse illness to cost less than a milder one', () => {
    const { world, food, eater } = atHarmfulBush();
    const b = eater.mind.beliefs;
    // Someone already weak died of the worst one, so it took little health.
    b.illnessCost = [fact(0), fact(0.2), fact(0, 0), fact(0.9), fact(0.3)];
    for (let level = 1; level <= 100; level++)
      expect(illnessToll(b, level)).toBeGreaterThanOrEqual(illnessToll(b, level - 1));
    expect(illnessToll(b, 90)).toBeCloseTo(80 * 0.9);
    // So being ill already is no reason to eat more of what made it ill.
    b.portion[food] = { relief: fact(25), illChance: fact(1), illness: fact(20) };
    catchIllness(world, eater, 70, 'food');
    eater.hunger = 25;
    expect(weighPortion(world, eater, food)).toMatchObject({ ate: false });
  });

  it('is learned from whoever dies of one too', () => {
    const { world, eater, neighbour } = atHarmfulBush();
    catchIllness(world, eater, 60, 'food');
    eater.sick!.healthLost = 90;
    eater.lastHarm = 'sickness';
    die(world, eater);
    expect(neighbour.mind.beliefs.illnessCost[3]!.mean).toBeCloseTo(1.5);
  });

  it('decides how a meal that made it ill is judged', () => {
    const { world, food, eater } = atHarmfulBush();
    const reward = () => {
      eater.hunger = 60;
      beginChoice(eater, {
        tick: world.tick,
        band: 'high',
        hunger: 60,
        valid: [food, 'explore'],
        expected: [],
        values: { amber: 0, violet: 0, explore: 0, granary: 0, drop: 0, fish: 0 },
        senses: new Array<number>(12).fill(0),
        parts: null,
        action: food,
        random: false,
      });
      eater.hunger = 35;
      noteMeal(eater, food, 20);
      return resolveChoice(world, eater, 'ate')!.reward;
    };
    expect(reward()).toBeCloseTo(choiceReward(60, 35, 20 * ILLNESS_FELT_COST, false));
    eater.mind.beliefs.illnessCost[1] = fact(1);
    expect(reward()).toBeCloseTo(choiceReward(60, 35, 20, false));
  });
});
