/**
 * The days that shaped what somebody expects. Most of what it knows comes from many experiences alike, and no day of
 * them stands out. Of storms, illness, herbs, bodies left unburied and running out of energy it lives through few, and
 * one can count for more than all others. A fact keeps those days (`rememberDay`), each with what it would be today
 * without that day, so what is said of them can be checked.
 *
 * No rule reads any of it, so a village lives the same life with it or without.
 */
import { isBaby } from './ages';
import { illnessToll } from './activity';
import {
  DAY_FORGOTTEN_POINTS,
  DAYS_KEPT,
  ILLNESS_BANDS,
  SHAPING_LEAD,
  SHAPING_POINTS,
  SHAPING_SHARE,
  TICKS_PER_DAY,
} from './constants';
import { note } from './diary';
import {
  HERBS,
  PLACES,
  type Beliefs,
  type DiaryEntry,
  type Fact,
  type LivedDay,
  type ShapedPart,
  type ShapedTopic,
  type Villager,
} from './types';

/** Something somebody may have learned mostly on one day. */
export interface Expectation {
  topic: ShapedTopic;
  part: ShapedPart;
  fact: Fact;
  /** What it expects if the fact is this, or if it knew nothing (null): points of health or illness, or ticks of rest. */
  expects: (mean: number | null) => number;
}

/** Everything of that kind, known or not. */
export function expectations(b: Beliefs): Expectation[] {
  const of = (topic: ShapedTopic, part: ShapedPart, fact: Fact): Expectation => ({
    topic,
    part,
    fact,
    expects: (mean) => mean ?? 0,
  });
  return [
    of('collapse', null, b.collapseTicks),
    ...b.illnessCost.map((fact, band) => ({
      ...of('illness', band, fact),
      // Knowing nothing of one this bad, it goes by the others.
      expects: (mean: number | null) =>
        illnessToll(
          {
            ...b,
            illnessCost: b.illnessCost.map((f, i) =>
              i === band ? { mean: mean ?? 0, count: mean === null ? 0 : 1 } : f,
            ),
          },
          ((band + 0.5) * 100) / ILLNESS_BANDS,
        ),
    })),
    ...HERBS.map((herb) => of('herbs', herb, b.herbRelief[herb])),
    of('bodies', null, b.bodyIllness),
    ...PLACES.map((place) => of('storms', place, b.harm.storm[place])),
    ...PLACES.map((place) => of('coldSpells', place, b.harm.cold[place])),
  ];
}

/** What it expects now, what it would without that day, and how far these are apart. */
function weigh({ fact, expects }: Expectation, day: LivedDay) {
  const now = expects(fact.mean);
  const without = expects(day.count > 0 ? day.mean : null);
  const points = Math.abs(now - without);
  return { points, shapes: points >= SHAPING_POINTS && points >= SHAPING_SHARE * Math.max(now, without), now, without };
}

/** The one day that shaped it, if one stands out. `without`: what it would expect without that day, or null if it would know nothing. */
export function shapingDay(e: Expectation): { day: LivedDay; without: number | null; points: number } | null {
  const [first, second] = (e.fact.days ?? [])
    .map((day) => ({ day, ...weigh(e, day) }))
    .sort((a, b) => b.points - a.points);
  if (!first?.shapes || first.points < SHAPING_LEAD * (second?.points ?? 0)) return null;
  return { day: first.day, without: first.day.count > 0 ? first.without : null, points: first.points };
}

/** The line about that day in the diary, if there is one. */
export function momentOf(
  diary: readonly DiaryEntry[],
  { topic, part }: Pick<Expectation, 'topic' | 'part'>,
  { day, of }: LivedDay,
): DiaryEntry | undefined {
  return diary.find((e) => {
    if (Math.floor(e.tick / TICKS_PER_DAY) !== day) return false;
    switch (e.kind) {
      case 'shaped':
        return e.topic === topic && e.part === part;
      case 'weathered':
        return of === null && topic === (e.sky === 'storm' ? 'storms' : 'coldSpells') && e.place === part;
      case 'foundOut':
        return e.topic === topic && (topic === 'herbs' ? e.herb === part : e.of === of);
      case 'gotWell':
        return topic === 'illness' && of === null;
      case 'foundHerb':
      case 'gaveHerbs':
      case 'tookHerbs':
        return e.herb === part;
      default:
        return false;
    }
  });
}

/**
 * Looked at when a day is over: whatever it changed is written down, unless the diary tells of it already, and days that
 * changed too little are let go. A baby keeps nothing of what it lives through.
 */
export function noteShaped(v: Villager, tick: number): void {
  if (isBaby(v, tick)) return;
  const over = Math.floor(tick / TICKS_PER_DAY);
  for (const e of expectations(v.mind.beliefs)) {
    const day = e.fact.days?.at(-1);
    if (day?.day !== over) continue;
    // Too little to stand out, or to keep another from it. Of few experiences any may still come to matter: a storm that
    // did no harm counts as soon as one does.
    if (e.fact.count > DAYS_KEPT) e.fact.days = e.fact.days!.filter((d) => weigh(e, d).points >= DAY_FORGOTTEN_POINTS);
    const { shapes, now, without } = weigh(e, day);
    if (!shapes || momentOf(v.diary, e, day)) continue;
    const { topic, part } = e;
    note(v, {
      tick,
      kind: 'shaped',
      topic,
      part,
      before: day.count > 0 ? without : null,
      after: now,
      of: day.of,
    });
  }
}
