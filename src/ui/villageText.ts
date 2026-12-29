/** Saved villages in words. Pure, so it is unit tested. */
import { openProblem, type SavedVillage } from '../storage/villages';
import { CHALLENGE_TEXT } from './challenges';
import { dayOf, plural } from './describe';

export const villageTitle = (v: Pick<SavedVillage, 'name' | 'mode'>): string =>
  v.mode === 'sandbox' ? v.name : CHALLENGE_TEXT[v.mode].name;

const UNITS = [
  ['day', 24 * 60],
  ['hour', 60],
  ['minute', 1],
] as const;
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

/** "5 minutes ago", "yesterday", "just now". */
export function timeAgo(then: number, now: number): string {
  const minutes = Math.floor((now - then) / 60_000);
  const [unit, length] = UNITS.find(([, length]) => minutes >= length) ?? [];
  return unit ? relative.format(-Math.floor(minutes / length), unit) : 'just now';
}

/** "Day 812 · 43 people · played yesterday", and why it can't be opened if it can't. */
export function villageFacts(v: SavedVillage, now: number, open: boolean): string {
  const played = open ? 'open now' : `played ${timeAgo(v.playedAt, now)}`;
  return `Day ${dayOf(v.tick)} · ${plural(v.alive, 'person', 'people')} · ${played}`;
}

export function openProblemText(v: SavedVillage): string | null {
  switch (openProblem(v)) {
    case null:
      return null;
    case 'newer':
      return 'Saved by a newer version of Eonescence. It opens once this one is updated.';
    case 'older':
      return v.mode === 'sandbox'
        ? 'Saved by a version of Eonescence that is too old to open.'
        : 'The rules changed since, so this game can’t be finished.';
  }
}

/** Which rules a village lived by, if they changed in its time: "Version 35 until day 812, then 36". */
export function rulesText(rules: SavedVillage['rules']): string | null {
  const [first, ...later] = rules;
  if (!first || later.length === 0) return null;
  return later.reduce(
    (text, { version, fromTick }) => `${text} until day ${dayOf(fromTick)}, then ${version}`,
    `Version ${first.version}`,
  );
}
