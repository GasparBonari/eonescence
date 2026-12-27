import { describe, expect, it } from 'vitest';
import { WALK_PER_TICK } from './activity';
import { CLOSEST_KEPT, TICKS_PER_DAY, TIES_KEPT } from './constants';
import { cellX, cellZ } from './grid';
import { catchIllness, giveHerbs, holdHerbs } from './illness';
import { step } from './step';
import { closest, experience, worthSoFar } from './ties';
import { EXPERIENCES, HERBS, type FoodPatch, type Tie, type Villager, type World } from './types';
import { decide, perceive, resolveClaims, startForaging, tellNeighbours } from './villager';
import { createWorld } from './world';

/** Two people beside each other who know of no food, and everyone else gone. */
function pair(): { world: World; a: Villager; b: Villager } {
  const world = createWorld('riverbend', { company: false });
  const [a, b] = world.villagers as [Villager, Villager];
  world.villagers = [a, b];
  Object.assign(b, { x: a.x + 1, z: a.z });
  a.memory = b.memory = [];
  a.mind.beliefs.hungerPerTick = { mean: 0.5, count: 9 };
  return { world, a, b };
}
/** A bush with food that neither of them can see from where they stand. */
function farBush(world: World, v: Villager, portions = 5): FoodPatch {
  const bush = world.patches.find((p) => {
    const task = { ...v, memory: [{ patchId: p.id, portionsSeen: 1, tickSeen: 0 }] } as Villager;
    perceive(world, task);
    return p.kind === 'amber' && p.active && task.memory.length === 1 && task.memory[0]!.tickSeen === 0;
  })!;
  bush.portions = portions;
  return bush;
}
/** B has just seen that bush, and A asks where there is food and goes. */
function goesByWord(portions = 5) {
  const { world, a, b } = pair();
  world.tick = 100;
  const bush = farBush(world, a, portions);
  b.memory = [{ patchId: bush.id, portionsSeen: 5, tickSeen: 99 }];
  a.hunger = 90;
  tellNeighbours(world, b);
  a.mind.current = 'eat';
  startForaging(world, a);
  if (a.task.kind !== 'forage') throw new Error('it went looking elsewhere');
  return { world, a, b, bush, walk: a.path.length };
}
/** It has walked all the way. */
function arrive(world: World, v: Villager): void {
  v.pathIndex = v.path.length;
  resolveClaims(world);
}
const tieOf = (v: Villager, other: Villager) => v.mind.beliefs.ties.find((t) => t.id === other.id);
const fact = (mean: number, count = 1) => ({ mean, count });

describe('what others turn out to be worth', () => {
  it('counts the illness somebody’s herbs took away, nothing for herbs that do nothing, and not its own', () => {
    const { world, a, b } = pair();
    catchIllness(world, a, 50, 'food');
    const useless = HERBS.find((h) => h !== world.herbs.heals)!;
    holdHerbs(b, [useless]);
    giveHerbs(world, b, a);
    expect(tieOf(a, b)).toEqual({ id: b.id, herbs: fact(0) });
    const ill = a.sick!.level;
    holdHerbs(b, [world.herbs.heals]);
    giveHerbs(world, b, a);
    expect(worthSoFar(tieOf(a, b)!)).toBeCloseTo(ill - a.sick!.level);
    expect(tieOf(a, b)!.herbs!.count).toBe(2);
    holdHerbs(a, [world.herbs.heals]);
    giveHerbs(world, a, a);
    expect(a.mind.beliefs.ties.map((t) => t.id)).toEqual([b.id]);
    // Whoever gave them has had nothing from it.
    expect(b.mind.beliefs.ties).toEqual([]);
  });

  it('counts what it eats where somebody said there was food, every helping of it', () => {
    const { world, a, b } = goesByWord();
    const hungry = a.hunger;
    arrive(world, a);
    expect(tieOf(a, b)).toEqual({ id: b.id, fed: fact(hungry - a.hunger) });
    a.task = { ...a.task, kind: 'forage', secondHelping: true } as Villager['task'];
    expect(a.task).toMatchObject({ by: b.id });
    resolveClaims(world);
    expect(tieOf(a, b)!.fed!.count).toBe(2);
    expect(worthSoFar(tieOf(a, b)!)).toBeCloseTo(hungry - a.hunger);
  });

  it('holds a walk for nothing against whoever sent it there, by how much hungrier it made it', () => {
    const { world, a, b, walk } = goesByWord(0);
    arrive(world, a);
    expect(tieOf(a, b)).toEqual({ id: b.id, misled: fact(expect.closeTo((-0.5 * walk) / WALK_PER_TICK) as number) });
  });

  it('counts the rest of the walk that hearing of an empty bush spares it, and the walk so far against the first', () => {
    const { world, a, b, bush, walk } = goesByWord(0);
    const c = createWorld('riverbend').villagers[2]!;
    Object.assign(c, { x: a.x, z: a.z + 1, memory: [{ patchId: bush.id, portionsSeen: 0, tickSeen: 100 }] });
    world.villagers.push(c);
    a.pathIndex = 2;
    tellNeighbours(world, c);
    expect(tieOf(a, c)).toEqual({
      id: c.id,
      spared: fact(expect.closeTo((0.5 * (walk - 2)) / WALK_PER_TICK) as number),
    });
    decide(world, a);
    expect(tieOf(a, b)).toEqual({ id: b.id, misled: fact(expect.closeTo((-0.5 * 2) / WALK_PER_TICK) as number) });
  });

  it('owes nobody for food it has seen for itself', () => {
    const { world, a, bush } = goesByWord();
    expect(a.memory[0]).toMatchObject({ patchId: bush.id, by: expect.any(Number) as number });
    Object.assign(a, { x: cellX(bush.cell), z: cellZ(bush.cell) });
    perceive(world, a);
    expect(a.memory.find((m) => m.patchId === bush.id)).not.toHaveProperty('by');
    startForaging(world, a);
    expect(a.task).not.toHaveProperty('by');
  });
});

