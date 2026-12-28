import { describe, expect, it } from 'vitest';
import { HAIR_DARKEST_FIRST, MUTATION_CHANCE, TALENT_MAX, TALENT_MIN, TRAIT_MAX, TRAIT_MIN } from './constants';
import { GENE_KEYS, inherit, middle, settlerRange, shownBy } from './genes';
import { varietyByChance } from './kinship';
import { deriveRng, nextInt } from './rng';
import { JOBS, SILENT_GENES, TRAIT_KEYS, type GeneKey, type Genes, type Villager } from './types';
import { addNewborn, createWorld } from './world';

const square = (x: number) => x * x;
const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
function together(xs: readonly number[], ys: readonly number[]) {
  const [mx, my] = [mean(xs), mean(ys)];
  const sum = (of: (i: number) => number) => xs.reduce((s, _, i) => s + of(i), 0);
  const [xx, yy] = [sum((i) => square(xs[i]! - mx)), sum((i) => square(ys[i]! - my))];
  const xy = sum((i) => (xs[i]! - mx) * (ys[i]! - my));
  return { slope: xy / xx, correlation: xy / Math.sqrt(xx * yy) };
}
/** Settlers from many villages, who aren't related. */
const settlers = (villages: number) =>
  Array.from({ length: villages }, (_, i) => createWorld(`genes-test-${i}`).villagers).flat();
/** A gene's middle in units of its range, so that all kinds can be looked at together. */
const level = (genes: Genes, key: GeneKey) => {
  const [min, max] = settlerRange(key);
  return (middle(genes[key]) - min) / (max - min);
};

describe('genes', () => {
  it('stand behind what the settlers are like, and differ as much within one as between two', () => {
    const people = settlers(20);
    for (const v of people) {
      for (const key of TRAIT_KEYS) expect(middle(v.genes[key])).toBeCloseTo(v.traits[key]);
      for (const job of JOBS) expect(middle(v.genes[job])).toBeCloseTo(v.talents[job]);
      expect(shownBy(v.genes).hair).toBe(v.hair);
    }
    for (const key of GENE_KEYS) {
      const pairs = people.map((v) => v.genes[key]);
      expect(
        Math.abs(
          together(
            pairs.map((p) => p[0]),
            pairs.map((p) => p[1]),
          ).correlation,
        ),
        key,
      ).toBeLessThan(0.08);
    }
  });

  it('make children resemble their parents, brothers and sisters each other, and nobody a stranger', () => {
    const people = settlers(60);
    const families = Array.from({ length: people.length / 2 }, (_, i) => {
      const [a, b] = [people[2 * i]!, people[2 * i + 1]!];
      const [one, two] = [1, 2].map((n) => inherit(`family-${i}`, n, a.genes, b.genes)) as [Genes, Genes];
      return { a: a.genes, b: b.genes, one, two };
    });
    const levels = (of: (f: (typeof families)[number], key: GeneKey) => number) =>
      GENE_KEYS.flatMap((key) => families.map((f) => of(f, key)));
    const child = levels((f, key) => level(f.one, key));
    const parent = levels((f, key) => level(f.a, key));
    const both = levels((f, key) => (level(f.a, key) + level(f.b, key)) / 2);
    const sibling = levels((f, key) => level(f.two, key));
    const stranger = [...parent.slice(1), parent[0]!];
    expect(together(both, child).slope).toBeCloseTo(1 - MUTATION_CHANCE, 1);
    expect(Math.abs(together(both, child).slope - (1 - MUTATION_CHANCE))).toBeLessThan(0.03);
    expect(Math.abs(together(parent, child).correlation - 0.5)).toBeLessThan(0.04);
    expect(Math.abs(together(sibling, child).correlation - 0.5)).toBeLessThan(0.04);
    expect(Math.abs(together(stranger, child).correlation)).toBeLessThan(0.04);
  });

  it('are the parents’ own, one from each, but for one in a hundred that is new', () => {
    const [a, b] = settlers(1) as [Villager, Villager, ...Villager[]];
    let changed = 0;
    let first = 0;
    const children = 2000;
    for (let id = 0; id < children; id++) {
      const genes = inherit('riverbend', id, a.genes, b.genes);
      for (const key of GENE_KEYS) {
        const [x, y] = genes[key];
        changed += Number(!a.genes[key].includes(x)) + Number(!b.genes[key].includes(y));
        first += Number(x === a.genes[key][0]);
        const [min, max] = settlerRange(key);
        const spare = (max - min) / 2;
        for (const gene of genes[key]) expect(gene >= min - spare && gene <= max + spare).toBe(true);
      }
    }
    const passedOn = children * GENE_KEYS.length;
    expect(changed / (2 * passedOn)).toBeCloseTo(MUTATION_CHANCE, 2);
    expect(first / passedOn).toBeCloseTo(0.5, 1);
  });

  it('show within what anyone can have, and of two colours of hair the darker one', () => {
    const { genes } = createWorld('riverbend').villagers[0]!;
    const [darkest, light, lightest] = [HAIR_DARKEST_FIRST[0]!, HAIR_DARKEST_FIRST[3]!, HAIR_DARKEST_FIRST[4]!];
    const extreme = shownBy({
      ...genes,
      strength: [1.7, 1.8],
      stamina: [0.3, 0.2],
      building: [2.5, 2.4],
      healing: [-0.6, 0.1],
      hair: [light, darkest],
    });
    expect([extreme.traits.strength, extreme.traits.stamina]).toEqual([TRAIT_MAX, TRAIT_MIN]);
    expect([extreme.talents.building, extreme.talents.healing]).toEqual([TALENT_MAX, TALENT_MIN]);
    expect(extreme.hair).toBe(darkest);
    expect(shownBy({ ...genes, hair: [lightest, light] }).hair).toBe(light);
    // So two dark-haired parents can have a fair child.
    const dark = { ...genes, hair: [darkest, lightest] } as Genes;
    const colours = new Set(Array.from({ length: 60 }, (_, id) => shownBy(inherit('riverbend', id, dark, dark)).hair));
    expect(colours).toContain(lightest);
  });
});

