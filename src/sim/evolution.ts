/**
 * How people's traits change from one generation to the next, and how far chance alone could have taken them. In a
 * small village any gene becomes more or less common by chance, so a trait says something only if it goes further.
 *
 * Who had children with whom says how likely two genes are copies of the same settler's (kinship.ts). From that follows
 * how far the average of a gene that does nothing would spread over many valleys with this same family tree. Nothing in
 * the engine reads any of it.
 */
import { GENERATION_SHOWN, MUTATION_CHANCE, NO_MORE_THAN_CHANCE } from './constants';
import { genesBehind, inherit, middle, settlerRange } from './genes';
import { kinship } from './kinship';
import { JOBS, SILENT_GENES, TRAIT_KEYS, type Genes, type Job, type Person, type Traits } from './types';

export interface Generation {
  /** 0 for the settlers. A child is one further than its parents on average, rounded. */
  number: number;
  born: number;
  /** The average of each trait among them. */
  traits: Traits;
  /** What it would be by chance, on average: that of the settlers, but for new genes and whoever the player added. */
  expected: Traits;
  /** How far each gene that does nothing is from what it would be by chance, on average. */
  silent: number[];
  /** How far chance alone takes an average from the expected one: a standard deviation. */
  chance: number;
}

const average = (xs: readonly number[]) => xs.reduce((sum, x) => sum + x, 0) / xs.length;
const [LEAST, MOST] = settlerRange('strength');
/** What a new gene is on average. */
const USUAL = (LEAST + MOST) / 2;
/** How much one gene differs from the next: twice as much as people do, who show the middle of two (genes.ts). */
const GENE_VARIANCE = (2 * (MOST - LEAST) * (MOST - LEAST)) / 12;

/** The genes that do nothing of everyone there has ever been, by id. The buried don't keep theirs, but they follow from the seed. */
export function silentGenes(seed: string, people: readonly Person[]): number[][] {
  // Talents have no part in how the others are drawn.
  const talents = Object.fromEntries(JOBS.map((job) => [job, 1])) as Record<Job, number>;
  const genes: Genes[] = [];
  for (const p of people)
    genes.push(
      p.parents
        ? inherit(seed, p.id, genes[p.parents[0]]!, genes[p.parents[1]]!)
        : genesBehind(seed, p.id, { traits: p.traits, hair: p.hair, talents }),
    );
  return genes.map((own) => SILENT_GENES.map((key) => middle(own[key])));
}

/** The generations of which enough have been born, from everyone there has ever been, in id order. */
export function generationsOf(seed: string, people: readonly Person[]): Generation[] {
  const settlers = people.filter((p) => !p.parents && !p.created);
  /** Follows a figure down the family tree, from what each gives who came from elsewhere. */
  const handedDown = (from: (p: Person) => number, fresh: number, kept = 1) => {
    const all: number[] = [];
    for (const p of people)
      all.push(p.parents ? kept * average(p.parents.map((id) => all[id]!)) + (1 - kept) * fresh : from(p));
    return all;
  };
  const number = people.map(() => 0);
  const groups: Person[][] = [settlers];
  for (const p of people) {
    if (!p.parents) continue;
    number[p.id] = 1 + average(p.parents.map((id) => number[id]!));
    (groups[Math.round(number[p.id]!)] ??= []).push(p);
  }
  const kept = 1 - MUTATION_CHANCE;
  /**
   * What each person would have of something by chance, on average.
   * shortcut: nobody shows less than 0.5 or more than 1.5, so children of people at the very ends are 0.07 nearer to 1
   * than this. Count it in once players add dozens of such people.
   */
  const expect = (of: (p: Person) => number) => {
    const usual = average(settlers.map(of));
    return handedDown((p) => (p.created ? of(p) : usual), USUAL, kept);
  };
  const silent = silentGenes(seed, people);
  const silentExpected = SILENT_GENES.map((_, k) => expect((p) => silent[p.id]![k]!));
  const expected = TRAIT_KEYS.map((key) => [key, expect((p) => p.traits[key])] as const);
  /** The share of someone's genes that are copies of settlers'. */
  const settled = handedDown((p) => Number(!p.created), 0, kept);
  const same = kinship(people.map((p) => p.parents));

  return groups.flatMap((its, g): Generation[] => {
    if (its.length < GENERATION_SHOWN) return [];
    const mean = (of: (p: Person) => number) => average(its.map(of));
    const from = mean((p) => settled[p.id]!);
    // What they have in common with each other, less what they have in common with the settlers they are compared with.
    const copies = mean((p) => mean((q) => same(p.id, q.id))) - (from * from) / (2 * settlers.length);
    return [
      {
        number: g,
        born: its.length,
        traits: Object.fromEntries(TRAIT_KEYS.map((key) => [key, mean((p) => p.traits[key])])) as unknown as Traits,
        expected: Object.fromEntries(expected.map(([key, by]) => [key, mean((p) => by[p.id]!)])) as unknown as Traits,
        silent: silentExpected.map((by, k) => mean((p) => silent[p.id]![k]! - by[p.id]!)),
        chance: Math.sqrt(GENE_VARIANCE * Math.max(0, copies)),
      },
    ];
  });
}

/** Which way a trait has gone further than chance alone would take it, or null. */
export function beyondChance({ traits, expected, chance }: Generation, trait: keyof Traits): 'up' | 'down' | null {
  const gone = traits[trait] - expected[trait];
  // Rounding alone is nothing.
  if (Math.abs(gone) <= NO_MORE_THAN_CHANCE * chance + 1e-9) return null;
  return gone > 0 ? 'up' : 'down';
}

/**
 * How far something has gone in ten generations over many valleys, from one generation of each, and how far chance
 * alone takes that: a standard deviation. Chance pushes every valley another way and selection all of them the same, so
 * together they show what one can't. A valley counts for more the more generations it has and the less chance does in it.
 */
export function changeOver(valleys: readonly Generation[], gone: (g: Generation) => number) {
  let sum = 0;
  let weight = 0;
  for (const g of valleys) {
    if (g.number === 0) continue;
    const counts = g.number / (g.chance * g.chance);
    sum += counts * gone(g);
    weight += counts * g.number;
  }
  return { change: (10 * sum) / weight, chance: 10 / Math.sqrt(weight) };
}
