/**
 * Why two villages live differently. Copies of the world live on for a while, and in every other one the grown-ups of
 * each village have what those of the other have learned. What goes along with them is a custom, if it is more than any
 * two groups of the same people would show. What stays comes with the place: the land, and everything else about a
 * village that its people don't carry in their heads.
 *
 * Only the page asks for it. The world itself is never touched.
 */
import { clonePlain } from './branches';
import { TICKS_PER_DAY } from './constants';
import { deriveRng, nextInt, type RngState } from './rng';
import { step } from './step';
import { MEAL_WAYS, WAYS, type Beliefs, type Tally, type Villager, type Way, type World } from './types';
import { createTally, villageNumber } from './village';
import { countStep, isGrown } from './ways';

export const COPIES = 12;
export const COPY_DAYS = 30;
/** With fewer grown-ups in either village there is no telling. */
export const GROWN_NEEDED = 8;
const DEALS = 2000;
/** Of one page in 20 something may be called a custom that is only chance. */
const CHANCE = 0.05 / WAYS.length;
/** How many times its own uncertainty a difference must be, between COPIES / 2 copies of each kind: 1 in 100 by luck, and 1 in 20 for a whole page. */
const CLEAR = 3.17;
const PLACE_CLEAR = 3.8;

/** What things do to people goes along with what someone has learned. What they know of the place and its people stays. */
const GOES_ALONG = [
  'portion',
  'grainRelief',
  'starvingAt',
  'starvingPerDay',
  'illnessCost',
  'recoverResting',
  'recoverActive',
  'seriousResting',
  'seriousActive',
  'herbRelief',
  'bodyIllness',
  'catching',
  'harm',
  'withFire',
  'withoutFire',
  'collapseTicks',
  'feeding',
  'childMeal',
] as const satisfies readonly (keyof Beliefs)[];

/** `v` has now learned what `from` has: what it thinks of each food, what things do to people, and which work it has ever tried. */
export function learnAs(v: Villager, from: Villager): void {
  const { learning, mind } = clonePlain(from);
  const { pending, lastDecision, lastBush, lastPortion, updates } = v.learning;
  v.learning = { ...learning, pending, lastDecision, lastBush, lastPortion, updates };
  const along = Object.fromEntries(GOES_ALONG.map((key) => [key, mind.beliefs[key]]));
  const company = { ...mind.beliefs.company, usual: v.mind.beliefs.company.usual };
  // A new object: the lists that are kept of someone's facts (factsOn) go by it.
  v.mind.beliefs = { ...v.mind.beliefs, ...along, company };
  v.mind.tried = mind.tried;
}

function shuffled<T>(items: readonly T[], rng: RngState): T[] {
  const left = [...items];
  return items.map(() => left.splice(nextInt(rng, left.length), 1)[0]!);
}

/** One grown-up's part in a copy: in which of the two villages it lived, with whose learning, and what it did. */
export interface Lived {
  place: 0 | 1;
  from: number;
  tally: Tally;
}