describe('a child', () => {
  it('takes traits, talents and hair from its parents, and nothing they have learned', () => {
    const born = (teach: boolean) => {
      const world = createWorld('riverbend');
      const [a, b] = [world.villagers[3]!, world.villagers[8]!];
      if (teach)
        for (const v of [a, b]) {
          v.mind.beliefs.harm.cold.tent = { mean: 40, count: 9 };
          v.skills.building = { level: 0.9, loads: 80 };
          v.learning.network.b2.fill(3);
          v.memory = [{ patchId: 0, portionsSeen: 3, tickSeen: 0 }];
        }
      return { a, b, child: addNewborn(world, [a, b]) };
    };
    const { a, b, child } = born(false);
    expect(child.genes).toEqual(inherit('riverbend', child.id, a.genes, b.genes));
    const { traits, talents, hair } = shownBy(child.genes);
    expect(child).toMatchObject({ traits, talents, hair });
    expect(born(true).child).toEqual(child);
  });

  it('is as good as the next at every job where everyone is, for headless comparison', () => {
    const world = createWorld('riverbend', { sameTalents: true });
    const child = addNewborn(world, [world.villagers[0]!, world.villagers[1]!]);
    expect(JOBS.map((job) => child.talents[job])).toEqual(JOBS.map(() => 1));
  });
});

describe('variety', () => {
  it('is what chance leaves by who is related to whom', () => {
    const kept = 1 - MUTATION_CHANCE;
    expect(varietyByChance([null, null, null], [0, 1, 2])).toBeCloseTo(1);
    // Two children of the same two: of the 6 pairs of genes, 2 are from the same parent, and half of those the same one.
    expect(varietyByChance([null, null, [0, 1], [0, 1]], [2, 3])).toBeCloseTo(1 - (kept * kept) / 6);
    // The child of brother and sister: its two genes are the same one in a quarter of all cases.
    expect(varietyByChance([null, null, [0, 1], [0, 1], [2, 3]], [4])).toBeCloseTo(1 - square(square(kept)) / 4);
  });

  it('isn’t lost over 30 generations beyond that', () => {
    const [people, generations, villages] = [40, 30, 24];
    const all = settlers(villages);
    const spread = { working: [] as number[], silent: [] as number[] };
    const chance: number[] = [];
    for (let village = 0; village < villages; village++) {
      const rng = deriveRng('variety', `${village}`);
      const genes = all.slice(50 * village, 50 * village + people).map((v) => v.genes);
      const parents: ([number, number] | null)[] = genes.map(() => null);
      for (let g = 1; g <= generations; g++)
        for (let k = 0; k < people; k++) {
          const a = nextInt(rng, people);
          const b = (a + 1 + nextInt(rng, people - 1)) % people;
          const [first, second] = [a, b].map((i) => (g - 1) * people + i) as [number, number];
          parents.push([first, second]);
          genes.push(inherit(`variety-${village}`, genes.length, genes[first]!, genes[second]!));
        }
      const last = Array.from({ length: people }, (_, i) => generations * people + i);
      chance.push(varietyByChance(parents, last));
      for (const key of GENE_KEYS) {
        const [min, max] = settlerRange(key);
        const copies = last.flatMap((id) => genes[id]![key]);
        const m = mean(copies);
        const variance = copies.reduce((s, x) => s + square(x - m), 0) / (copies.length - 1);
        const kind = (SILENT_GENES as readonly string[]).includes(key) ? 'silent' : 'working';
        spread[kind].push(variance / (square(max - min) / 6));
      }
    }
    expect(mean(chance)).toBeGreaterThan(0.6);
    expect(mean(chance)).toBeLessThan(0.9);
    expect(Math.abs(mean(spread.working) - mean(chance))).toBeLessThan(0.06);
    expect(Math.abs(mean(spread.silent) - mean(chance))).toBeLessThan(0.06);
  });
});
