/**
 * What people are to each other, in words. A tie is what came of knowing
 * someone (src/sim/ties.ts). "Friend" and "rival" are only names for a tie that
 * has come to so much, and are given here, where the engine can't read them:
 * choices go by what the tie has come to, not by the word.
 */
import {
  CARE_POINTS,
  careAt,
  EXPERIENCES,
  TELLING_DAYS,
  unmatched,
  worthSoFar,
  type Beliefs,
  type DiaryEntry,
  type Experience,
  type Fact,
  type Tie,
} from '../sim';
import type { VillagerDetail } from '../worker/protocol';
import { listText, plural, signed } from './describe';

type NameOf = (id: number) => string;

/** A friend is someone it cares for at least twice as much as for a stranger: 100 points, as much as takes a need from its worst to its best. */
export const FRIEND_POINTS = CARE_POINTS;
/** People soon keep away from whoever does them no good, so it never gets far: this much is a lot. */
export const RIVAL_POINTS = 20;

export function tieName(tie: Tie): 'friend' | 'rival' | null {
  const worth = worthSoFar(tie);
  return worth >= FRIEND_POINTS ? 'friend' : worth <= -RIVAL_POINTS ? 'rival' : null;
}

const total = (f: Fact) => f.mean * f.count;

const FOR: Record<Experience, string> = {
  company: 'for their company',
  herbs: 'for the herbs they gave it',
  fed: 'for news of food',
  misled: 'for walks to food that was gone',
  spared: 'for the walks they spared it',
  baby: 'for their company as a baby',
  nursed: 'for feeding it as a child',
};

/** The experience that did most to make the tie what it is. */
function mostlyFor(tie: Tie): string {
  const way = Math.sign(worthSoFar(tie));
  const weight = (kind: Experience) => (tie[kind] ? way * total(tie[kind]) : -Infinity);
  return FOR[EXPERIENCES.reduce((most, kind) => (weight(kind) > weight(most) ? kind : most))];
}

/** Its friends and rivals, by what made them that; or else who comes nearest to a friend. */
export function tiesText(name: string, ties: readonly Tie[], inLife: boolean, nameOf: NameOf): string {
  const all = [...ties].sort((a, b) => worthSoFar(b) - worthSoFar(a));
  const best = all.find((t) => worthSoFar(t) > 0);
  const named = (as: 'friend' | 'rival', one: string, many: string) => {
    const some = all.filter((t) => tieName(t) === as);
    const reasons = [...new Set(some.map(mostlyFor))];
    const groups = reasons.map(
      (why) => `${listText(some.filter((t) => mostlyFor(t) === why).map((t) => nameOf(t.id)))}, ${why}`,
    );
    return some.length > 0 ? [`${some.length === 1 ? one : many}: ${groups.join('; ')}.`] : [];
  };
  const friends = named('friend', 'Friend', 'Friends');
  if (friends.length === 0 && best) {
    const so = inLife ? ['has no friend yet', ' so far'] : ['had no friend', ''];
    friends.push(`${name} ${so[0]}. ${nameOf(best.id)} did it most good${so[1]}, ${mostlyFor(best)}.`);
  } else if (friends.length === 0) {
    friends.push(`${name} ${inLife ? 'can’t say yet' : 'never found out'} who does it good.`);
  }
  return [...friends, ...named('rival', 'Rival', 'Rivals')].join(' ');
}

/** Whom it lost and nobody has made up for since, as far as company goes. From its diary: null if there is no such person. */
export function lossText(diary: readonly DiaryEntry[], inLife: boolean, nameOf: NameOf): string | null {
  const lost = unmatched(diary);
  if (lost.length === 0) return null;
  const names = listText([...new Set(lost.map((e) => nameOf(e.neighbourId)))]);
  return `Since ${names} died, nobody’s company ${inLife ? 'has done it as much good yet' : 'did it as much good'}.`;
}

/** How much of a need, however little: "about 31 points less ill". */
function points(f: Fact, what: string): string {
  const n = Math.round(Math.abs(total(f)));
  return n === 0 ? `less than a point ${what}` : `about ${plural(n, 'point', 'points')} ${what}`;
}

