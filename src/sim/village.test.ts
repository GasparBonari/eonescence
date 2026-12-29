import { describe, expect, it } from 'vitest';
import { bodyState, gravesNow, isSpreading } from './burial';
import {
  BODY_GONE_TICKS,
  COTTAGE_WOOD,
  FIRE_WOOD_CAPACITY,
  GRANARY_WOOD,
  RUIN_TICKS,
  TICKS_PER_DAY,
} from './constants';
import { foundVillage, openSites, settle } from './founding';
import { byTheFire, canLightFire, lightCampfire } from './fire';
import { liveTogether } from './families';
import { cellX, cellZ } from './grid';
import { addLogs, homeForNewcomer, homeOf, moveIn } from './homes';
import { reachableFrom } from './pathfinding';
import { step } from './step';
import { gather, strays, twoVillages } from './twoVillages';
import type { Villager, World } from './types';
import { isRuin, noteEmpty, sameVillage, villageNumber, villageOf } from './village';
import { die } from './villager';
import { createWorld } from './world';

const placeAt = (world: World, v: Villager, cell: number) =>
  Object.assign(v, { x: cellX(world.terrain, cell), z: cellZ(world.terrain, cell), path: [], pathIndex: 0 });
const peopleOf = (world: World, village: number) => world.villagers.filter((v) => villageNumber(world, v) === village);

describe('a village', () => {
  it('has a name, its places and everyone who lives there', () => {
    const world = createWorld('riverbend');
    expect(world.villages.map((v) => v.name)).toEqual(['Riverbend']);
    expect(world.villagers.every((v) => villageOf(world, v) === world.villages[0])).toBe(true);
  });
});

describe('two villages in one world', () => {
  it('each build, reap, fetch and bury for themselves, even with everybody in the same place', () => {
    const world = twoVillages('riverbend');
    const reachable = reachableFrom(world.terrain, world.villages[0]!.places.plaza);
    expect(reachable[world.villages[1]!.places.plaza]).toBe(1);
    expect([0, 1].map((n) => peopleOf(world, n).length)).toEqual([25, 25]);
    gather(world, 0);
    // Who works for whom is what counts here, so nobody can move away.
    world.terrain.wilds = [];
    const since = new Map<number, number[]>();
    for (let t = 0; t < 30 * TICKS_PER_DAY; t++) {
      step(world);
      expect(strays(world, since)).toEqual([]);
    }
    for (const { granary, campfire } of world.villages) {
      expect(granary.built).toBe(true);
      expect(campfire.brought).toBeGreaterThan(0);
    }
  });

  it('let anyone who is hungry eat from either granary, and count it where it was eaten', () => {
    const world = twoVillages('riverbend');
    const [here, there] = world.villages as [World['villages'][number], World['villages'][number]];
    Object.assign(here.granary, { built: true, wood: GRANARY_WOOD });
    const store = world.patches[here.granary.patchId]!;
    Object.assign(store, { active: true, portions: 10 });
    for (const p of world.patches) if (p !== store) p.active = false;
    const guest = peopleOf(world, 1)[0]!;
    placeAt(world, guest, here.places.granary!.door);
    Object.assign(guest, { hunger: 85, memory: [{ patchId: store.id, portionsSeen: 10, tickSeen: 0 }] });
    for (let t = 0; t < TICKS_PER_DAY && here.granary.eaten === 0; t++) step(world);
    expect([here.granary.eaten, there.granary.eaten]).toEqual([1, 0]);
    expect(guest.hunger).toBeLessThan(85);
  });

  it('keep their own homes: a finished cottage takes people of its village, and nobody looks for one elsewhere', () => {
    const world = twoVillages('riverbend');
    const [builder] = peopleOf(world, 1);
    Object.assign(world.villages[1]!.plots[0]!, {
      wood: COTTAGE_WOOD,
      built: true,
      builders: [{ id: builder!.id, logs: COTTAGE_WOOD }],
    });
    const moved = moveIn(world, 1, 0).map(({ villager }) => villager);
    expect(moved).toContain(builder);
    expect(moved.every((v) => villageNumber(world, v) === 1)).toBe(true);
    // A couple of two villages: neither moves in with the other.
    const [a, b] = [peopleOf(world, 0)[0]!, builder!];
    Object.assign(a, { partner: b.id });
    Object.assign(b, { partner: a.id });
    // Good friends, or they would part.
    a.mind.beliefs.ties = [{ id: b.id, company: { mean: 5, count: 50 } }];
    b.mind.beliefs.ties = [{ id: a.id, company: { mean: 5, count: 50 } }];
    liveTogether(world);
    expect([a.partner, sameVillage(world, a, b), villageNumber(world, a)]).toEqual([b.id, false, 0]);
  });

  it('are warmed by either fire, and light only their own', () => {
    const world = twoVillages('riverbend');
    const [here] = world.villages;
    here!.campfire.wood = FIRE_WOOD_CAPACITY;
    const [host, guest] = [peopleOf(world, 0)[0]!, peopleOf(world, 1)[0]!];
    for (const v of [host, guest]) placeAt(world, v, here!.places.campfire.spots[0]!);
    expect([host, guest].map((v) => canLightFire(world, v))).toEqual([true, false]);
    lightCampfire(world, here!);
    step(world);
    expect(byTheFire(world, guest)).toBe(true);
  });
});

