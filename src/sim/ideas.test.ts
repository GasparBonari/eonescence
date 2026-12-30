import { describe, expect, it } from 'vitest';
import {
  BABY_DAYS,
  createWorld,
  HERBS,
  IDEAS,
  isBaby,
  layToRest,
  step,
  TICKS_PER_DAY,
  treeOf,
  type DiaryEntry,
  type Idea,
  type World,
} from '.';
import { observe } from './activity';

/** A new village, with these lines in the diaries of its people, by number. */
function village(diaries: Record<number, (world: World) => DiaryEntry[]>): World {
  const world = createWorld('riverbend');
  world.tick = 100 * TICKS_PER_DAY;
  for (const [id, lines] of Object.entries(diaries)) world.villagers[Number(id)]!.diary.push(...lines(world));
  return world;
}
/** Who had it, when, how and from whom. */
const tree = (world: World, idea: Idea = 'herbs') =>
  treeOf(world, idea).knowers.map(({ id, tick, how, from }) => [id, tick, how, from]);

const found = (tick: number, patientId: number) => (w: World) => [
  { tick, kind: 'foundHerb' as const, herb: w.herbs.heals, patientId },
];
const took = (tick: number, healerId: number) => (w: World) => [
  { tick, kind: 'tookHerbs' as const, herb: w.herbs.heals, points: 9, healerId },
];
const saw = (tick: number, of: number) => (w: World) => [
  { tick, kind: 'foundOut' as const, topic: 'herbs' as const, value: 9, of, herb: w.herbs.heals },
];
const told =
  (tick: number, by: number, which = true) =>
  (w: World) => [
    {
      tick,
      kind: 'toldFact' as const,
      neighbourId: by,
      topic: 'herbs' as const,
      from: by,
      ...(which && { herb: w.herbs.heals }),
    },
  ];

