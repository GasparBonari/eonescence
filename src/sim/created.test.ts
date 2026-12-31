import { describe, expect, it } from 'vitest';
import {
  COTTAGE_WOOD,
  CUT_WOOD_TICKS,
  ENERGY_IDLE_COST_PER_DAY,
  GENERATED_TRAIT_MAX,
  GENERATED_TRAIT_MIN,
  MAX_CREATED_VILLAGERS,
  SEARCH_MAX_DISTANCE,
  SOCIAL_LEARNING_RATE,
  SOCIAL_NOTICE_RADIUS,
  TICKS_PER_DAY,
  VILLAGER_COUNT,
} from './constants';
import { loadOf, observe, planFor } from './activity';
import { homeDoor } from './homes';
import { applyCommand, replayTo } from './commands';
import { hardyColour } from './experiments';
import { cellAt, cellDistance, cellI, cellIndex, cellJ, cellX, cellZ } from './grid';
import { beginChoice, noteHealthLost, noteMeal, resolveChoice } from './learning';
import { step } from './step';
import { TRAIT_KEYS, type Traits, type Villager, type World } from './types';
import { finishTimedTasks, move, startExplore, startWork, updateNeeds } from './villager';
import { createWorld } from './world';

const AVERAGE: Traits = { curiosity: 1, stamina: 1, sociability: 1, restfulness: 1, strength: 1, intelligence: 1 };

function add(world: World, name: string, traits: Partial<Traits> = {}): Villager {
  const result = applyCommand(world, { type: 'addVillager', name, traits: { ...AVERAGE, ...traits } });
  expect(result).toEqual({ ok: true });
  return world.villagers.at(-1)!;
}

describe('creating a villager', () => {
  it('joins at the plaza with its own traits, knows the sites near its new home, and is logged', () => {
    const world = createWorld('riverbend');
    for (let t = 0; t < 30; t++) step(world);
    const before = JSON.stringify(world.villagers);
    const v = add(world, '  Ottilie ', { curiosity: 1.5, stamina: 0.5, sociability: 1.2, restfulness: 0.7 });

    expect(v.id).toBe(VILLAGER_COUNT);
    expect(v.name).toBe('Ottilie');
    expect(v.created).toBe(true);
    expect(v.traits).toEqual({
      curiosity: 1.5,
      stamina: 0.5,
      sociability: 1.2,
      restfulness: 0.7,
      strength: 1,
      intelligence: 1,
    });
    expect(cellAt(world.terrain, v.x, v.z)).toBe(world.villages[0]!.places.plaza);
    expect(v.events).toEqual([
      { tick: 30, kind: 'joined', region: world.terrain.regions[world.villages[0]!.places.plaza] },
    ]);
    expect(v.memory.length).toBeGreaterThan(0);
    expect(v.nextDecisionTick).toBe(world.tick);
    // Everyone else is untouched.
    expect(JSON.stringify(world.villagers.slice(0, VILLAGER_COUNT))).toBe(before);
    expect(world.commandLog.at(-1)).toMatchObject({ tick: 30, command: { type: 'addVillager' } });
  });

  it('refuses bad names, out-of-range traits, too many villagers and The Long Dry, without logging', () => {
    const world = createWorld('riverbend');
    const tryAdd = (name: string, traits: Partial<Traits> = {}) =>
      applyCommand(world, { type: 'addVillager', name, traits: { ...AVERAGE, ...traits } });
    expect(tryAdd('   ')).toEqual({ ok: false, problem: 'nameMissing' });
    expect(tryAdd('A name far too long to fit')).toEqual({ ok: false, problem: 'nameTooLong' });
    expect(tryAdd('mira')).toEqual({ ok: false, problem: 'nameTaken' });
    expect(tryAdd('Ottilie', { stamina: 0.4 })).toEqual({ ok: false, problem: 'traitOutOfRange' });
    expect(tryAdd('Ottilie', { curiosity: Number.NaN })).toEqual({ ok: false, problem: 'traitOutOfRange' });
    expect(tryAdd('Ottilie', { restfulness: 1.6 })).toEqual({ ok: false, problem: 'traitOutOfRange' });
    for (const looks of [
      { clothing: 8, hair: 0 },
      { clothing: 0, hair: -1 },
      { clothing: 1.5, hair: 0 },
    ])
      expect(applyCommand(world, { type: 'addVillager', name: 'Ottilie', traits: AVERAGE, looks })).toEqual({
        ok: false,
        problem: 'looksOutOfRange',
      });
    expect(world.commandLog).toEqual([]);

    for (let k = 0; k < MAX_CREATED_VILLAGERS; k++) add(world, `Newcomer ${k}`);
    expect(tryAdd('One too many')).toEqual({ ok: false, problem: 'villagerLimit' });
    expect(tryAdd('newcomer 0')).toEqual({ ok: false, problem: 'nameTaken' });

    const challenge = createWorld('riverbend', { challenge: 'longDry' });
    expect(applyCommand(challenge, { type: 'addVillager', name: 'Ottilie', traits: AVERAGE })).toEqual({
      ok: false,
      problem: 'sandboxOnly',
    });
    expect(challenge.villagers).toHaveLength(VILLAGER_COUNT);
  });

  it('wears the chosen colours, or colours from its id when none were chosen (older saves)', () => {
    const world = createWorld('riverbend');
    applyCommand(world, { type: 'addVillager', name: 'Ottilie', traits: AVERAGE, looks: { clothing: 5, hair: 2 } });
    expect(world.villagers.at(-1)).toMatchObject({ clothing: 5, hair: 2 });
    const plain = add(world, 'Plain');
    expect(plain).toMatchObject({ clothing: plain.id % 8, hair: plain.id % 5 });
  });

  it('gives generated villagers varied traits, every one within the generated range', () => {
    const world = createWorld('riverbend');
    for (const key of TRAIT_KEYS) {
      const values = world.villagers.map((v) => v.traits[key]);
      for (const x of values) expect(x >= GENERATED_TRAIT_MIN && x <= GENERATED_TRAIT_MAX).toBe(true);
      expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.5);
    }
    expect(world.villagers.every((v) => !v.created)).toBe(true);
  });
});

