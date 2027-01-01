import { describe, expect, it } from 'vitest';
import type { Coming, Knower } from '../sim';
import { belowText, branchesOf, comingText, ideaText, learnedText, todayText, wayTo } from './ideaText';

const knower = (id: number, from: number | null, more: Partial<Knower> = {}): Knower => ({
  id,
  tick: id,
  how: from === null ? 'found' : 'heard',
  from,
  now: 'dead',
  village: 0,
  across: null,
  ...more,
});
const name = (id: number) => `<${id}>`;
const village = (n: number) => ['Oldham', 'Kimbrook', 'Farley'][n]!;

describe('the family tree of an idea in words', () => {
  // 1 told 2 and 3, 3 told 4; 5 saw a baby starve; 6 had it from somebody of whom nothing is known.
  const knowers = [
    knower(1, null),
    knower(2, 1),
    knower(3, 1),
    knower(4, 3, { now: 'heard' }),
    knower(5, 9, { how: 'saw', now: 'seen' }),
    knower(6, 8, { tick: null }),
  ];
  const branches = branchesOf(knowers);

  it('leads back to whoever had it from nobody who knew it', () => {
    expect([4, 5, 6].map((id) => wayTo(branches, id))).toEqual([[1, 3, 4], [5], [6]]);
    expect(branches.get(1)!.pupils).toEqual([2, 3]);
    expect([1, 3, 4].map((id) => belowText(branches.get(id)!))).toEqual([
      '3 through it, 1 alive',
      '1 through it, 1 alive',
      '',
    ]);
  });

  it('sums it up', () => {
    expect(ideaText('herbs', { knowers, unsureUntil: null }, 'tansy', name)).toEqual([
      '<1> was the first to know that tansy heals. In all, 6 people have known it.',
      '2 of them are alive and go by it today: 1 has seen it for themselves by now, and 1 goes by what they were told.',
    ]);
    expect(ideaText('starving', { knowers: [knower(1, null)], unsureUntil: 120 }, null, name)).toEqual([
      '<1> was the first to know what starving does. In all, 1 person has known it.',
      'None of them is alive today.',
      expect.stringMatching(/^Until day 3 diaries didn’t say which herb/),
    ]);
    expect(ideaText('herbs', { knowers: [], unsureUntil: null }, null, name)).toEqual([
      'Nobody has found out yet which herb heals.',
    ]);
  });

  it('says of each step how it was, and what has become of them', () => {
    const summer = 30 * 60;
    const step = (k: Partial<Knower>, idea: 'herbs' | 'starving' = 'herbs') =>
      learnedText(knower(1, 2, { tick: summer, ...k }), idea, 'tansy', 0, name, village);
    expect(step({ how: 'found' })).toBe('Tried tansy, and found out in the summer of year 1');
    expect(step({ how: 'given' })).toBe('Was ill, and <2> gave it tansy in the summer of year 1');
    expect(step({ how: 'saw' })).toBe('Saw <2> give tansy in the summer of year 1');
    expect(step({ how: 'saw' }, 'starving')).toBe('Saw <2> starve to death in the summer of year 1');
    expect(step({ how: 'heard', tick: null })).toBe('Was told by <2>; when isn’t written down');
    expect(step({ how: 'unknown', tick: null })).toBe('Knew it, but how it learned it isn’t written down');
    expect(todayText(knower(1, 2, { now: 'seen' }))).toBe('Alive, and has seen it for itself since');
    expect(todayText(knower(1, 2, { now: 'heard' }))).toBe('Alive, and goes by what it was told');
    expect(todayText(knower(1, null, { now: 'seen' }))).toBe('Alive');
  });

  it('says where somebody of another village told it, and how it came to each', () => {
    const summer = 30 * 60;
    const heard = (across: Knower['across']) =>
      learnedText(knower(2, 1, { tick: summer, across }), 'herbs', 'tansy', 0, name, village);
    expect(heard({ from: 1, at: 0 })).toBe('Was told by <1> of Kimbrook in the summer of year 1, in Oldham');
    expect(heard({ from: 1, at: null })).toBe('Was told by <1> of Kimbrook in the summer of year 1, on open land');
    expect(heard({ from: 1 })).toBe('Was told by <1> of Kimbrook in the summer of year 1');

    const tree = branchesOf([knower(1, null, { tick: 0 }), knower(2, 1, { tick: summer, across: { from: 0, at: 1 } })]);
    const came = (coming: Coming | null) => comingText(coming, tree, 'herbs', 'tansy', 0, name, village);
    expect(came({ id: 1, tick: 0, movedFrom: null })).toBe(
      '<1> was the first there. Tried tansy, and found out in the spring of year 1.',
    );
    expect(came({ id: 2, tick: summer, movedFrom: null })).toBe(
      '<2> was the first there. Was told by <1> of Oldham in the summer of year 1, in Kimbrook.',
    );
    expect(came({ id: 1, tick: summer, movedFrom: 0 })).toBe(
      '<1> knew it, and moved there from Oldham in the summer of year 1.',
    );
    expect(came(null)).toBe('Nobody who lived there has known it, as far as is written down.');
  });
});
