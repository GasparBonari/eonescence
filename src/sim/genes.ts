/**
 * Genes (docs/BRIEF.md §3, what children take after). Everyone carries two of
 * each: for every trait, every hidden talent, hair, and some that do nothing.
 * Of traits and talents the middle of the two shows, of hair the darker one.
 *
 * A child gets one of each two from either parent, whole and by chance, so the
 * differences between people last: if parents' traits were averaged, they would
 * be half as large with every generation. Now and then a gene comes out new.
 *
 * Nothing anyone has learned is in here. Nobody knows of their genes, and no
 * choice reads them. The silent ones show how far chance alone changes a
 * village, which any claim that a trait is spreading has to be held against.
 */
import {
  GENERATED_TRAIT_MAX,
  GENERATED_TRAIT_MIN,
  HAIR_DARKEST_FIRST,
  MUTATION_CHANCE,
  TALENT_MAX,
  TALENT_MIN,
  TRAIT_MAX,
  TRAIT_MIN,
} from './constants';
import { deriveRng, nextFloat, nextInt, nextRange, type RngState } from './rng';
import {
  JOBS,
  SILENT_GENES,
  TRAIT_KEYS,
  type GeneKey,
  type GenePair,
  type Genes,
  type Job,
  type Person,
  type Traits,
} from './types';

export const GENE_KEYS: readonly GeneKey[] = [...TRAIT_KEYS, ...JOBS, ...SILENT_GENES];

/** What someone shows of its genes. */
export type Shown = Pick<Person, 'traits' | 'hair'> & { talents: Record<Job, number> };

/** Between what the settlers' traits and talents lie. A silent gene is like that of a trait. */
export function settlerRange(key: GeneKey): readonly [number, number] {
  return (JOBS as readonly string[]).includes(key)
    ? [TALENT_MIN, TALENT_MAX]
    : [GENERATED_TRAIT_MIN, GENERATED_TRAIT_MAX];
}

/**
 * Two genes with this value as their middle, as far from it as settlers' values
 * are from theirs. So a gene differs as much between two settlers as within
 * one, and their children differ as much from each other as they do.
 */
function around(rng: RngState, value: number, [min, max]: readonly [number, number]): GenePair {
  const apart = nextRange(rng, (min - max) / 2, (max - min) / 2);
  return [value + apart, value - apart];
}

/** Any settler's gene. */
function anyGene(rng: RngState, key: GeneKey): number {
  const range = settlerRange(key);
  return around(rng, nextRange(rng, ...range), range)[0];
}

const shade = (hair: number) => HAIR_DARKEST_FIRST.indexOf(hair);

/** Genes for someone who came from elsewhere, by what shows of them. Their own stream, so they change nothing else about a seed. */
export function genesBehind(seed: string, id: number, { traits, talents, hair }: Shown): Genes {
  const rng = deriveRng(seed, `genes/${id}`);
  const value = (key: GeneKey) =>
    ({ ...traits, ...talents })[key as keyof Traits | Job] ?? nextRange(rng, ...settlerRange(key));
  const genes = {} as Record<keyof Genes, GenePair>;
  for (const key of GENE_KEYS) genes[key] = around(rng, value(key), settlerRange(key));
  // The hidden one is as light or lighter.
  genes.hair = [hair, HAIR_DARKEST_FIRST[shade(hair) + nextInt(rng, HAIR_DARKEST_FIRST.length - shade(hair))]!];
  return genes;
}

/** A child's genes: one of each two from the first parent, and one from the second. */
export function inherit(seed: string, id: number, first: Genes, second: Genes): Genes {
  const rng = deriveRng(seed, `genes/${id}`);
  const from = (parent: Genes, key: keyof Genes) => {
    const passedOn = parent[key][nextInt(rng, 2)]!;
    if (nextFloat(rng) >= MUTATION_CHANCE) return passedOn;
    return key === 'hair' ? nextInt(rng, HAIR_DARKEST_FIRST.length) : anyGene(rng, key);
  };
  const genes = {} as Record<keyof Genes, GenePair>;
  for (const key of GENE_KEYS) genes[key] = [from(first, key), from(second, key)];
  genes.hair = [from(first, 'hair'), from(second, 'hair')];
  return genes;
}

export const middle = ([a, b]: GenePair): number => (a + b) / 2;

const within = (min: number, x: number, max: number) => Math.min(max, Math.max(min, x));

/** What shows of someone's genes. Traits and talents stay within what anyone can have. */
export function shownBy(genes: Genes): Shown {
  const [a, b] = genes.hair;
  return {
    traits: Object.fromEntries(
      TRAIT_KEYS.map((key) => [key, within(TRAIT_MIN, middle(genes[key]), TRAIT_MAX)]),
    ) as unknown as Traits,
    talents: Object.fromEntries(
      JOBS.map((job) => [job, within(TALENT_MIN, middle(genes[job]), TALENT_MAX)]),
    ) as Shown['talents'],
    hair: shade(a) <= shade(b) ? a : b,
  };
}
