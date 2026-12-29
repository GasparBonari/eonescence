import { describe, expect, it } from 'vitest';
import { COTTAGE_WOOD, FIRE_WOOD_CAPACITY, GRANARY_WOOD, TICKS_PER_DAY } from './constants';
import { byTheFire, canLightFire, lightCampfire } from './fire';
import { liveTogether } from './families';
import { cellX, cellZ } from './grid';
import { moveIn } from './homes';
import { reachableFrom } from './pathfinding';
import { step } from './step';
import { gather, strays, twoVillages } from './twoVillages';
import type { Villager, World } from './types';
import { sameVillage, villageNumber, villageOf } from './village';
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
