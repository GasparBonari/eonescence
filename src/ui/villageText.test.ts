import { describe, expect, it } from 'vitest';
import { createWorld, ENGINE_VERSION, TICKS_PER_DAY } from '../sim';
import { newVillage } from '../storage/villages';
import { openProblemText, rulesText, timeAgo, villageFacts, villageTitle } from './villageText';

const MINUTE = 60_000;
const village = newVillage(createWorld('riverbend'), [], 0);

describe('saved villages in words', () => {
  it('says when one was last played', () => {
    const now = 100 * 24 * 60 * MINUTE;
    const ago = (minutes: number) => timeAgo(now - minutes * MINUTE, now);
    expect([0.5, 1, 59, 60, 23 * 60, 24 * 60, 72 * 60].map(ago)).toEqual([
      'just now',
      '1 minute ago',
      '59 minutes ago',
      '1 hour ago',
      '23 hours ago',
      'yesterday',
      '3 days ago',
    ]);
  });

  it('says how it stands', () => {
    const later = { ...village, tick: 811 * TICKS_PER_DAY, alive: 1 };
    expect(villageFacts(later, MINUTE, false)).toBe('Day 812 · 1 person · played 1 minute ago');
    expect(villageFacts(village, 0, true)).toBe('Day 1 · 50 people · open now');
    expect(villageTitle(village)).toBe('Riverbend');
    expect(villageTitle({ name: '', mode: 'longDry' })).toBe('The Long Dry');
  });

  it('says why one can’t be opened', () => {
    expect(openProblemText(village)).toBeNull();
    expect(openProblemText({ ...village, engineVersion: 34 })).toContain('too old');
    expect(openProblemText({ ...village, engineVersion: ENGINE_VERSION + 1 })).toContain('newer version');
  });

  it('says which rules it lived by, once they changed', () => {
    const from = (version: number, day: number) => ({ version, fromTick: (day - 1) * TICKS_PER_DAY });
    expect(rulesText([from(35, 1)])).toBeNull();
    expect(rulesText([from(35, 1), from(36, 812)])).toBe('Version 35 until day 812, then 36');
    expect(rulesText([from(35, 1), from(36, 812), from(38, 900)])).toBe(
      'Version 35 until day 812, then 36 until day 900, then 38',
    );
  });
});
