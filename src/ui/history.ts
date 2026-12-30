/** The village's figures over time, for the graphs: from what the chronicle has, and how the village stands now. */
import { DEATH_CAUSES, type Chronicle, type DeathCause, type SeasonFigures } from '../sim';
import { at, seasonName, seasonThen, yearOf } from './chronicleText';

/**
 * With more years than this, a season would be too narrow to see, and a year is one step.
 * shortcut: past some 300 years a year is narrower than a pixel on a phone, make a step ten years then.
 */
const MOST_YEARS_BY_SEASON = 25;

/** A season, or a year if there are many. */
export interface Step {
  year: number;
  /** "Winter, year 3" or "Year 40". */
  title: string;
  births: number;
  deaths: Record<DeathCause, number>;
  /** At its end, or now if it isn't over. */
  people: number;
  /** How everything else stood then. Null for a season from before there was a chronicle. */
  then: SeasonFigures | null;
}

export interface History {
  /** How many founded the first village. */
  founders: number;
  by: 'season' | 'year';
  /** Oldest first. */
  steps: Step[];
}

const none = (): Step['deaths'] => ({ starvation: 0, sickness: 0, cold: 0, 'old age': 0 });

export function historyOf({ entries }: Chronicle, now: SeasonFigures, firstYearDay: number): History {
  const first = seasonThen(0, firstYearDay);
  // A season that begins at this very moment has nothing to show yet.
  const last = seasonThen(Math.max(0, now.tick - 1), firstYearDay);
  const seasons = Array.from({ length: last - first + 1 }, (_, k) => ({
    index: first + k,
    births: 0,
    deaths: none(),
    joined: 0,
    then: null as SeasonFigures | null,
  }));
  let founders = 0;
  for (const e of entries) {
    const season = seasons[seasonThen(at(e), firstYearDay) - first];
    if (!season) continue;
    if (e.kind === 'founded') founders = e.people;
    if (e.kind === 'born') season.births += 1;
    if (e.kind === 'died') season.deaths[e.cause] += 1;
    if (e.kind === 'you' && e.command.type === 'addVillager') season.joined += 1;
    if (e.kind === 'season') season.then = e;
  }
  seasons.at(-1)!.then = now;

  let people = founders;
  const steps = seasons.map(({ index, births, deaths, joined, then }): Step => {
    people = then?.alive ?? people + births + joined - DEATH_CAUSES.reduce((n, cause) => n + deaths[cause], 0);
    return { year: yearOf(index), title: `${seasonName(index)}, year ${yearOf(index)}`, births, deaths, people, then };
  });
  if (yearOf(last) - yearOf(first) < MOST_YEARS_BY_SEASON) return { founders, by: 'season', steps };

  const years: Step[] = [];
  for (const { year, births, deaths, people, then } of steps) {
    if (years.at(-1)?.year !== year)
      years.push({ year, title: `Year ${year}`, births: 0, deaths: none(), people, then });
    const its = years.at(-1)!;
    its.births += births;
    for (const cause of DEATH_CAUSES) its.deaths[cause] += deaths[cause];
    Object.assign(its, { people, then });
  }
  return { founders, by: 'year', steps: years };
}

/** Years to write below the axis: at most so many, evenly spaced, and the first. */
export function yearTicks(from: number, to: number, most: number): number[] {
  const apart = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find((n) => (to - from) / n < most - 1) ?? to;
  const ticks = [from];
  for (let year = apart; year <= to; year += apart) if (year - from >= apart / 2 && year !== from) ticks.push(year);
  return ticks;
}
