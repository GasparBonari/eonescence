import { describe, expect, it } from 'vitest';
import { NETWORK_LEARNING_RATE, NETWORK_SOCIAL_LEARNING_RATE, NETWORK_VALUE_SCALE, TICKS_PER_DAY } from './constants';
import { hardyColour } from './experiments';
import { cellAt, cellI, cellIndex, cellJ, cellX, cellZ } from './grid';
import { beginChoice, networkValues, noteHealthLost, noteMeal, resolveChoice, valueParts } from './learning';
import { contributions, createNetwork, forward, train } from './network';
import { createRng } from './rng';
import { step } from './step';
import { FORAGE_ACTIONS, SENSES } from './types';
import { sense } from './villager';
import { createWorld } from './world';

const x = [0.7, 0.4, 0.9, 0.5, 0.8, 0.2, 1, 0, 0.3, 0.6];

describe('network', () => {
  it('starts every output at exactly 0 and is the same for the same seed', () => {
    const a = createNetwork(10, 8, 3, createRng(7));
    const b = createNetwork(10, 8, 3, createRng(7));
    expect(forward(a, x).out).toEqual([0, 0, 0]);
    expect(b).toEqual(a);
    expect(createNetwork(10, 8, 3, createRng(8)).w1).not.toEqual(a.w1);
  });

  it('moves the trained output toward the target and leaves the others untouched at first', () => {
    const net = createNetwork(10, 8, 3, createRng(1));
    for (let k = 0; k < 200; k++) train(net, x, 1, 2, 0.1);
    const out = forward(net, x).out;
    expect(out[1]).toBeCloseTo(2, 3);
    expect(out[0]).toBe(0);
    expect(out[2]).toBe(0);
  });

  it('splits an output exactly into a baseline and one part per input', () => {
    const net = createNetwork(10, 8, 3, createRng(3));
    for (let k = 0; k < 50; k++) {
      train(net, x, 0, -1.5, 0.1);
      train(
        net,
        x.map((v) => 1 - v),
        0,
        3,
        0.1,
      );
    }
    for (const input of [x, x.map((v) => 1 - v)]) {
      const { baseline, parts } = contributions(net, input, 0);
      expect(baseline + parts.reduce((s, p) => s + p, 0)).toBeCloseTo(forward(net, input).out[0]!, 10);
    }
  });

  it('learns different values for different situations', () => {
    const net = createNetwork(10, 8, 3, createRng(5));
    const dry = x.map((v, i) => (i === 8 ? 1 : v));
    const wet = x.map((v, i) => (i === 8 ? 0 : v));
    for (let k = 0; k < 400; k++) {
      train(net, dry, 0, 2, 0.05);
      train(net, wet, 0, -2, 0.05);
    }
    expect(forward(net, dry).out[0]).toBeGreaterThan(1.5);
    expect(forward(net, wet).out[0]).toBeLessThan(-1.5);
  });
});

describe('the network learner in the world', () => {
  it('senses everything in SENSES order, each between 0 and 1', () => {
    const world = createWorld('riverbend');
    for (let t = 0; t < TICKS_PER_DAY; t++) step(world);
    for (const v of world.villagers) {
      const s = sense(world, v);
      expect(s).toHaveLength(SENSES.length);
      for (const value of s) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
  });

  it("trains the eater at its rate and nearby neighbours at the social rate, from the eater's senses", () => {
    const world = createWorld('riverbend');
    const [eater, near] = [world.villagers[3]!, world.villagers[4]!];
    for (const v of world.villagers) if (v !== eater && v !== near) v.alive = false;
    const here = cellAt(world.terrain, eater.x, eater.z);
    near.x = cellX(world.terrain, cellIndex(world.terrain, cellI(world.terrain, here), cellJ(world.terrain, here) + 2));
    near.z = cellZ(world.terrain, cellIndex(world.terrain, cellI(world.terrain, here), cellJ(world.terrain, here) + 2));
    near.task = { kind: 'idle', untilTick: 0 };
    const hardy = hardyColour(world);
    const senses = sense(world, eater);
    const eaterBefore = structuredClone(eater.learning.network);
    const nearBefore = structuredClone(near.learning.network);
    beginChoice(eater, {
      tick: world.tick,
      band: 'low',
      hunger: eater.hunger,
      valid: [...FORAGE_ACTIONS],
      expected: [],
      values: networkValues(eater.learning, senses),
      senses,
      parts: valueParts(eater.learning, senses, hardy),
      action: hardy,
      random: false,
    });
    eater.hunger -= 20;
    noteHealthLost(eater, 8);
    noteMeal(eater, hardy, 8);
    const own = resolveChoice(world, eater, 'ate')!;

    const index = FORAGE_ACTIONS.indexOf(hardy);
    const expected = (net: typeof eaterBefore, rate: number) => {
      const copy = structuredClone(net);
      train(copy, senses, index, own.reward / NETWORK_VALUE_SCALE, rate);
      return copy;
    };
    expect(eater.learning.network).toEqual(expected(eaterBefore, NETWORK_LEARNING_RATE * eater.traits.intelligence));
    expect(near.learning.network).toEqual(
      expected(nearBefore, NETWORK_SOCIAL_LEARNING_RATE * near.traits.intelligence),
    );
    expect(own.after).toBeCloseTo(networkValues(eater.learning, senses)[hardy], 10);
    expect(Math.abs(own.after - own.reward)).toBeLessThan(Math.abs(own.before - own.reward));
  });

  it('runs identically after a save and load, network included', () => {
    const world = createWorld('alpha');
    for (let t = 0; t < 3 * TICKS_PER_DAY; t++) step(world);
    const saved = structuredClone(world);
    for (let t = 0; t < 3 * TICKS_PER_DAY; t++) {
      step(world);
      step(saved);
    }
    expect(saved).toEqual(world);
    expect(world.villagers.some((v) => v.learning.network.b2.some((b) => b !== 0))).toBe(true);
  });
});