/** What the grown-ups of two villages do in the copy of that number. In odd ones they have what those of the other village have learned, in even ones what those of their own have. */
export function liveOn(world: World, pair: readonly [number, number], copy: number, days = COPY_DAYS): Lived[] {
  const w = clonePlain(world);
  const stream = (name: string) => deriveRng(world.seed, `customs/${world.tick}/${copy}/${name}`);
  const grown = pair.map((n) => world.villagers.filter((v) => isGrown(world, v) && villageNumber(world, v) === n));
  const lives = new Map<number, Lived>();
  for (const place of [0, 1] as const) {
    const givers = shuffled(grown[copy % 2 ? 1 - place : place]!, stream(`givers/${place}`));
    grown[place]!.forEach(({ id }, k) => {
      const giver = givers[k % givers.length]!;
      learnAs(
        w.villagers.find((v) => v.id === id)!,
        giver,
      );
      lives.set(id, { place, from: giver.id, tally: createTally(w.tick) });
    });
  }
  // The sky is the same in every copy; luck isn't.
  w.streams.claims = stream('claims');
  for (const v of w.villagers) {
    v.rng = stream(`villager/${v.id}`);
    v.mind.rng = stream(`activities/${v.id}`);
    v.learning.rng = stream(`choices/${v.id}`);
    v.companyRng = stream(`company/${v.id}`);
  }
  for (let k = 0; k < days * TICKS_PER_DAY; k++) {
    const { tick } = w;
    step(w);
    for (const v of w.villagers) {
      const life = v.alive && lives.get(v.id);
      if (life) countStep(life.tally, w, v, tick);
    }
  }
  return [...lives.values()];
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** The square of how uncertain a mean is. */
const doubt = (xs: readonly number[]) => {
  const m = mean(xs);
  return mean(xs.map((x) => (x - m) * (x - m))) / (xs.length - 1);
};

/** What it did of this, out of what: portions of all it ate, or ticks of all its time. */
const part = ({ tally: { done, time } }: Lived, way: Way): [number, number] => {
  const meal = (MEAL_WAYS as readonly Way[]).includes(way);
  return [done[way], meal ? MEAL_WAYS.reduce((sum, food) => sum + done[food], 0) : time];
};

/** Why the villages differ in something, and which of the two does more of it. */
export interface Reason {
  why: 'custom' | 'place';
  more: 0 | 1;
}

/** The reason for each difference between two villages, by what they did in COPIES copies. Null where it may be chance, or there is none. */
export function reasonsFor(copies: readonly Lived[][], rng: RngState): Record<Way, Reason | null> {
  return Object.fromEntries(WAYS.map((way) => [way, reasonFor(copies, way, rng)])) as Record<Way, Reason | null>;
}

function reasonFor(copies: readonly Lived[][], way: Way, rng: RngState): Reason | null {
  const shares = copies.map((lives) =>
    [0, 1].map((place) => {
      const parts = lives.filter((l) => l.place === place).map((l) => part(l, way));
      return parts.reduce((n, [did]) => n + did, 0) / Math.max(1, parts.reduce((n, [, all]) => n + all, 0)); // prettier-ignore
    }),
  );
  const between = shares.map(([a, b]) => a! - b!);
  const own = between.filter((_, k) => k % 2 === 0);
  const swapped = between.filter((_, k) => k % 2 === 1);
  const now = mean(own);
  const unsure = Math.sqrt(doubt(own) + doubt(swapped));
  // With what they have learned swapped, a custom changes sides and the place doesn't.
  const learned = now - mean(swapped);
  const stays = now + mean(swapped);
  const more = now > 0 ? 0 : 1;
  if (now * learned > 0 && Math.abs(learned) > CLEAR * unsure && !dealt(copies, way, shares, learned, rng))
    return { why: 'custom', more };
  return now * stays > 0 && Math.abs(stays) > PLACE_CLEAR * unsure ? { why: 'place', more } : null;
}

/** Whether the same people, dealt at random into two groups, would often enough differ as much by what they have learned. */
function dealt(copies: readonly Lived[][], way: Way, shares: number[][], learned: number, rng: RngState): boolean {
  const usual = [0, 1].map((place) => mean(shares.map((s) => s[place]!)));
  // By whose learning it was: how much more of it than usual in the place where they were.
  const givers = new Map<number, { village: number; more: number; all: number }>();
  copies.forEach((lives, copy) => {
    for (const life of lives) {
      const [did, all] = part(life, way);
      const giver = givers.get(life.from) ?? { village: copy % 2 ? 1 - life.place : life.place, more: 0, all: 0 };
      giver.more += did - usual[life.place]! * all;
      giver.all += all;
      givers.set(life.from, giver);
    }
  });
  const known = [...givers.values()].filter(({ all }) => all > 0).sort((a, b) => a.village - b.village);
  const values = known.map(({ more, all }) => more / all);
  const first = known.filter(({ village }) => village === 0).length;
  const gap = () => mean(values.slice(0, first)) - mean(values.slice(first));
  const real = gap();
  if (real * learned <= 0) return true;
  let asMuch = 0;
  for (let deal = 0; deal < DEALS; deal++) {
    for (let k = 0; k < first; k++) {
      const other = k + nextInt(rng, values.length - k);
      [values[k], values[other]] = [values[other]!, values[k]!];
    }
    if (Math.abs(gap()) >= Math.abs(real) - 1e-12) asMuch++;
  }
  return asMuch >= CHANCE * DEALS;
}
