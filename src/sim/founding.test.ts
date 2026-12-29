import { describe, expect, it } from 'vitest';
import { learnFromSky } from './activity';
import { TICKS_PER_DAY } from './constants';
import { die } from './villager';
import { foundingsOf, foundVillage, openSites, settle } from './founding';
import { Cell, cellX, cellZ } from './grid';
import { bedsFree, moveTo } from './homes';
import { everyone, layToRest } from './people';
import { reachableFrom } from './pathfinding';
import { step } from './step';
import { foundByHand, strays } from './twoVillages';
import { Region, type Village, type Villager, type World } from './types';
import { villageNumber } from './village';
import { addCreatedVillager, createWorld } from './world';

const peopleOf = (world: World, village: number) =>
  world.villagers.filter((v) => v.alive && villageNumber(world, v) === village);
const placeAt = (world: World, v: Villager, cell: number) =>
  Object.assign(v, { x: cellX(world.terrain, cell), z: cellZ(world.terrain, cell) });

describe('founding a village', () => {
  it('marks out its plots in every open part of the land, where nothing is built and everything can be reached', () => {
    for (const seed of ['riverbend', 'alpha', 'beta', 'gamma']) {
      const world = createWorld(seed);
      const food = world.patches.filter((p) => p.active).map((p) => p.cell);
      for (const site of openSites(world)) {
        const n = foundVillage(world, [], site)!;
        const { places, plots, granary, fields } = world.villages[n]!;
        const { cells, regions } = world.terrain;
        expect(places, seed).toMatchObject({ plaza: site, mill: null, granary: null, fields: [], tents: [] });
        expect(places.plots.length, seed).toBeGreaterThanOrEqual(8);
        expect(places.graveyard.graves.length, seed).toBeGreaterThanOrEqual(40);
        expect(plots.some((p) => p.wood > 0 || p.built) || granary.built || fields.length > 0).toBe(false);
        expect(cells[places.campfire.cell]).toBe(Cell.Building);
        expect(cells.filter((c, k) => c === Cell.Grave && regions[k] !== Region.Graveyard)).toHaveLength(0);
        const reachable = reachableFrom(world.terrain, world.villages[0]!.places.plaza);
        const doors = places.plots.map((b) => b.door);
        for (const cell of [site, ...doors, ...places.campfire.spots, ...food]) expect(reachable[cell], seed).toBe(1);
      }
      expect(openSites(world)).toEqual([]);
      expect(new Set(world.villages.map((v) => v.name)).size).toBe(4);
    }
  });

  it('is refused where there is a village, elsewhere on the land, and while somebody stands where the fire goes', () => {
    const world = createWorld('riverbend');
    const [site] = openSites(world) as [number];
    const marked = structuredClone(world);
    foundVillage(marked, [], site);
    placeAt(world, world.villagers[0]!, marked.villages[1]!.places.campfire.cell);
    const before = structuredClone(world);
    for (const at of [site, site + 1, world.villages[0]!.places.plaza]) expect(foundVillage(world, [], at)).toBeNull();
    expect(world).toEqual(before);
  });

  it('gives every founder a bed in a tent there, and writes it down', () => {
    const world = createWorld('riverbend');
    const n = foundByHand(world, 9);
    const { name, places } = world.villages[n]!;
    const founders = peopleOf(world, n);
    expect(founders).toHaveLength(9);
    expect(places.tents.length).toBeGreaterThan(1);
    world.homes.forEach((h, k) => h.village === n && expect(bedsFree(world, k)).toBeGreaterThanOrEqual(0));
    for (const v of founders)
      expect(v.events.at(-1)).toEqual({
        tick: 0,
        kind: 'settled',
        village: name,
        founded: true,
        others: 8,
        from: 'Riverbend',
        again: false,
      });
    expect(world.chronicle.entries.at(-1)).toEqual({ tick: 0, kind: 'newVillage', name, people: 9 });
  });

  it('stays known: when, by whom and how many were on their way, also once a founder is buried', () => {
    const world = createWorld('riverbend');
    world.tick = 90;
    const [site, another, last] = openSites(world) as [number, number, number];
    const [a, b, c] = world.villagers.slice(10) as [Villager, Villager, Villager];
    foundVillage(world, [[b, a]], site, 3);
    // Whoever joins later didn't found it, and of one that nobody settled in no diary tells.
    settle(world, [c], 1);
    foundVillage(world, [], another);
    foundVillage(world, [[c]], last);
    const foundings = [
      { tick: 0, by: Array.from({ length: 50 }, (_, id) => id), coming: 0 },
      { tick: 90, by: [a.id, b.id], coming: 3 },
      null,
      { tick: 90, by: [c.id], coming: 0 },
    ];
    expect(foundingsOf(world)).toEqual(foundings);

    die(world, a, 'cold');
    world.deaths[0]!.grave = { village: 1, plot: 0, by: b.id, tick: 90 };
    layToRest(world);
    expect(world.ancestors.map((x) => x.id)).toEqual([a.id]);
    addCreatedVillager(world, 'Wren', a.traits);
    expect(everyone(world)).toHaveLength(51);
    expect(foundingsOf(world)).toEqual(foundings);
  });

  it('lets others join: they leave their work behind, take a free bed or a pitch that was left, or bring a tent', () => {
    const world = createWorld('riverbend');
    const n = foundVillage(world, [], openSites(world)[0]!)!;
    const tents = () => world.homes.filter((h) => h.village === n);
    const joiners = world.villagers.slice(0, 5);
    joiners[0]!.carrying = 'wood';
    for (const v of joiners) expect(settle(world, [v], n)).toBe(true);
    // Four beds to a tent.
    expect(tents()).toHaveLength(2);
    expect(joiners[0]).toMatchObject({ carrying: null });
    expect(joiners[0]!.events.at(-1)).toMatchObject({ kind: 'settled', founded: false });
    // The fifth goes back, its tent is taken down, and the next to come pitches one there.
    moveTo(world, [joiners[4]!], 0);
    expect(tents()[1]!.active).toBe(false);
    settle(world, [joiners[4]!], n);
    expect(tents()).toHaveLength(2);
    expect(tents()[1]).toMatchObject({ active: true, condition: 1 });
  });

  it('takes nobody’s measure of the old village along: neither its fire nor the work that was left there', () => {
    const world = createWorld('riverbend');
    const n = foundVillage(world, [], openSites(world)[0]!)!;
    const [v] = world.villagers as [Villager];
    const [here, there] = world.villages.map((o) => o.campfire) as [Village['campfire'], Village['campfire']];
    Object.assign(here, { burnt: 40 });
    learnFromSky({ ...world, sky: { ...world.sky, kind: 'cold' } }, 'clear');
    expect(v.mind.spell?.burnt).toBe(40);
    v.mind.left.farming.open = { tick: world.tick, about: null };
    // Two pieces burn here in a day before it goes, and three there in a day after.
    here.burnt += 2;
    v.mind.spell!.fire = 2 * TICKS_PER_DAY;
    settle(world, [v], n);
    there.burnt += 3;
    learnFromSky(world, 'cold');
    expect(v.mind.beliefs.firewoodPerDay.mean).toBeCloseTo(2.5);
    expect(v.mind.left.farming.open).toBeNull();
  });

  it('is lived in: its people work for it alone, and a copy of the world lives on in the same way', () => {
    const world = createWorld('riverbend');
    const n = foundByHand(world, 14);
    // Who works for whom is what counts here, so nobody can move away.
    world.terrain.wilds = [];
    const copy = structuredClone(world);
    const since = new Map<number, number[]>();
    for (let t = 0; t < 20 * TICKS_PER_DAY; t++) {
      step(world);
      step(copy);
      expect(strays(world, since)).toEqual([]);
    }
    expect(copy).toEqual(world);
    expect(world.villages[n]!.campfire.brought).toBeGreaterThan(0);
    expect(peopleOf(world, n).length).toBeGreaterThan(7);
  });
});
