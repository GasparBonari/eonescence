import { describe, expect, it } from 'vitest';
import { learnFromBodies, observe, planFor, validActivities } from './activity';
import { bodyState, deathOf, everyDeath, freePlot, isSpreading, nextBody, spreadFromBodies } from './burial';
import {
  BODY_ILLNESS_RADIUS,
  BODY_SAFE_TICKS,
  DIG_GRAVE_TICKS,
  ILLNESS_BANDS,
  ILLNESS_PER_BODY,
  TICKS_PER_DAY,
} from './constants';
import { cellAt, cellDistance, cellX, cellZ } from './grid';
import { headcount, personOf } from './people';
import { worldStats } from './stats';
import { step } from './step';
import { Region, type Ancestor, type Death, type Fact, type Villager, type World } from './types';
import { die, startWork } from './villager';
import { createWorld, type WorldOptions } from './world';

/** The same cost a point, however bad the illness. */
const costs = (f: Fact) => Array.from({ length: ILLNESS_BANDS }, () => ({ ...f }));

/** `count` well-fed villagers alone in the village, and one who has just died on the plaza. */
function mourners(count: number, options: WorldOptions = {}) {
  const world = createWorld('riverbend', options);
  const living = world.villagers.slice(0, count);
  const dead = world.villagers[count]!;
  for (const v of world.villagers) if (!living.includes(v) && v !== dead) v.alive = false;
  for (const v of living) {
    v.hunger = 5;
    v.energy = 100;
    v.task = { kind: 'idle', untilTick: 0 };
  }
  dead.x = cellX(world.terrain, world.villages[0]!.places.plaza);
  dead.z = cellZ(world.terrain, world.villages[0]!.places.plaza);
  die(world, dead);
  return { world, living, dead, death: deathOf(world, dead.id)! };
}

/** Sets a villager burying, and lets nothing else turn its head. */
function setBurying(world: World, v: Villager) {
  startWork(world, v, 'bury');
  v.mind.current = 'bury';
  v.nextDecisionTick = Infinity;
}

function stepUntil(world: World, done: () => boolean, ticks = 3 * TICKS_PER_DAY) {
  for (let t = 0; t < ticks && !done(); t++) step(world);
  expect(done()).toBe(true);
}

