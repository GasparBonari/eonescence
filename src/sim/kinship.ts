/**
 * What chance alone does to the variety of a village's genes, worked out from
 * who had children with whom. In a small village some genes are passed on often
 * and others never, so variety is lost even if no gene is of any use. Only what
 * goes beyond this says something about a gene. Nothing in the engine reads it.
 */
import { MUTATION_CHANCE } from './constants';

/**
 * The share of the settlers' variety that chance leaves among some people: 1
 * less the chance that two of their genes of a kind are copies of the same
 * settler's. `parents` has everyone's, by id, null for whoever came from
 * elsewhere; children come after their parents. `among` are the ids to look at.
 */
export function varietyByChance(parents: readonly (readonly [number, number] | null)[], among: readonly number[]) {
  const n = parents.length;
  const kept = 1 - MUTATION_CHANCE;
  /** Chance that a gene of one and a gene of the other, each drawn at random, are copies of the same one. */
  const same = new Float64Array(n * n);
  parents.forEach((pair, child) => {
    if (pair)
      for (let other = 0; other < child; other++) {
        const chance = (kept * (same[pair[0] * n + other]! + same[pair[1] * n + other]!)) / 2;
        same[child * n + other] = chance;
        same[other * n + child] = chance;
      }
    const ownTwo = pair ? kept * kept * same[pair[0] * n + pair[1]]! : 0;
    same[child * n + child] = (1 + ownTwo) / 2;
  });
  let copies = 0;
  for (const a of among)
    for (const b of among) copies += a === b ? 2 * (2 * same[a * n + a]! - 1) : 4 * same[a * n + b]!;
  const genes = 2 * among.length;
  return 1 - copies / (genes * (genes - 1));
}
