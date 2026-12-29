import { describe, expect, it } from 'vitest';
import { applyCommand } from './commands';
import { CHALLENGES, SEASON_DAYS, SEASON_RULES, TICKS_PER_DAY, YEAR_DAYS } from './constants';
import { growFields, regrowthMultiplier } from './food';
import { firstDayOf, seasonAt, seasonOf, yearDayAt } from './seasons';
import { step } from './step';
import { SEASONS } from './types';
import { advanceSky } from './weather';
import { createWorld } from './world';

/** Runs only the sky, returning how many days each cold spell lasted. */
function coldSpells(seed: string, startSeason: 'summer' | 'winter'): number[] {
  const world = createWorld(seed, { startSeason });
  const lengths: number[] = [];
  let start: number | null = null;
  // Spells that begin and end within the season.
  for (; world.tick < (SEASON_DAYS - 4) * TICKS_PER_DAY; world.tick++) {
    advanceSky(world);
    if (world.sky.kind === 'cold') start ??= world.tick;
    else if (start !== null) {
      lengths.push((world.tick - start) / TICKS_PER_DAY);
      start = null;
    }
  }
  return lengths;
}

describe('the calendar', () => {
  it('runs spring, summer, autumn and winter, a season each, then starts over', () => {
    const first = SEASONS.map((s) => firstDayOf(s));
    expect(first).toEqual([0, SEASON_DAYS, 2 * SEASON_DAYS, 3 * SEASON_DAYS]);
    for (const s of SEASONS) {
      expect(seasonAt(firstDayOf(s))).toBe(s);
      expect(seasonAt(firstDayOf(s) + SEASON_DAYS - 0.01)).toBe(s);
    }
    expect(yearDayAt(YEAR_DAYS * TICKS_PER_DAY, 0)).toBe(0);
  });

  it('starts the sandbox in spring and plays all of The Long Dry in summer', () => {
    expect(seasonOf(createWorld('riverbend'))).toBe('spring');
    const dry = createWorld('riverbend', { challenge: 'longDry' });
    for (dry.tick = 0; dry.tick < CHALLENGES.longDry.days * TICKS_PER_DAY; dry.tick += TICKS_PER_DAY)
      expect(seasonOf(dry)).toBe('summer');
  });
});

describe('what a season does', () => {
  it('sets how fast berries regrow, with a drought on top', () => {
    for (const season of SEASONS) {
      const world = createWorld('riverbend', { startSeason: season });
      const normal = regrowthMultiplier(world, 'amber');
      expect(normal).toBe(SEASON_RULES[season].berries);
      applyCommand(world, { type: 'setWeather', weather: 'drought' });
      expect(regrowthMultiplier(world, 'amber')).toBeLessThan(normal);
    }
  });

  it('ripens grain best in autumn and not at all in winter', () => {
    const grown = SEASONS.map((startSeason) => {
      const world = createWorld('riverbend', { startSeason });
      for (const f of world.villages[0]!.fields) f.grain = 0;
      for (let t = 0; t < 4 * TICKS_PER_DAY; t++) growFields(world);
      return world.villages[0]!.fields.reduce((s, f) => s + f.grain, 0);
    });
    const [spring, summer, autumn, winter] = grown as [number, number, number, number];
    expect(winter).toBe(0);
    expect(spring).toBeLessThan(summer);
    expect(summer).toBeLessThan(autumn);
  });

  it('brings cold spells of a day in summer and of days in winter', () => {
    for (const seed of ['riverbend', 'alpha', 'beta']) {
      for (const days of coldSpells(seed, 'summer')) expect(days).toBe(1);
      const winter = coldSpells(seed, 'winter');
      expect(winter.length).toBeGreaterThan(0);
      for (const days of winter) {
        expect(days).toBeGreaterThanOrEqual(2);
        expect(days).toBeLessThanOrEqual(3);
      }
    }
  });

  it("ends a winter's long cold spell with winter, once it has lasted a day, as spring's are fiercer", () => {
    const winterEnds = SEASON_DAYS * TICKS_PER_DAY;
    let cut = 0;
    for (let i = 0; i < 200; i++) {
      const world = createWorld(`edge-${i}`, { startSeason: 'winter' });
      let start = 0;
      for (; world.tick <= winterEnds + 2 * TICKS_PER_DAY; world.tick++) {
        const before = world.sky.kind;
        advanceSky(world);
        if (world.sky.kind === 'cold' && before !== 'cold') start = world.tick;
        if (before !== 'cold' || world.sky.kind === 'cold' || start >= winterEnds) continue;
        const lasted = world.tick - start;
        expect(lasted).toBeGreaterThanOrEqual(TICKS_PER_DAY);
        if (world.tick > winterEnds) expect(lasted).toBe(TICKS_PER_DAY);
        else if (lasted < 2 * TICKS_PER_DAY) {
          expect(world.tick).toBe(winterEnds);
          cut += 1;
        }
      }
    }
    expect(cut).toBeGreaterThan(10);
  });

  it('counts a long cold spell by its days in what villagers have seen of the sky', () => {
    const world = createWorld('riverbend', { startSeason: 'winter' });
    while (world.sky.coldSpells === 0 || world.sky.kind !== 'clear') step(world);
    const sky = world.villagers.find((v) => v.alive)!.mind.beliefs.sky;
    expect(sky.coldSpells).toBe(world.sky.coldSpells);
    expect(sky.coldDays).toBeGreaterThanOrEqual(2 * sky.coldSpells);
    expect(sky.coldDays).toBeLessThanOrEqual(3 * sky.coldSpells);
  });
});