const SAY: Record<Experience, (f: Fact) => string> = {
  company: (f) =>
    `${f.count < 0.95 ? 'Less than a day' : `${f.count.toFixed(1)} days`} together: ${signed(f.mean, 0)} points of company a day`,
  herbs: (f) =>
    `Gave it ${plural(f.count, 'dose', 'doses')} of herbs: ${total(f) > 0 ? points(f, 'less ill') : 'did nothing'}`,
  fed: (f) => `Told it where to eat, ${plural(f.count, 'portion', 'portions')}: ${points(f, 'less hungry')}`,
  misled: (f) => `Sent it on ${plural(f.count, 'walk', 'walks')} to food that was gone: ${points(f, 'hungrier')}`,
  spared: (f) => `Spared it ${plural(f.count, 'walk', 'walks')} to food that was gone: ${points(f, 'less hungry')}`,
  baby: (f) =>
    `${f.count < 0.95 ? 'Less than a day' : `${f.count.toFixed(1)} days`} together while they were a baby: ${signed(f.mean, 0)} points a day`,
  nursed: (f) => `Fed it as a child, ${plural(Math.round(f.count), 'time', 'times')}: ${points(f, 'less hungry')}`,
};

/** Everything a tie comes from, a line for each kind of experience. */
export function experiencesOf(tie: Tie): string[] {
  return EXPERIENCES.flatMap((kind) => (tie[kind] ? [SAY[kind](tie[kind])] : []));
}

/** How much it cares for someone, against a stranger. It follows from the tie, and its plans go by it. */
export function careText(tie: Tie, sociability: number): string {
  const times = careAt(sociability, worthSoFar(tie)) / careAt(sociability, 0);
  if (times < 0.05) return 'So it doesn’t care what happens to them';
  return Math.abs(times - 1) < 0.05
    ? 'So it cares for them as for a stranger'
    : `So it cares for them ${times.toFixed(1)}× as much as for a stranger`;
}

/** What someone it is helping is to it, to go after their name. */
export function asFriend(
  {
    mind: {
      beliefs: { ties },
    },
    partner,
  }: Pick<VillagerDetail, 'mind' | 'partner'>,
  id: number,
): string {
  if (id === partner) return ', its partner';
  const tie = ties.find((t) => t.id === id);
  const name = tie && tieName(tie);
  return name ? `, a ${name}` : '';
}

/** Whom it is with now, and what a day of that company has done for it. Null while it is alone or asleep. */
export function companionText(
  { companion, mind }: Pick<VillagerDetail, 'companion' | 'mind'>,
  nameOf: NameOf,
  isBaby: (id: number) => boolean = () => false,
) {
  if (companion === null) return null;
  const felt = mind.beliefs.ties.find((t) => t.id === companion)?.[isBaby(companion) ? 'baby' : 'company'];
  const who = `With ${nameOf(companion)}`;
  if (!felt || felt.count < TELLING_DAYS) return `${who}, whose company it doesn’t know well yet.`;
  const perDay = Math.round(felt.mean);
  if (perDay > 0) return `${who}, whose company does it good: about ${perDay} points a day.`;
  return `${who}, whose company does it no good${perDay < 0 ? `: it costs about ${-perDay} points a day` : ''}.`;
}

/** Whom it would be with now if they weren't ill, and what it fears from that. */
export function shunsText({ shuns, mind }: Pick<VillagerDetail, 'shuns' | 'mind'>, nameOf: NameOf) {
  if (shuns === null) return null;
  const points = Math.max(1, Math.round(mind.beliefs.catching.mean));
  return `Would keep ${nameOf(shuns)} company, but they are ill: it thinks a day together would bring on about ${plural(points, 'point', 'points')} of sickness.`;
}

/** What it has found that being alone does to it, and being with people. */
export function dayCompanyText({ alone, anyone }: Beliefs['company']): string {
  const does = (f: Fact) =>
    `${f.mean < 0 ? 'costs' : 'gives'} it about ${plural(Math.abs(Math.round(f.mean)), 'point', 'points')}`;
  const found = [
    alone.count > 0 && `A day alone ${does(alone)}.`,
    anyone.count > 0 && `A day with someone ${does(anyone)} on average.`,
  ].filter((x) => x !== false);
  return found.join(' ') || 'It hasn’t felt yet what being alone or with someone does to it.';
}