describe('a village nobody lives in any more', () => {
  /** Everyone but two has gone to a new village by hand, and the old one has a cottage, a granary with grain and a grave. */
  function lastTwo() {
    const world = createWorld('riverbend');
    const n = foundVillage(world, [], openSites(world)[0]!)!;
    const [dead, a, b, ...others] = world.villagers as [Villager, Villager, Villager, ...Villager[]];
    die(world, dead);
    world.deaths[0]!.grave = { village: 0, plot: 3, by: a.id, tick: 0 };
    for (const v of others) settle(world, [v], n);
    const [old, young] = world.villages as [World['villages'][number], World['villages'][number]];
    const [plot] = old.plots;
    Object.assign(plot!, {
      wood: COTTAGE_WOOD,
      built: true,
      builtTick: 0,
      builders: [{ id: a.id, logs: COTTAGE_WOOD }],
    });
    moveIn(world, 0, 0);
    Object.assign(old.granary, { wood: GRANARY_WOOD, built: true, builtTick: 0 });
    Object.assign(world.patches[old.granary.patchId]!, { active: true, portions: 9 });
    step(world);
    return { world, a, b, old, young, plot: plot! };
  }
  /** As if nothing had happened in between. */
  const later = (world: World, ticks: number) => {
    world.tick += ticks;
    noteEmpty(world);
  };
  const told = (world: World) => world.chronicle.entries.filter((e) => e.kind === 'emptied');

  it('is empty once the last has died or left, and the chronicle tells who that was', () => {
    const { world, a, b, old, young } = lastTwo();
    expect([old.empty, young.empty]).toEqual([null, null]);
    settle(world, [a], 1);
    step(world);
    expect([old.empty, told(world)]).toEqual([null, []]);
    die(world, b, 'cold');
    step(world);
    expect(old.empty).toBe(world.tick - 1);
    const line = { kind: 'emptied', village: 'Riverbend' };
    expect(told(world)).toEqual([{ ...line, tick: old.empty, last: [{ id: b.id, cause: 'cold' }] }]);
    expect(world.chronicle.entries).toContainEqual(
      expect.objectContaining({ kind: 'moved', id: a.id, from: 'Riverbend', to: young.name, again: false }),
    );
    // Someone comes back, to the cottage that still stands, and leaves again.
    settle(world, [a], 0);
    step(world);
    expect([old.empty, homeOf(world, a)?.kind]).toEqual([null, 'cottage']);
    expect(world.chronicle.entries.at(-1)).toMatchObject({ kind: 'moved', to: 'Riverbend', again: true });
    settle(world, [a], 1);
    step(world);
    expect(told(world).at(-1)).toMatchObject({ last: [{ id: a.id, to: young.name }] });
  });

  it('falls into ruin after a year, keeps its graves, and can be built up again with what wood is left', () => {
    const { world, a, b, old, plot } = lastTwo();
    settle(world, [a, b], 1);
    step(world);
    world.tick = old.empty!;
    later(world, RUIN_TICKS - 1);
    expect([plot.built, old.granary.built]).toEqual([true, true]);
    later(world, 1);
    expect(plot).toMatchObject({ built: false, wood: COTTAGE_WOOD / 2, builders: [] });
    expect(old.granary).toMatchObject({ built: false, wood: GRANARY_WOOD / 2 });
    expect(world.patches[old.granary.patchId]).toMatchObject({ active: false, portions: 0 });
    // What was never built is no ruin.
    expect([plot, old.plots[1]!, old.granary].map(isRuin)).toEqual([true, false, true]);
    expect(gravesNow(world)[0]!.has(3)).toBe(true);
    settle(world, [a], 0);
    expect(homeOf(world, a)).toMatchObject({ village: 0, kind: 'tent', active: true });
    const homes = world.homes.length;
    expect(addLogs(world, a, 0, COTTAGE_WOOD / 2)).toBe(true);
    moveIn(world, 0, 0);
    expect(homeOf(world, a)).toMatchObject({ village: 0, kind: 'cottage', site: 0, active: true });
    expect([world.homes.length, isRuin(plot)]).toEqual([homes, false]);
  });

  it('is no home for someone the player adds, unless nobody is left anywhere', () => {
    const { world, a, b } = lastTwo();
    settle(world, [a, b], 1);
    step(world);
    const village = () => world.homes[homeForNewcomer(world)]!.village;
    expect(village()).toBe(1);
    for (const v of world.villagers) if (v.alive) die(world, v);
    step(world);
    // One was left a tick before the other.
    later(world, RUIN_TICKS - 2);
    for (let t = 0; t < 3; t++) later(world, 1);
    expect(world.homes.some((h) => h.active)).toBe(false);
    expect(world.homes[homeForNewcomer(world)]).toMatchObject({ kind: 'tent', active: true, condition: 1 });
  });

  it('is not made dangerous for good by those nobody buried', () => {
    const world = createWorld('riverbend');
    const [dead] = world.villagers as [Villager];
    // Nobody is left to bury anyone.
    for (const v of world.villagers) die(world, v);
    const [death] = world.deaths as [World['deaths'][number]];
    world.tick = BODY_GONE_TICKS - 1;
    step(world);
    expect([isSpreading(world, death), bodyState(world, death)]).toEqual([true, 'lying']);
    step(world);
    expect(bodyState(world, death)).toBe('gone');
    expect(death).toMatchObject({ grave: null, gone: { x: dead.x, z: dead.z } });
    expect([world.villagers, world.deaths, world.ancestors.length]).toEqual([[], [], 50]);
  });
});
