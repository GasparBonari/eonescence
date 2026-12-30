import { describe, expect, it } from 'vitest';
import {
  everyDeath,
  everyone,
  SEASON_DAYS,
  standing,
  TICKS_PER_DAY,
  type Chronicle,
  type ChronicleEntry,
} from '../sim';
import { keptVillage } from '../storage/kept/recipe';
import { historyOf, yearTicks } from './history';

const SEASON = SEASON_DAYS * TICKS_PER_DAY;
const YEAR = 4 * SEASON;
const world = keptVillage();
const now = standing(world);
const log = (entries: ChronicleEntry[], since = 0): Chronicle => ({ since, entries, going: {}, fellIll: null });
const founded: ChronicleEntry = { tick: 0, kind: 'founded', people: 50, elders: 6 };
const born = (tick: number): ChronicleEntry => ({ tick, kind: 'born', id: 60, parents: [0, 1] });
const died = (tick: number, cause: 'cold' | 'old age'): ChronicleEntry => ({ tick, kind: 'died', id: 1, cause });
const ended = (tick: number, alive: number): ChronicleEntry => ({ ...now, tick, alive });

describe('the history in figures', () => {
  it('has the births, deaths and people of every season of a real village, and how it stands now', () => {
    const { founders, by, steps } = historyOf(world.chronicle, now, world.firstYearDay);
    const people = everyone(world);
    const deaths = everyDeath(world);
    expect(by).toBe('season');
    expect(founders).toBe(people.filter((p) => !p.parents && !p.created).length);
    expect(steps.map((s) => s.title)).toEqual(['Spring', 'Summer', 'Autumn', 'Winter'].map((s) => `${s}, year 1`));
    steps.forEach((s, k) => {
      const within = (tick: number) => Math.floor(tick / SEASON) === k;
      expect(s.births).toBe(people.filter((p) => p.parents && within(p.born!)).length);
      for (const cause of ['starvation', 'sickness', 'cold', 'old age'] as const)
        expect(s.deaths[cause]).toBe(deaths.filter((d) => d.cause === cause && within(d.tick)).length);
    });
    expect(steps.at(-1)).toMatchObject({ people: world.villagers.filter((v) => v.alive).length, then: now });
    // The same people without the figures of the seasons, as in a village from before there was a chronicle.
    const uncounted = { ...world.chronicle, entries: world.chronicle.entries.filter((e) => e.kind !== 'season') };
    const again = historyOf(uncounted, now, world.firstYearDay).steps;
    expect(again.map((s) => s.people)).toEqual(steps.map((s) => s.people));
    expect(again.map((s) => s.then === null)).toEqual([true, true, true, false]);
  });

  it('is by season for 25 years, then by year, with nothing lost', () => {
    const entries = (years: number) => [
      founded,
      born(5),
      died(SEASON + 5, 'cold'),
      died(2 * SEASON, 'old age'),
      ended(YEAR, 49),
      born((years - 1) * YEAR),
      died(years * YEAR - 1, 'cold'),
    ];
    const seasons = historyOf(log(entries(25)), { ...now, tick: 25 * YEAR }, 0);
    expect([seasons.by, seasons.steps.length]).toEqual(['season', 100]);
    const { by, steps } = historyOf(log(entries(26)), { ...now, tick: 26 * YEAR, alive: 48 }, 0);
    expect([by, steps.length]).toEqual(['year', 26]);
    expect(steps[0]).toMatchObject({
      title: 'Year 1',
      births: 1,
      deaths: { cold: 1, 'old age': 1, sickness: 0, starvation: 0 },
      people: 49,
      then: { tick: YEAR },
    });
    expect(steps[1]).toMatchObject({ births: 0, people: 49, then: null });
    expect(steps[25]).toMatchObject({ title: 'Year 26', births: 1, deaths: { cold: 1 }, people: 48 });
  });

  it('begins with what there is on the first day, and shows a season only once it has begun', () => {
    const at = (tick: number) => historyOf(log([founded]), { ...now, tick, alive: 50 }, 0).steps;
    expect(at(0)).toMatchObject([{ title: 'Spring, year 1', people: 50, births: 0 }]);
    expect(at(SEASON)).toHaveLength(1);
    expect(at(SEASON + 1)).toHaveLength(2);
  });

  it('writes a few years below, evenly spaced', () => {
    expect(yearTicks(1, 1, 6)).toEqual([1]);
    expect(yearTicks(1, 4, 6)).toEqual([1, 2, 3, 4]);
    expect(yearTicks(1, 25, 6)).toEqual([1, 5, 10, 15, 20, 25]);
    expect(yearTicks(1, 100, 6)).toEqual([1, 20, 40, 60, 80, 100]);
    expect(yearTicks(1, 100, 4)).toEqual([1, 50, 100]);
  });
});