describe('traits change real rules', () => {
  it('stamina divides the energy cost of standing and walking', () => {
    const world = createWorld('riverbend');
    const weak = add(world, 'Weak', { stamina: 0.5 });
    const strong = add(world, 'Strong', { stamina: 1.5 });
    for (const v of [weak, strong]) {
      v.energy = 80;
      v.task = { kind: 'idle', untilTick: 1e9 };
    }
    for (let t = 0; t < TICKS_PER_DAY; t++) {
      updateNeeds(world, weak);
      updateNeeds(world, strong);
    }
    expect(80 - weak.energy).toBeCloseTo(ENERGY_IDLE_COST_PER_DAY / 0.5, 6);
    expect(80 - strong.energy).toBeCloseTo(ENERGY_IDLE_COST_PER_DAY / 1.5, 6);
  });

  it("restfulness sets how much tiredness weighs in a villager's plan", () => {
    const world = createWorld('riverbend');
    const restful = add(world, 'Restful', { restfulness: 1.5 });
    const tireless = add(world, 'Tireless', { restfulness: 0.5 });
    const advantage = (v: Villager) => {
      // Both at their own door, so neither has further to walk home to rest.
      const door = homeDoor(world, v);
      v.x = cellX(world.terrain, door);
      v.z = cellZ(world.terrain, door);
      v.energy = 50;
      v.hunger = 10;
      const b = v.mind.beliefs;
      // Both have learned the same: how fast rest restores, being up tires, and hunger grows.
      observe(b.restPerTick, 0.6);
      observe(b.activePerTick, 0.05);
      observe(b.hungerPerTick, 0.13);
      return planFor(world, v, 'rest').needs - planFor(world, v, 'wander').needs;
    };
    const a = advantage(restful);
    const b = advantage(tireless);
    expect(a).toBeGreaterThan(0);
    // Tiredness costs FATIGUE_COST a point, times restfulness: three times as much for the restful one.
    expect(a / b).toBeCloseTo(3, 5);
  });

  it('curiosity sets how far a search for food goes', () => {
    const furthest = (curiosity: number) => {
      const world = createWorld('riverbend');
      const v = add(world, 'Seeker', { curiosity });
      let max = 0;
      for (let k = 0; k < 60; k++) {
        startExplore(world, v, world.tick + 100);
        if (v.task.kind === 'explore')
          max = Math.max(max, cellDistance(world.terrain, v.task.destination, world.villages[0]!.places.plaza));
      }
      return max;
    };
    expect(furthest(0.5)).toBeLessThanOrEqual(SEARCH_MAX_DISTANCE * 0.5);
    expect(furthest(1.5)).toBeGreaterThan(SEARCH_MAX_DISTANCE);
  });

  it('strength sets how fast it cuts wood and how much it carries', () => {
    const cutting = (strength: number) => {
      const world = createWorld('riverbend', { sameTalents: true });
      const v = add(world, 'Cutter', { strength });
      const spot = world.terrain.woodcuts[0]!;
      v.x = cellX(world.terrain, spot);
      v.z = cellZ(world.terrain, spot);
      v.task = { kind: 'chop', destination: spot, untilTick: null };
      // Standing on the spot: one step along a path that is already there starts the cutting.
      v.path = [spot];
      v.pathIndex = 0;
      move(world, v);
      if (v.task.kind !== 'chop' || v.task.untilTick === null) throw new Error('not cutting');
      const ticks = v.task.untilTick - world.tick;
      world.tick = v.task.untilTick;
      finishTimedTasks(world, v);
      return { ticks, carrying: v.carrying, count: v.carryCount };
    };
    expect(cutting(0.5)).toEqual({ ticks: CUT_WOOD_TICKS * 2, carrying: 'wood', count: 1 });
    expect(cutting(1)).toEqual({ ticks: CUT_WOOD_TICKS, carrying: 'wood', count: 1 });
    expect(cutting(1.5)).toEqual({ ticks: Math.round(CUT_WOOD_TICKS / 1.5), carrying: 'wood', count: 2 });
    expect([0.5, 1, 1.5].map((s) => loadOf(s, 'grain'))).toEqual([2, 4, 6]);
  });

  it('two logs where one is needed finish the cottage without overfilling it', () => {
    const world = createWorld('riverbend');
    const v = add(world, 'Strong', { strength: 1.5 });
    world.villages[0]!.plots[0]!.wood = COTTAGE_WOOD - 1;
    const door = world.villages[0]!.places.plots[0]!.door;
    v.x = cellX(world.terrain, door);
    v.z = cellZ(world.terrain, door);
    v.carrying = 'wood';
    v.carryCount = 2;
    startWork(world, v, 'buildCottage');
    expect(world.villages[0]!.plots[0]).toMatchObject({
      wood: COTTAGE_WOOD,
      built: true,
      builders: [{ id: v.id, logs: 1 }],
    });
    expect(v.carrying).toBeNull();
  });

  it('intelligence sets how much a meal, and what it sees, teaches it', () => {
    const world = createWorld('riverbend', { learner: 'table' });
    const taught = (intelligence: number) => {
      const v = add(world, `Mind ${intelligence}`, { intelligence });
      const eater = add(world, `Eater ${intelligence}`, { intelligence });
      for (const x of world.villagers) if (x.id !== v.id && x.id !== eater.id) x.alive = false;
      const hardy = hardyColour(world);
      beginChoice(eater, {
        tick: world.tick,
        band: 'low',
        hunger: 50,
        valid: ['amber', 'violet', 'explore'],
        expected: [],
        values: { amber: 0, violet: 0, explore: 0, granary: 0, drop: 0, fish: 0 },
        senses: [],
        parts: null,
        action: hardy,
        random: false,
      });
      noteHealthLost(eater, 8);
      noteMeal(eater, hardy, 8);
      resolveChoice(world, eater, 'ate');
      return { own: eater.learning.values.low[hardy], seen: v.learning.values.low[hardy] };
    };
    const slow = taught(0.5);
    const quick = taught(1.5);
    expect(slow.own).toBeLessThan(0);
    expect(quick.own / slow.own).toBeCloseTo(3, 6);
    expect(quick.seen / slow.seen).toBeCloseTo(3, 6);
  });

  it('sociability sets how far away a neighbour falling ill is noticed', () => {
    const world = createWorld('riverbend', { learner: 'table' });
    const eater = world.villagers[3]!;
    const plain = add(world, 'Plain');
    const sociable = add(world, 'Sociable', { sociability: 1.5 });
    for (const v of world.villagers) if (![eater.id, plain.id, sociable.id].includes(v.id)) v.alive = false;
    // Both stand just outside the normal notice radius, inside the sociable one.
    const here = cellAt(world.terrain, eater.x, eater.z);
    const offset = SOCIAL_NOTICE_RADIUS + 1;
    const i =
      cellI(world.terrain, here) + offset < world.terrain.size
        ? cellI(world.terrain, here) + offset
        : cellI(world.terrain, here) - offset;
    for (const v of [plain, sociable]) {
      v.x = cellX(world.terrain, cellIndex(world.terrain, i, cellJ(world.terrain, here)));
      v.z = cellZ(world.terrain, cellIndex(world.terrain, i, cellJ(world.terrain, here)));
      v.task = { kind: 'idle', untilTick: 0 };
    }
    const hardy = hardyColour(world);
    beginChoice(eater, {
      tick: world.tick,
      band: 'low',
      hunger: 50,
      valid: ['amber', 'violet', 'explore'],
      expected: [],
      values: { amber: 0, violet: 0, explore: 0, granary: 0, drop: 0, fish: 0 },
      senses: [],
      parts: null,
      action: hardy,
      random: false,
    });
    eater.hunger = 40;
    noteHealthLost(eater, 8);
    noteMeal(eater, hardy, 8);
    const own = resolveChoice(world, eater, 'ate');

    expect(plain.learning.seen.low[hardy]).toBe(0);
    expect(sociable.learning.seen.low[hardy]).toBe(1);
    expect(sociable.learning.values.low[hardy]).toBeCloseTo(SOCIAL_LEARNING_RATE * (own?.reward ?? NaN));
  });
});

describe('determinism with a created villager', () => {
  it('replays from the command log and continues identically after a save', () => {
    const play = () => {
      const world = createWorld('created-1');
      for (let t = 0; t < 40; t++) step(world);
      add(world, 'Ottilie', { curiosity: 1.3, stamina: 0.7, sociability: 1.1 });
      for (let t = 0; t < 3 * TICKS_PER_DAY; t++) step(world);
      return world;
    };
    const a = play();
    expect(JSON.stringify(play())).toBe(JSON.stringify(a));

    const replayed = createWorld('created-1');
    replayTo(replayed, a.commandLog, a.tick, step);
    expect(JSON.stringify(replayed)).toBe(JSON.stringify(a));

    const saved = structuredClone(a);
    for (let t = 0; t < TICKS_PER_DAY; t++) {
      step(a);
      step(saved);
    }
    expect(JSON.stringify(saved)).toBe(JSON.stringify(a));
  });
});
