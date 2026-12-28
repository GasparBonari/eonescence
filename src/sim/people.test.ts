import { beforeAll, describe, expect, it } from 'vitest';
import {
  applyCommand,
  createWorld,
  everyDeath,
  everyone,
  headcount,
  lifeOfAncestor,
  mainWork,
  MAX_CREATED_VILLAGERS,
  step,
  TICKS_PER_DAY,
  villagerById,
  type Villager,
  type World,
} from '.';
import { runDays } from './experiments';
import { pack, unpack } from './pack';

const AVERAGE = { curiosity: 1, stamina: 1, sociability: 1, restfulness: 1, strength: 1, intelligence: 1 };
const add = (world: World, name: string) => applyCommand(world, { type: 'addVillager', name, traits: AVERAGE });

describe('data written down short', () => {
  it('reads back as it was, with numbers to two decimals', () => {
    const shapes: string[] = [];
    const life = {
      diary: [
        { tick: 12, kind: 'arrived' },
        { tick: 345, kind: 'ate', food: 'amber', illness: 1.23456, stored: false },
        { tick: 346, kind: 'ate', food: 'amber', illness: 0, stored: true },
      ],
      nobody: null,
      nothing: [],
      told: undefined,
    };
    const text = pack(life, shapes);
    expect(unpack(text, shapes)).toEqual({
      diary: [life.diary[0], { ...life.diary[1], illness: 1.23 }, life.diary[2]],
      nobody: null,
      nothing: [],
    });
    // Two of the same kind of entry share one shape, and nothing is written twice.
    expect(shapes).toHaveLength(3);
    expect(pack(life, shapes)).toBe(text);
    expect(shapes).toHaveLength(3);
  });
});

describe('the living and the dead', () => {
  let world: World;
  /** Everyone as they were at the start: the engine changes them in place, so these are whole after death too. */
  let settlers: Villager[];
  beforeAll(() => {
    world = createWorld('riverbend');
    settlers = [...world.villagers];
    for (let i = 0; i < 40 * TICKS_PER_DAY; i++) step(world);
  }, 30_000);

  it('keeps the buried apart, and nobody is lost', () => {
    const buried = settlers.filter((v) => v.diary.at(-1)?.kind === 'wasBuried').map((v) => v.id);
    expect(buried.length).toBeGreaterThan(1);
    expect(world.ancestors.map((a) => a.id).sort()).toEqual(buried.sort());
    expect(everyDeath(world).filter((d) => d.grave)).toEqual(world.ancestors.map((a) => a.death));
    expect(world.deaths.some((d) => d.grave)).toBe(false);
    // Whoever was born since comes after them.
    const first = everyone(world).slice(0, settlers.length);
    expect(first.map((p) => [p.id, p.name])).toEqual(settlers.map((v) => [v.id, v.name]));
    for (const v of settlers) expect(villagerById(world, v.id)).toBe(buried.includes(v.id) ? undefined : v);
  });

  it('writes down who someone was and what its life came to', () => {
    const near = (x: unknown) =>
      JSON.parse(JSON.stringify(x), (_, y) => (typeof y === 'number' ? (expect.closeTo(y, 1) as unknown) : y));
    for (const a of world.ancestors) {
      const v = settlers[a.id]!;
      const life = lifeOfAncestor(world, a);
      expect([a.name, a.traits, a.clothing, a.hair]).toEqual([v.name, v.traits, v.clothing, v.hair]);
      expect(life.diary).toEqual(near(v.diary));
      expect(life.diary[0]).toEqual({ tick: 0, kind: 'arrived' });
      expect(life.diary.at(-1)!.kind).toBe('wasBuried');
      expect(life.events).toEqual(near(v.events.slice(-5)));
      expect(life.timeSpent).toEqual(v.timeSpent);
      expect(life.mainWork).toEqual(near(mainWork(v)));
      expect(life.learning.eaten).toEqual(v.learning.eaten);
    }
  });

  it('takes under 2 KB for each of them, its death included', () => {
    for (const a of world.ancestors) expect(JSON.stringify(a).length).toBeLessThan(2000);
  });

  it('leaves the reports counting only new choices once people have been buried', () => {
    const w = structuredClone(world);
    const ticks: number[] = [];
    runDays(w, 2, (choice) => ticks.push(choice.tick));
    expect(ticks.length).toBeGreaterThan(0);
    expect(Math.min(...ticks)).toBeGreaterThanOrEqual(world.tick);
  });

  it('gives nobody the number or the name of someone who has died', () => {
    const w = structuredClone(world);
    const [gone] = w.ancestors;
    const before = headcount(w);
    expect(add(w, gone!.name)).toEqual({ ok: false, problem: 'nameTaken' });
    expect(add(w, 'Ottilie')).toEqual({ ok: true });
    expect(w.villagers.at(-1)).toMatchObject({ id: before, name: 'Ottilie' });
    expect(headcount(w)).toBe(before + 1);
    // Those the player made count for good too.
    (w.ancestors as { created: boolean }[]).forEach((a) => (a.created = true));
    const made = everyone(w).filter((p) => p.created).length;
    for (let k = made; k < MAX_CREATED_VILLAGERS; k++) expect(add(w, `Newcomer ${k}`)).toEqual({ ok: true });
    expect(add(w, 'One more')).toEqual({ ok: false, problem: 'villagerLimit' });
  });
});
