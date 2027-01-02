/**
 * What chance alone does to the variety of a village's genes, worked out from
 * who had children with whom. In a small village some genes are passed on often
 * and others never, so variety is lost even if no gene is of any use. Only what
 * goes beyond this says something about a gene. Nothing in the engine reads it.
 */
import { MUTATION_CHANCE } from './constants';

/** Who someone's parents are, by id: null for whoever came from elsewhere. Children come after their parents. */
export type Parents = readonly (readonly [number, number] | null)[];

/**
 * Chance that a gene of one and a gene of the other, each drawn at random from its two, are copies of the same
 * settler's. Of someone and itself, that it is the same gene twice counts too.
 * shortcut: memory grows with the square of everyone there has ever been, 50 MB at 5,000. Leave out who is long dead then.
 */
export function kinship(parents: Parents): (a: number, b: number) => number {
  const kept = 1 - MUTATION_CHANCE;
  const same = new Float32Array((parents.length * (parents.length + 1)) / 2);
  const at = (a: number, b: number) => (a > b ? (a * (a + 1)) / 2 + b : (b * (b + 1)) / 2 + a);
  parents.forEach((pair, child) => {
    if (!pair) {
      same[at(child, child)] = 1 / 2;
      return;
    }
    const [a, b] = pair;
    for (let other = 0; other < child; other++)
      same[at(child, other)] = (kept * (same[at(a, other)]! + same[at(b, other)]!)) / 2;
    same[at(child, child)] = (1 + kept * kept * same[at(a, b)]!) / 2;
  });
  return (a, b) => same[at(a, b)]!;
}

/**
 * The share of the settlers' variety that chance leaves among some people: 1
 * less the chance that two of their genes of a kind are copies of the same
 * settler's. `among` are the ids to look at.
 */
export function varietyByChance(parents: Parents, among: readonly number[]) {
  const same = kinship(parents);
  let copies = 0;
  for (const a of among) for (const b of among) copies += a === b ? 2 * (2 * same(a, a) - 1) : 4 * same(a, b);
  const genes = 2 * among.length;
  return 1 - copies / (genes * (genes - 1));
}