describe('the people it keeps in mind', () => {
  const company = (id: number, mean: number, count = 1): Tie => ({ id, company: fact(mean, count) });

  it('are so many, and whoever made least difference to it is let go', () => {
    const { a } = pair();
    const beliefs = a.mind.beliefs;
    beliefs.company.anyone = fact(10, 20);
    beliefs.ties = Array.from({ length: TIES_KEPT }, (_, i) => company(100 + i, i % 2 ? 30 : -10));
    // Two are company like anyone's, but one has been a great help. Of a third it has only had a glimpse.
    beliefs.ties[4] = company(104, 10.5);
    beliefs.ties[6] = { ...company(106, 10.5), herbs: fact(30, 3) };
    beliefs.ties[8] = company(108, -20, 0.05);
    const forgets = (id: number) => {
      const before = beliefs.ties.map((t) => t.id);
      experience(a, id, 'spared', 25);
      expect(beliefs.ties).toHaveLength(TIES_KEPT);
      expect(beliefs.ties.at(-1)).toEqual({ id, spared: fact(25) });
      return before.filter((was) => !beliefs.ties.some((t) => t.id === was));
    };
    expect([forgets(7), forgets(8)]).toEqual([[104], [108]]);
  });

  it('are named by all that came of knowing them: the best few, and none who cost it more than they gave', () => {
    const { a } = pair();
    a.mind.beliefs.ties = [
      company(1, 12, 4),
      company(2, -5, 9),
      { id: 3, herbs: fact(20, 3) },
      { ...company(4, -10, 3), fed: fact(35, 4), misled: fact(-6) },
      { id: 5, misled: fact(-8, 2), spared: fact(4) },
      company(6, 5),
    ];
    expect(closest(a).map((t) => t.id)).toEqual([4, 3, 1]);
    expect(closest(a)).toHaveLength(CLOSEST_KEPT);
    expect(worthSoFar(a.mind.beliefs.ties[3]!)).toBe(104);
  });

  it('come in a village from something that happened, every one of them', () => {
    const world = createWorld('riverbend');
    for (let i = 0; i < 20 * TICKS_PER_DAY; i++) step(world);
    const ties = world.villagers.flatMap((v) => v.mind.beliefs.ties.map((tie) => ({ v, tie })));
    const seen = new Set(ties.flatMap(({ tie }) => EXPERIENCES.filter((kind) => tie[kind])));
    expect([...seen].sort()).toEqual([...EXPERIENCES].sort());
    for (const { v, tie } of ties) {
      expect(tie.id).not.toBe(v.id);
      const facts = EXPERIENCES.flatMap((kind) => tie[kind] ?? []);
      expect(facts.length).toBeGreaterThan(0);
      expect(facts.every((f) => f.count > 0 && !f.told)).toBe(true);
    }
    expect(Math.max(...world.villagers.map((v) => v.mind.beliefs.ties.length))).toBe(TIES_KEPT);
  });
});
