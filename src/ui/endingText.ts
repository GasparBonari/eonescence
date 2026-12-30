/**
 * How it ended, once nobody is left alive in any village: how long it lasted, its people, and what they died of.
 * Counted from what the chronicle wrote down, so it is there with the last death and gone when somebody lives here again.
 */
import { SEASON_DAYS, TICKS_PER_DAY, YEAR_DAYS, type Chronicle } from '../sim';
import {
  MANY_DEATHS,
  only,
  seasonName,
  seasonThen,
  together,
  yearOf,
  type ChronicleLine,
  type ChronicleYear,
  type Naming,
  type ToldOf,
} from './chronicleText';
import { dayOf, listText, plural, yearsText } from './describe';

export interface Ending {
  title: string;
  about: string;
  lines: ChronicleLine[];
}

/** Of a step's deaths, a hard season or drought is named if it took at least one in so many. */
const WORTH_NAMING = 4;

function lastedText(days: number): string {
  if (days < YEAR_DAYS) return plural(days, 'day', 'days');
  const seasons = Math.floor((days % YEAR_DAYS) / SEASON_DAYS);
  return `${yearsText(days / YEAR_DAYS)}${seasons > 0 ? ` and ${plural(seasons, 'season', 'seasons')}` : ''}`;
}

/** Null while anybody is alive. `years` is the same chronicle as chronicleYears tells it: it names the hard seasons and droughts. */
export function endingOf(
  { entries }: Chronicle,
  { firstYearDay, villages }: Pick<ToldOf, 'firstYearDay' | 'villages'>,
  years: readonly ChronicleYear[],
  { person, village }: Naming,
  player: 'You' | 'The player' = 'You',
): Ending | null {
  // How many were alive after each tick in which that changed.
  const path: { tick: number; alive: number }[] = [];
  const sent = only(entries, 'you').filter((e) => e.command.type === 'addVillager');
  for (const e of entries) {
    const by =
      e.kind === 'founded' ? e.people : e.kind === 'died' ? -1 : e.kind === 'born' || sent.some((s) => s === e) ? 1 : 0;
    const before = path.at(-1);
    const alive = (before?.alive ?? 0) + by;
    if (before?.tick === e.tick) before.alive = alive;
    else if (by !== 0) path.push({ tick: e.tick, alive });
  }
  const end = path.at(-1);
  if (!end || end.alive > 0) return null;

  const yearAt = (tick: number) => yearOf(seasonThen(tick, firstYearDay));
  const births = only(entries, 'born');
  const deaths = only(entries, 'died');
  const line = (label: string, tone: ChronicleLine['tone'], text: string): ChronicleLine => {
    return { label, tone, text, subject: 'people' };
  };
  const sentText = (n: number) => `${player === 'You' ? 'you' : 'the player'} sent ${n}`;

  const most = Math.max(...path.map((p) => p.alive));
  const lastWith = (people: number) => path.filter((p) => p.alive >= people).at(-1)!;
  const settlers = only(entries, 'founded').reduce((n, e) => n + e.people, 0);
  const lines = [
    line(
      'Here lived',
      'plain',
      `${settlers + births.length + sent.length} people: ${listText([
        `${settlers} came from elsewhere`,
        ...(births.length > 0 ? [`${births.length} ${births.length === 1 ? 'was' : 'were'} born here`] : []),
        ...(sent.length > 0 ? [sentText(sent.length)] : []),
      ])}. The most at once were ${most}, for the last time in year ${yearAt(lastWith(most).tick)}`,
    ),
  ];

  const hard = years
    .flatMap((y) => y.seasons)
    .flatMap((s) => s.lines)
    .filter((l) => l.dead);
  // From the most there ever were to half of them, to a quarter, to nobody.
  const marks = [...[1, 2, 4].map((part) => lastWith(most / part)), end];
  for (const [k, to] of marks.entries()) {
    const from = marks[k - 1];
    if (!from || from === to) continue;
    const inIt = (e: { tick: number }) => e.tick > from.tick && e.tick <= to.tick;
    const died = deaths.filter(inIt);
    const born = births.filter(inIt).length;
    const joined = sent.filter(inIt).length;
    const causes = together(died, (e) => e.cause).sort((a, b) => b.length - a.length);
    // A drought and a season can hold the same deaths, and both say something about them.
    const worst = hard
      .map(({ label, dead }) => ({ label, n: died.filter((e) => dead!.includes(e.id)).length }))
      .filter(({ n }) => n >= MANY_DEATHS.people && n * WORTH_NAMING >= died.length)
      .sort((a, b) => b.n - a.n)
      .slice(0, 2)
      .map(({ label, n }, i) => `${n} ${i === 0 ? 'of them ' : ''}in ${label.replace('The', 'the').replace(',', '')}`);
    const [first, last] = [died[0]!.tick, to.tick];
    const when =
      yearAt(first) < yearAt(last)
        ? `in years ${yearAt(first)}–${yearAt(last)}`
        : `${dayOf(first) < dayOf(last) ? `on days ${dayOf(first)}–${dayOf(last)}` : `on day ${dayOf(last)}`}, in year ${yearAt(last)}`;
    const of =
      causes.length === 1
        ? ` of ${died[0]!.cause}`
        : `: ${listText(causes.map((same) => `${same.length} of ${same[0]!.cause}`))}`;
    const came = `${born === 0 ? 'Nobody' : plural(born, 'child', 'children')} ${born > 1 ? 'were' : 'was'} born`;
    lines.push(
      line(
        `From ${plural(from.alive, 'person', 'people')} to ${to.alive === 0 ? 'nobody' : to.alive}`,
        'bad',
        `${when}: ${died.length} died${of}${worst.length > 0 ? `, ${listText(worst)}` : ''}. ${came}${joined > 0 ? `, and ${sentText(joined)}` : ''}`,
      ),
    );
  }

  const child = births.at(-1);
  if (child) {
    const then = path.filter((p) => p.tick <= child.tick).at(-1)!.alive;
    const after = yearsText((end.tick - child.tick) / (TICKS_PER_DAY * YEAR_DAYS));
    lines.push(
      line(
        'The last child',
        'plain',
        `was ${person(child.id)}, born on day ${dayOf(child.tick)}, when ${plural(then, 'person', 'people')} lived here. In the ${after} after that nobody was born`,
      ),
    );
  }
  const empty = path.flatMap((p, k) =>
    p.alive === 0 && p !== end ? [`from day ${dayOf(p.tick)} to day ${dayOf(path[k + 1]!.tick)}`] : [],
  );
  if (empty.length > 0) lines.push(line('Nobody', 'plain', `lived here ${listText(empty)}`));
  if (villages.length > 1) {
    const left = together(only(entries, 'emptied'), (e) => e.village).map((times) => times.at(-1)!);
    const days = left.sort((a, b) => a.tick - b.tick).map((e) => `${village(e.village)} on day ${dayOf(e.tick)}`);
    if (days.length > 0) lines.push(line('Left empty', 'plain', `for good: ${listText(days)}`));
  }
  const last = deaths.slice(-3).map((e) => `${person(e.id)} of ${e.cause} (day ${dayOf(e.tick)})`);
  lines.push(line('The last', 'plain', `to die ${last.length === 1 ? 'was' : 'were'} ${listText(last)}`));

  const season = seasonThen(end.tick, firstYearDay);
  return {
    title: `The end of ${villages.length === 1 ? villages[0]!.name : villages.length === 2 ? 'both villages' : `all ${villages.length} villages`}`,
    about: `After ${lastedText(dayOf(end.tick))}, on day ${dayOf(end.tick)}, in the ${seasonName(season).toLowerCase()} of year ${yearOf(season)}`,
    lines,
  };
}
