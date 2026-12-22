import { describe, expect, it } from 'vitest';
import type { LoggedCommand } from '../sim';
import { dailyLabel, dailySeed, decodeRun, encodeRun, isBetter, sharedRunFrom, shareUrl, type RunResult } from './runs';

describe('world of the day', () => {
  it('is the same seed all day, from the local date', () => {
    expect(dailySeed(new Date(2026, 11, 20, 0, 5))).toBe('day-2026-12-20');
    expect(dailySeed(new Date(2026, 11, 20, 23, 55))).toBe('day-2026-12-20');
    expect(dailySeed(new Date(2027, 0, 3))).toBe('day-2027-01-03');
  });

  it('labels only world-of-the-day seeds', () => {
    expect(dailyLabel('day-2026-12-20')).toBe('20 December 2026');
    expect(dailyLabel('riverbend')).toBeNull();
    expect(dailyLabel('day-2026-13-01')).toBeNull();
  });
});

describe('share links', () => {
  const log: LoggedCommand[] = [
    { tick: 600, command: { type: 'rainBurst' } },
    { tick: 900, command: { type: 'placeFood', cell: 1234 } },
    { tick: 1500, command: { type: 'placeFood', cell: 7 } },
  ];

  it('round-trips a run through a URL', () => {
    const run = encodeRun(log);
    expect(run).toBe('rgo-fp0.ya-f15o.7');
    const url = shareUrl('https://example.org/', 'longDry', 'day-2026-12-20', run!, 12);
    expect(url).toContain('mode=challenge');
    expect(sharedRunFrom(new URL(url).search)).toEqual({
      challenge: 'longDry',
      seed: 'day-2026-12-20',
      log,
      version: 12,
    });
  });

  it('encodes a run with no interventions as empty, and replays it as nothing', () => {
    expect(encodeRun([])).toBe('');
    expect(sharedRunFrom('?seed=x&mode=challenge&run=&v=1')).toEqual({
      challenge: 'longDry',
      seed: 'x',
      log: [],
      version: 1,
    });
  });

  it('round-trips a run of The Long Winter, with its thaws', () => {
    const winter: LoggedCommand[] = [
      { tick: 1900, command: { type: 'thaw' } },
      { tick: 2000, command: { type: 'placeFood', cell: 7 } },
    ];
    const url = shareUrl('https://example.org/', 'winter', 'x', encodeRun(winter)!, 23);
    expect(sharedRunFrom(new URL(url).search)).toEqual({ challenge: 'winter', seed: 'x', log: winter, version: 23 });
  });

  it('refuses what a challenge cannot contain and anything malformed', () => {
    expect(encodeRun([{ tick: 1, command: { type: 'setWeather', weather: 'drought' } }])).toBeNull();
    for (const bad of ['x12', 'f12', 'r1.2', 'f1.-', 'fZZ.1', 'f9.1-f1.1']) expect(decodeRun(bad)).toBeNull();
    expect(sharedRunFrom('?seed=x&run=f1.1&v=1')).toBeNull(); // not a challenge
    expect(sharedRunFrom('?seed=x&mode=challenge&v=1')).toBeNull(); // no run
  });
});

describe('results', () => {
  const r = (won: boolean, alive: number, endDay: number): RunResult => ({
    challenge: 'longDry',
    seed: 's',
    won,
    alive,
    endDay,
    run: '',
    version: 1,
    at: 0,
  });

  it('ranks a win above a loss, then survivors, then how long it lasted', () => {
    expect(isBetter(r(true, 43, 30), r(false, 42, 30))).toBe(true);
    expect(isBetter(r(true, 45, 30), r(true, 44, 30))).toBe(true);
    expect(isBetter(r(false, 42, 25), r(false, 42, 22))).toBe(true);
    expect(isBetter(r(true, 44, 30), r(true, 44, 30))).toBe(false);
  });
});
