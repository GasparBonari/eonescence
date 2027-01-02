import { describe, expect, it } from 'vitest';
import { AVERAGE } from './body';
import { beyondChance, changeOver, generationsOf, silentGenes } from './evolution';
import { middle } from './genes';
import { everyone } from './people';
import { deriveRng, nextInt } from './rng';
import { SILENT_GENES, TRAIT_KEYS, type Villager, type World } from './types';
import { addCreatedVillager, addNewborn, createWorld } from './world';

const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** Has so many children in each generation, each of two parents from `from` the generation before. */
function raise(world: World, generations: number, births: number, from = (last: Villager[]) => last): World {
  const rng = deriveRng(world.seed, 'evolution-test');
  let last = [...world.villagers];
  for (let g = 0; g < generations; g++) {
    const parents = from(last);
    last = Array.from({ length: births }, () => {
      const a = nextInt(rng, parents.length);
      const b = (a + 1 + nextInt(rng, parents.length - 1)) % parents.length;
      return addNewborn(world, [parents[a]!, parents[b]!]);
    });
  }
  return world;
}
const told = (world: World) => generationsOf(world.seed, everyone(world));

describe('traits over the generations', () => {
  it('have the averages people have, and the very genes that do nothing', () => {
    const world = raise(createWorld('riverbend'), 3, 20);
    const settlers = world.villagers.filter((v) => !v.parents);
    const generations = told(world);
    expect(generations.map(({ number, born }) => [number, born])).toEqual([
      [0, settlers.length],
      [1, 20],
      [2, 20],
      [3, 20],
    ]);
    const last = world.villagers.slice(-20);
    for (const key of TRAIT_KEYS) expect(generations[3]!.traits[key]).toBeCloseTo(mean(last.map((v) => v.traits[key])));
    const silent = silentGenes(world.seed, everyone(world));
    for (const v of world.villagers)
      SILENT_GENES.forEach((key, k) => expect(silent[v.id]![k]).toBeCloseTo(middle(v.genes[key])));
  });

  it('leave out a generation of which few have been born', () => {
    expect(told(raise(createWorld('riverbend'), 1, 9))).toHaveLength(1);
  });

  it('know how far chance goes: as far as genes that do nothing, handed down the same family tree', () => {
    const people = everyone(raise(createWorld('riverbend'), 6, 24));
    const valleys = Array.from({ length: 80 }, (_, i) => generationsOf(`chance-${i}`, people));
    for (const g of [1, 3, 6]) {
      const gone = valleys.flatMap((generations) => generations[g]!.silent.map((x) => x / generations[g]!.chance));
      expect(Math.abs(mean(gone))).toBeLessThan(0.12);
      expect(Math.sqrt(mean(gone.map((x) => x * x)))).toBeGreaterThan(0.9);
      expect(Math.sqrt(mean(gone.map((x) => x * x)))).toBeLessThan(1.1);
    }
  });

  it('say so if only the strongest have children, and of strength alone', () => {
    const strongest = (last: Villager[]) =>
      [...last].sort((a, b) => b.traits.strength - a.traits.strength).slice(0, last.length / 4);
    const last = told(raise(createWorld('riverbend'), 3, 100, strongest)).at(-1)!;
    expect(TRAIT_KEYS.flatMap((key) => beyondChance(last, key) ?? [])).toEqual(['up']);
    expect(beyondChance(last, 'strength')).toBe('up');
  });

  it('don’t count what the player brought', () => {
    const world = createWorld('riverbend');
    const strong = { ...AVERAGE, strength: 1.5 };
    for (const n of [1, 2, 3, 4, 5]) addCreatedVillager(world, `Strong ${n}`, strong);
    const theirs = (them: Villager[]) => them.filter((v) => v.created || v.parents);
    const last = told(raise(world, 3, 20, theirs)).at(-1)!;
    // Not 1.5, as nobody can show more than that, and some show less.
    expect(last.traits.strength).toBeGreaterThan(1.3);
    expect(TRAIT_KEYS.flatMap((key) => beyondChance(last, key) ?? [])).toEqual([]);
  });

  it('show over many valleys what one can’t: a small advantage, and nothing where there is none', () => {
    // Of every three children two are of the stronger half.
    const some = (last: Villager[]) => {
      const sorted = [...last].sort((a, b) => b.traits.strength - a.traits.strength);
      return [...sorted, ...sorted.slice(0, sorted.length / 2)];
    };
    const valleys = Array.from({ length: 12 }, (_, i) => told(raise(createWorld(`valley-${i}`), 4, 24, some)).at(-1)!);
    expect(valleys.filter((g) => beyondChance(g, 'strength')).length).toBeLessThan(6);
    const over = (gone: (g: (typeof valleys)[number]) => number) => {
      const { change, chance } = changeOver(valleys, gone);
      return change / chance;
    };
    expect(over((g) => g.traits.strength - g.expected.strength)).toBeGreaterThan(3.15);
    for (let k = 0; k < SILENT_GENES.length; k++) expect(Math.abs(over((g) => g.silent[k]!))).toBeLessThan(3.15);
  });
});