describe('a burial', () => {
  it('fetches the body, carries it to the graveyard and digs for half a day', () => {
    const { world, living, dead, death } = mourners(1);
    const v = living[0]!;
    const fell = [dead.x, dead.z];
    setBurying(world, v);
    expect(v.task).toMatchObject({ kind: 'fetchBody', bodyId: dead.id });

    stepUntil(world, () => v.carrying === 'body');
    expect([dead.x, dead.z]).toEqual(fell);
    expect(bodyState(world, death)).toBe('carried');

    setBurying(world, v);
    for (let t = 0; t < 10; t++) {
      step(world);
      expect([dead.x, dead.z]).toEqual([v.x, v.z]);
    }

    stepUntil(world, () => bodyState(world, death) === 'atGrave');
    const digging = world.tick;
    const plot = world.villages[0]!.places.graveyard.graves[0]!;
    expect([dead.x, dead.z]).toEqual([plot.x, plot.z]);

    stepUntil(world, () => death.grave !== null);
    expect(world.tick - digging).toBeGreaterThanOrEqual(DIG_GRAVE_TICKS - 1);
    expect(world.tick - digging).toBeLessThanOrEqual(DIG_GRAVE_TICKS + 1);
    expect(death).toMatchObject({ carrier: null, grave: { plot: 0, by: v.id } });
    expect(bodyState(world, death)).toBe('buried');
    expect([dead.x, dead.z]).toEqual([plot.x, plot.z]);
    expect(v.carrying).toBeNull();
    expect(v.events.at(-1)).toMatchObject({ kind: 'buried', bodyId: dead.id });
    expect(dead.events.at(-1)).toMatchObject({ kind: 'wasBuried', neighbourId: v.id });
    expect(validActivities(world, v)).not.toContain('bury');
  });

  it('left half done, leaves the body where they stand, for someone else to bury', () => {
    const { world, living, dead, death } = mourners(2);
    const [v, other] = living as [Villager, Villager];
    other.nextDecisionTick = Infinity;
    setBurying(world, v);
    stepUntil(world, () => v.carrying === 'body');
    expect(nextBody(world, other)).toBeNull();
    startWork(world, v, 'bury');
    for (let t = 0; t < 10; t++) step(world);

    // Too hungry to go on.
    v.hunger = 100;
    v.nextDecisionTick = 0;
    step(world);
    expect(v.carrying).toBeNull();
    expect(bodyState(world, death)).toBe('lying');
    expect(
      cellDistance(world.terrain, cellAt(world.terrain, dead.x, dead.z), cellAt(world.terrain, v.x, v.z)),
    ).toBeLessThanOrEqual(1.5);
    expect(nextBody(world, other)?.id).toBe(dead.id);
  });

  it('lays the body down when whoever carries it dies too', () => {
    const { world, living, death } = mourners(2);
    const [v, other] = living as [Villager, Villager];
    setBurying(world, v);
    stepUntil(world, () => v.carrying === 'body');
    die(world, v);
    expect(death.carrier).toBeNull();
    expect(everyDeath(world)).toHaveLength(2);
    expect(nextBody(world, other)).not.toBeNull();
  });

  it('gives two bodies two graves, and sends two villagers to different bodies', () => {
    const { world, living, death } = mourners(3);
    const [a, b, second] = living as [Villager, Villager, Villager];
    die(world, second);
    for (const v of [a, b]) setBurying(world, v);
    expect(a.task.kind === 'fetchBody' && b.task.kind === 'fetchBody' && a.task.bodyId !== b.task.bodyId).toBe(true);
    stepUntil(world, () => {
      for (const v of [a, b]) if (v.carrying === 'body' && v.task.kind !== 'bury') setBurying(world, v);
      return everyDeath(world).every((d) => d.grave);
    });
    expect(new Set(everyDeath(world).map((d) => d.grave!.plot)).size).toBe(2);
    expect(death.grave).not.toBeNull();
  });

  describe('once every grave is taken', () => {
    /** Fills the graveyard, each grave a day after the one before, from plot 5 on: so that one is the oldest. */
    function fillGraves(world: World, by: Villager): Ancestor[] {
      const { graves } = world.villages[0]!.places.graveyard;
      world.tick = 100 * TICKS_PER_DAY;
      return graves.map((_, k) => {
        const plot = (5 + k) % graves.length;
        const id = headcount(world);
        const grave = { village: 0, plot, by: by.id, tick: k * TICKS_PER_DAY };
        const spread = { points: 0, caught: [] };
        const death: Death = { id, tick: 0, cause: 'cold', region: Region.Village, carrier: null, grave, spread };
        const settler: Ancestor = { ...personOf(by), id, name: `Settler ${k}`, death, life: '' };
        world.ancestors.push(settler);
        return settler;
      });
    }

    it('digs up the oldest, whose record stays', () => {
      const { world, living, death } = mourners(1);
      const v = living[0]!;
      const settlers = fillGraves(world, v);
      const before = structuredClone(settlers);
      death.tick = world.tick;
      expect(worldStats(world).villages[0]!.graves).toHaveLength(settlers.length);
      expect(freePlot(world, v)?.plot).toBe(5);
      setBurying(world, v);
      stepUntil(world, () => {
        if (v.carrying === 'body' && v.task.kind !== 'bury') setBurying(world, v);
        return death.grave !== null;
      });
      expect(death.grave).toMatchObject({ plot: 5, by: v.id });
      expect(bodyState(world, death)).toBe('buried');
      expect(settlers.map((a) => bodyState(world, a.death))).toEqual(
        settlers.map((_, k) => (k === 0 ? 'madeRoom' : 'buried')),
      );
      expect(world.ancestors.slice(0, settlers.length)).toEqual(before);
      // The next oldest is next, and no grave counts twice.
      expect(freePlot(world, v)?.plot).toBe(6);
      const filled = worldStats(world).villages[0]!.graves.sort((a, b) => a.plot - b.plot);
      expect(filled.map((g) => g.plot)).toEqual(world.villages[0]!.places.graveyard.graves.map((_, k) => k));
    });

    it('gives two bodies two of the oldest', () => {
      const { world, living } = mourners(2);
      const [a, b] = living as [Villager, Villager];
      fillGraves(world, a);
      a.task = { kind: 'bury', plot: 5, destination: world.villages[0]!.places.plaza, untilTick: null };
      expect(freePlot(world, a)?.plot).toBe(5);
      expect(freePlot(world, b)?.plot).toBe(6);
    });
  });

  it('happens in a village left to itself, and goes on the same after a save', () => {
    const live = createWorld('riverbend');
    for (const v of live.villagers.slice(0, 6)) die(live, v);
    stepUntil(live, () => everyDeath(live).some((d) => d.carrier !== null), 20 * TICKS_PER_DAY);
    const restored = structuredClone(live);
    const buried = () => everyDeath(live).some((d) => d.grave);
    for (let t = 0; t < 30 * TICKS_PER_DAY && !buried(); t++) {
      step(live);
      step(restored);
    }
    expect(buried()).toBe(true);
    expect(restored).toEqual(live);
  });

  it('never happens in a headless comparison without it', () => {
    const world = createWorld('riverbend', { burial: false });
    for (const v of world.villagers.slice(0, 6)) die(world, v);
    for (let t = 0; t < 10 * TICKS_PER_DAY; t++) step(world);
    expect(everyDeath(world).some((d) => d.grave)).toBe(false);
    for (const v of world.villagers) expect(v.timeSpent.bury).toBe(0);
  });
});

