/** The family tree of an idea in words: what somebody had from whom, as src/sim/ideas.ts reads it from the diaries. */
import type { Coming, HerbKind, Idea, IdeaTree, Knower } from '../sim';
import { seasonName, seasonThen, yearOf } from './chronicleText';
import { dayOf, plural } from './describe';

export const IDEA_TITLES: Record<Idea, string> = {
  herbs: 'Which herb heals',
  collapse: 'What running out of energy does',
  starving: 'What starving does',
};

/** Somebody in the tree. */
export interface Branch {
  knower: Knower;
  /** Whom it had it from, if that one knew it before. */
  parent: number | null;
  /** Who had it from it, the first first. */
  pupils: number[];
  /** How many have it through it, and how many of those are alive. */
  below: number;
  alive: number;
}

/** By id, in the order they first knew it. */
export function branchesOf(knowers: readonly Knower[]): Map<number, Branch> {
  const branches = new Map<number, Branch>();
  for (const knower of knowers) {
    const parent = knower.from !== null && branches.has(knower.from) ? knower.from : null;
    branches.set(knower.id, { knower, parent, pupils: [], below: 0, alive: 0 });
    if (parent !== null) branches.get(parent)!.pupils.push(knower.id);
  }
  for (const { knower, parent, below, alive } of [...branches.values()].reverse()) {
    if (parent === null) continue;
    const from = branches.get(parent)!;
    from.below += 1 + below;
    from.alive += alive + (knower.now === 'dead' ? 0 : 1);
  }
  return branches;
}

/** From somebody who had it from nobody to this one. */
export function wayTo(branches: ReadonlyMap<number, Branch>, id: number): number[] {
  const way: number[] = [];
  for (let at: number | null = id; at !== null; at = branches.get(at)!.parent) way.unshift(at);
  return way;
}

const people = (n: number) => plural(n, 'person', 'people');
/** Whether it is one or several who did. */
const has = (n: number) => (n === 1 ? 'has' : 'have');

/** `herb`: the one that heals, once somebody has found out. */
const claim = (idea: Idea, herb: HerbKind | null) =>
  idea === 'herbs' ? `that ${herb ?? 'a herb'} heals` : `w${IDEA_TITLES[idea].slice(1)}`;

/** Who found it out, how many have known it, and who goes by it today. */
export function ideaText(
  idea: Idea,
  { knowers, unsureUntil }: Pick<IdeaTree, 'knowers' | 'unsureUntil'>,
  herb: HerbKind | null,
  person: (id: number) => string,
): string[] {
  const [first] = knowers;
  if (!first) return [`Nobody has found out yet w${IDEA_TITLES[idea].slice(1)}.`];
  const living = knowers.filter((l) => l.now !== 'dead').length;
  const heard = knowers.filter((l) => l.now === 'heard').length;
  const seen = living - heard;
  const today = [
    seen > 0 && `${seen} ${has(seen)} seen it for themselves by now`,
    heard > 0 && `${heard} ${heard === 1 ? 'goes' : 'go'} by what they were told`,
  ].filter(Boolean);
  return [
    `${person(first.id)} was the first to know ${claim(idea, herb)}. In all, ${people(knowers.length)} ${has(knowers.length)} known it.`,
    living === 0
      ? 'None of them is alive today.'
      : `${living} of them ${living === 1 ? 'is' : 'are'} alive and ${living === 1 ? 'goes' : 'go'} by it today: ${today.join(', and ')}.`,
    ...(unsureUntil === null
      ? []
      : [
          `Until day ${dayOf(unsureUntil)} diaries didn’t say which herb somebody was told about. Of those who had learned it by then, a few may have had it earlier than it says here, from somebody else.`,
        ]),
  ];
}

/** How somebody first came to know it, and when. */
export function learnedText(
  { how, from, tick, across }: Knower,
  idea: Idea,
  herb: HerbKind | null,
  firstYearDay: number,
  person: (id: number) => string,
  village: (n: number) => string,
): string {
  const who = from === null ? 'somebody' : `${person(from)}${across ? ` of ${village(across.from)}` : ''}`;
  const met = across?.at === undefined ? '' : across.at === null ? ', on open land' : `, in ${village(across.at)}`;
  const words = {
    found: { herbs: `Tried ${herb ?? 'a herb'}, and found out`, collapse: 'Ran out of energy', starving: 'Starved' }[
      idea
    ],
    given: `Was ill, and ${who} gave it ${herb ?? 'a herb'}`,
    saw: idea === 'herbs' ? `Saw ${who} give ${herb ?? 'it'}` : `Saw ${who} starve to death`,
    heard: `Was told by ${who}`,
    unknown: 'Knew it, but how it learned it isn’t written down',
  }[how];
  if (tick === null) return how === 'unknown' ? words : `${words}; when isn’t written down`;
  return `${words} ${whenText(tick, firstYearDay)}${met}`;
}

function whenText(tick: number, firstYearDay: number): string {
  const season = seasonThen(tick, firstYearDay);
  return `in the ${seasonName(season).toLowerCase()} of year ${yearOf(season)}`;
}

/** How it came to a village: with whoever knew it and moved there, or by the first who lived there to learn it. */
export function comingText(
  coming: Coming | null,
  branches: ReadonlyMap<number, Branch>,
  idea: Idea,
  herb: HerbKind | null,
  firstYearDay: number,
  person: (id: number) => string,
  village: (n: number) => string,
): string {
  if (!coming) return 'Nobody who lived there has known it, as far as is written down.';
  const { id, tick, movedFrom } = coming;
  if (movedFrom !== null)
    return `${person(id)} knew it, and moved there from ${village(movedFrom)} ${whenText(tick, firstYearDay)}.`;
  const learned = learnedText(branches.get(id)!.knower, idea, herb, firstYearDay, person, village);
  return `${person(id)} was the first there. ${learned}.`;
}

/** What has become of it: whether it is alive, and has seen for itself what it was told. */
export function todayText({ how, now }: Knower): string {
  if (now === 'dead') return 'No longer alive';
  if (now === 'heard') return 'Alive, and goes by what it was told';
  return how === 'heard' ? 'Alive, and has seen it for itself since' : 'Alive';
}

/** On a button: how many have it through somebody, if any do. */
export function belowText({ below, alive }: Branch): string {
  return below === 0 ? '' : `${below} through it, ${alive} alive`;
}