describe('the family tree of an idea', () => {
  it('goes from whoever found the herb to those it treated, those who saw it, and those they told', () => {
    const world = village({
      9: found(50, 2),
      2: took(50, 9),
      4: saw(50, 9),
      1: told(60, 4),
      // Later it saw it for itself: that moves nobody.
      3: (w) => [...told(90, 1)(w), ...saw(95, 9)(w)],
      // Tried it without having heard of it.
      7: (w) => [{ tick: 80, kind: 'gaveHerbs', herb: w.herbs.heals, points: 9, patientId: 9 }],
    });
    expect(tree(world)).toEqual([
      [9, 50, 'found', null],
      [2, 50, 'given', 9],
      [4, 50, 'saw', 9],
      [1, 60, 'heard', 4],
      [7, 80, 'found', null],
      [3, 90, 'heard', 1],
    ]);
  });

  it('knows that people talk before they give herbs, and whose turn comes first', () => {
    const world = village({
      2: found(50, 2),
      // Told about other herbs, by somebody who only a moment later saw which one heals.
      6: (w) => [...told(60, 5, false)(w), ...told(70, 5)(w)],
      5: saw(60, 2),
      // Told, and passed on in the same tick, by whoever's turn is later.
      3: told(70, 6),
    });
    expect(tree(world).map(([id]) => id)).toEqual([2, 5, 6, 3]);
    expect(treeOf(world, 'herbs').unsureUntil).toBeNull();
  });

  it('in diaries from before they said which herb, goes by what the teller knew, and says until when', () => {
    const world = village({ 2: found(50, 2), 5: told(40, 2, false), 6: told(60, 2, false) });
    expect(tree(world)).toEqual([
      [2, 50, 'found', null],
      [6, 60, 'heard', 2],
    ]);
    expect(treeOf(world, 'herbs').unsureUntil).toBe(60);
  });

  it('leaves out what a baby lived through, and babies', () => {
    const baby = (tick: number) => ({ tick, kind: 'born' as const, parents: [1, 2] as [number, number] });
    const world = village({
      2: found(50, 2),
      5: (w) => [baby(0), ...took(60, 2)(w), { tick: 70, kind: 'setOut' }, ...told(80, 2)(w)],
      6: (w) => [baby(90), ...took(95, 2)(w)],
    });
    Object.assign(world.villagers[5]!, { born: -BABY_DAYS * TICKS_PER_DAY });
    Object.assign(world.villagers[6]!, { born: world.tick - TICKS_PER_DAY });
    expect(tree(world)).toEqual([
      [2, 50, 'found', null],
      [5, 80, 'heard', 2],
    ]);
  });

  it('adds whoever knows it though no line says so, after whoever told it', () => {
    const world = village({ 2: found(50, 2) });
    const relief = (id: number) => world.villagers[id]!.mind.beliefs.herbRelief;
    relief(4)[world.herbs.heals] = { mean: 9, count: 0.25, told: { by: 6, from: 2, seen: 1 } };
    relief(6)[world.herbs.heals] = { mean: 9, count: 0.25, told: { by: 2, from: 2, seen: 1 } };
    observe(relief(8)[world.herbs.heals], 9);
    observe(relief(3)[HERBS.find((h) => h !== world.herbs.heals)!], 0);
    expect(tree(world)).toEqual([
      [2, 50, 'found', null],
      [6, null, 'heard', 2],
      [4, null, 'heard', 6],
      [8, null, 'unknown', null],
    ]);
  });

  it('keeps the buried in their place, and says of the living whether they have seen it for themselves', () => {
    const world = village({ 9: found(50, 2), 2: told(55, 9), 4: told(60, 2) });
    const { heals } = world.herbs;
    observe(world.villagers[9]!.mind.beliefs.herbRelief[heals], 9);
    const belief = { mean: 9, count: 0.25, told: { by: 2, from: 9, seen: 1 } };
    world.villagers[4]!.mind.beliefs.herbRelief[heals] = belief;
    const before = tree(world);
    world.villagers[2]!.alive = false;
    const grave = { village: 0, plot: 0, by: 4, tick: 80 };
    const spread = { points: 0, caught: [] };
    world.deaths.push({ id: 2, tick: 70, cause: 'cold', region: 0, carrier: null, spread, grave });
    layToRest(world);
    expect(world.ancestors.map((a) => a.id)).toEqual([2]);
    expect(tree(world)).toEqual(before);
    expect(treeOf(world, 'herbs').knowers.map((k) => [k.id, k.now])).toEqual([
      [9, 'seen'],
      [2, 'dead'],
      [4, 'heard'],
    ]);
  });

  it('in a village that lived, has everyone who knows it once, and nobody before whom it had it from', () => {
    const world = createWorld('riverbend');
    for (let t = 0; t < 60 * TICKS_PER_DAY; t++) step(world);
    const facts = { herbs: world.herbs.heals, collapse: 'collapseTicks', starving: 'starvingPerDay' } as const;
    for (const idea of IDEAS) {
      const { knowers, unsureUntil } = treeOf(world, idea);
      const ids = knowers.map((k) => k.id);
      expect(unsureUntil).toBeNull();
      expect(new Set(ids).size).toBe(ids.length);
      const know = world.villagers.filter((v) => {
        const b = v.mind.beliefs;
        const fact = idea === 'herbs' ? b.herbRelief[facts.herbs] : b[facts[idea]];
        return v.alive && !isBaby(v, world.tick) && fact.count > 0;
      });
      expect(know.length).toBeGreaterThan(20);
      expect(knowers.flatMap((k) => (k.now === 'dead' ? [] : k.id)).sort((a, b) => a - b)).toEqual(
        know.map((v) => v.id),
      );
      knowers.forEach((k, i) => {
        expect(k.tick).not.toBeNull();
        if (k.how === 'heard' || k.how === 'given') expect(ids.slice(0, i)).toContain(k.from);
      });
    }
  });
});
