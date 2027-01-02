/** What the page says of how traits change over the generations (sim/evolution.ts). */
import { beyondChance, GENERATION_SHOWN, type Generation, type Traits } from '../sim';
import { TRAITS } from './CreateVillager';

export const averageText = (x: number) => `${x.toFixed(2)}×`;

/** "+0.12", "−0.05" or "0". */
export const changeText = (x: number, digits = 2) => {
  const size = Math.abs(x).toFixed(digits);
  return Number(size) === 0 ? '0' : `${x > 0 ? '+' : '−'}${size}`;
};

export function verdictText(generation: Generation, trait: keyof Traits): string {
  if (generation.number === 0) return 'the settlers';
  return beyondChance(generation, trait) ? 'more than chance' : 'no more than chance';
}

/** Which traits had gone further than chance by then, and which had before but no longer do, in a few sentences. */
export function movedText(generations: readonly Generation[], shown: Generation): string {
  if (shown.number === 0) return 'These are the settlers, with whom each later generation is compared.';
  const settlers = generations[0]!;
  const before = generations.slice(1, generations.indexOf(shown)).reverse();
  const now: string[] = [];
  const once: string[] = [];
  for (const { key, label } of TRAITS) {
    const way = beyondChance(shown, key);
    const [from, to] = [settlers, shown].map((g) => averageText(g.traits[key]));
    if (way) now.push(`${label.toLowerCase()} has gone ${way} by more than chance, from ${from} to ${to}`);
    const last = way ? undefined : before.find((g) => beyondChance(g, key));
    if (last) once.push(`${label.toLowerCase()} had (the last time in generation ${last.number})`);
  }
  const by = `${shown === generations.at(-1) ? 'So far, in' : 'In'} generation ${shown.number},`;
  const all = now.length === 0;
  return [
    all ? `${by} no trait has gone further than chance alone could have taken it.` : `${by} ${now.join('; ')}.`,
    ...(once.length > 0 ? [`Before that, ${once.join(', ')}.`] : []),
    ...(all ? [] : ['The others have gone no further than chance could have taken them.']),
  ].join(' ');
}

/** Why there is nothing to see yet. */
export function tooFewText(born: number): string {
  if (born === 0) return 'Nobody has been born here yet, so there is only the generation of the settlers.';
  return `${born === 1 ? 'One child has' : `${born} children have`} been born here. A generation is shown once ${GENERATION_SHOWN} of it have been born.`;
}