describe('a body left unburied', () => {
  /** Who falls ill with everyone standing `cells` away from the body for `days` days, once it has begun. */
  function caughtAt(cells: number, options: WorldOptions = {}, days = 20) {
    const { world, living, dead, death } = mourners(5, options);
    world.tick = death.tick + BODY_SAFE_TICKS;
    for (const v of living) {
      v.x = dead.x + cells;
      v.z = dead.z;
    }
    for (let t = 0; t < days * TICKS_PER_DAY; t++, world.tick++) spreadFromBodies(world);
    return { world, living, dead, death, caught: living.filter((v) => v.sick) };
  }

  it('makes people near it ill after a day, and nobody further off', () => {
    const { world, death } = mourners(1);
    world.tick = death.tick + BODY_SAFE_TICKS - 1;
    expect(isSpreading(world, death)).toBe(false);
    const near = caughtAt(BODY_ILLNESS_RADIUS);
    expect(near.caught.length).toBeGreaterThan(0);
    for (const v of near.caught) {
      expect(v.sick).toMatchObject({ cause: 'body', worst: ILLNESS_PER_BODY });
      expect(v.events.at(-1)).toMatchObject({ kind: 'caughtFromBody', bodyId: near.dead.id });
    }
    expect(caughtAt(BODY_ILLNESS_RADIUS + 1).caught).toHaveLength(0);
    expect(caughtAt(0, { bodiesSpread: false }).caught).toHaveLength(0);
  });

  it('does no harm while it is carried or once it is buried', () => {
    const { world, living, death } = mourners(1);
    world.tick = death.tick + BODY_SAFE_TICKS;
    expect(isSpreading(world, death)).toBe(true);
    death.carrier = living[0]!.id;
    expect(isSpreading(world, death)).toBe(false);
    death.carrier = null;
    death.grave = { village: 0, plot: 0, by: living[0]!.id, tick: world.tick };
    expect(isSpreading(world, death)).toBe(false);
  });

  it('teaches those it made ill what it does, and that makes burying worth more', () => {
    const { world, living, caught } = caughtAt(1, {}, 1);
    const v = living[0]!;
    // A day has gone by, on the tick it is learned from.
    learnFromBodies(world);
    for (const x of caught) expect(x.mind.beliefs.bodyIllness.mean).toBe(ILLNESS_PER_BODY * caught.length);
    const worth = (points: number) => {
      v.mind.beliefs.bodyIllness = { mean: 0, count: 0 };
      observe(v.mind.beliefs.bodyIllness, points);
      v.mind.beliefs.illnessCost = costs({ mean: 0.5, count: 1 });
      return planFor(world, v, 'bury').later;
    };
    expect(worth(40)).toBeGreaterThan(worth(5));
  });

  it('is worth burying only to someone who knows what bodies do', () => {
    const { world, living } = mourners(1);
    const v = living[0]!;
    v.mind.beliefs.illnessCost = costs({ mean: 0.5, count: 5 });
    expect(planFor(world, v, 'bury').later).toBe(0);
    v.mind.beliefs.bodyIllness = { mean: 20, count: 1 };
    expect(planFor(world, v, 'bury').later).toBeGreaterThan(0);
  });

  it('is worth less the more days of walking it takes to bury', () => {
    const { world, living, dead } = mourners(1);
    const v = living[0]!;
    v.mind.beliefs.illnessCost = costs({ mean: 0.5, count: 5 });
    v.mind.beliefs.bodyIllness = { mean: 20, count: 1 };
    const worth = () => planFor(world, v, 'bury').later;
    const near = worth();
    dead.x = -dead.x;
    expect(worth()).toBeLessThan(near);
  });
});

describe('a death', () => {
  it('keeps where it happened when the body is moved', () => {
    const { death } = mourners(1);
    expect(death.region).not.toBe(Region.Graveyard);
  });
});
