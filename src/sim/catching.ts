/**
 * Illness between people (docs/BRIEF.md §3, sickness). In half of all worlds whoever keeps an ill person company may
 * catch what they have, and in the other half nobody does. No villager is told which it is, and none reads it.
 *
 * Everyone keeps in mind how much illness a day in the company of the ill has brought, themselves and those they see.
 * Whoever ate a bad berry on such a day can't be sure what made it ill, so at first people suspect each other in every
 * world. What they expect counts when they turn to somebody, or think of a visit (company.ts).
 */
import { forWatchers, illnessToll, known, observe, seenWeight } from './activity';
import { CATCHING_PER_DAY, ILLNESS_PER_PERSON, LONELINESS_COST, TICKS_PER_DAY } from './constants';
import { noteFoundOut, record } from './diary';
import { catchIllness } from './illness';
import { deriveRng, nextFloat } from './rng';
import type { BerryColour, Villager, World } from './types';

/** Whether illness passes between people in this world. Its own stream, so it changes nothing else about a seed. */
export function isCatching(seed: string): boolean {
  return nextFloat(deriveRng(seed, 'catching')) < 0.5;
}

/** Someone well has spent this long in the company of someone ill. */
export function sitWithIll(world: World, v: Villager, other: Villager, days: number): void {
  v.withIll.days += days;
  if (!world.catching || nextFloat(world.streams.people) >= CATCHING_PER_DAY * days) return;
  const points = catchIllness(world, v, ILLNESS_PER_PERSON, 'person');
  v.withIll.points += points;
  record(v, { tick: world.tick, kind: 'caughtFromPerson', from: other.id });
  noteFoundOut(v, world.tick, 'catching', points, other.id);
}

/**
 * A berry made it ill on a day it had been with somebody ill. It lays that on the one or the other by how likely each
 * has seemed so far: of what it knows nothing about it thinks the worst, and if neither ever did any harm, half each.
 */
export function suspect(v: Villager, food: BerryColour, illness: number): void {
  const { days } = v.withIll;
  if (illness <= 0 || days === 0) return;
  const { portion, catching } = v.mind.beliefs;
  const berry = known(portion[food].illChance, 1);
  const them = catching.count > 0 ? Math.min(1, (catching.mean * days) / illness) : 1;
  v.withIll.points += illness * (berry + them > 0 ? them / (berry + them) : 0.5);
}

/** Once a day: what yesterday's company of the ill brought, for whoever kept it and whoever sees them. */
export function learnFromTheIll(world: World): void {
  if (world.tick % TICKS_PER_DAY !== 0) return;
  for (const v of world.villagers) {
    const { days, points } = v.withIll;
    if (days === 0) continue;
    v.withIll = { days: 0, points: 0 };
    if (!v.alive) continue;
    observe(v.mind.beliefs.catching, points / days, days);
    forWatchers(world, v, (n) => observe(n.mind.beliefs.catching, points / days, days * seenWeight(n)));
  }
}

/** Health it expects a day in the company of `other` to cost it: something only if they are ill and it is well. */
export function riskOf(world: World, v: Villager, other: Villager): number {
  if (!world.wary || !other.sick || v.sick) return 0;
  return illnessToll(v.mind.beliefs, known(v.mind.beliefs.catching));
}

/** The same in points of company, by what a point will be worth to it after a day alone. */
export function dreadOf(world: World, v: Villager, other: Villager): number {
  const risk = riskOf(world, v, other);
  if (risk <= 0) return 0;
  const tomorrow = Math.max(0, v.company + Math.min(0, known(v.mind.beliefs.company.alone)));
  return risk / ((2 * LONELINESS_COST * (100 - tomorrow) * v.traits.sociability) / 100);
}
