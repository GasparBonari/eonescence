/**
 * The village's chronicle in words, season by season. Every line is from what
 * the engine wrote down when it happened (src/sim/chronicle.ts), or a count of it.
 */
import {
  DEATH_CAUSES,
  SEASON_DAYS,
  SEASONS,
  TICKS_PER_DAY,
  type Chronicle,
  type ChronicleEntry,
  type Terrain,
  type WorldCommand,
} from '../sim';
import { dayOf, foodName, listText, placePhrase, plural, SEASON_NAMES } from './describe';

/** The label begins the sentence that the text goes on with: "Died" "of cold: Ada (day 12)". */
export interface ChronicleLine {
  label: string;
  tone: 'good' | 'bad' | 'plain';
  text: string;
}
export interface ChronicleSeason {
  /** Seasons since the first spring of the village's calendar. */
  index: number;
  title: string;
  about: string;
  /** Said of a season that killed many, or null. */
  hard: string | null;
  /** How it stood at the end first, then the latest first. */
  lines: ChronicleLine[];
}

/** A season is called hard if this many died in it before their time, and this share of those there at its start. */
const HARD_DEATHS = 3;
const HARD_SHARE = 0.1;

type Entry<K extends ChronicleEntry['kind']> = Extract<ChronicleEntry, { kind: K }>;
const only = <K extends ChronicleEntry['kind']>(entries: readonly ChronicleEntry[], kind: K) =>
  entries.filter((e): e is Entry<K> => e.kind === kind);

/** When it happened. Seasons end and the ill are counted once a day is over, when the tick is already the next day's. */
const at = (e: ChronicleEntry) => (e.kind === 'season' || e.kind === 'outbreak' ? e.tick - 1 : e.tick);

function span(from: number, to: number | null): string {
  if (to === null) return `since day ${from}`;
  return to > from ? `on days ${from}–${to}` : `on day ${from}`;
}

function foundingText({ people, elders }: Entry<'founded'>): string {
  const among = elders > 0 ? `, ${plural(elders, 'elder', 'elders')} among them` : '';
  return `by ${people} people${among}`;
}

function outbreakText({ tick, over, worst: { ill, of } }: Entry<'outbreak'>): string {
  // The first and the last day whose count was that high.
  const from = dayOf(tick - 1);
  const to = over === null ? null : dayOf(over - 1) - 1;
  const when =
    to === null ? `the worst day since day ${from}` : to > from ? `the worst of days ${from}–${to}` : `day ${from}`;
  return `${ill} of ${of} at once on ${when}`;
}

function discoveryText(e: Entry<'discovery'>): string {
  switch (e.what) {
    case 'berry':
      return `fall ill from ${foodName(e.food)}`;
    case 'grain':
      return 'eat grain';
    case 'campfire':
      return 'light the campfire';
    case 'starving':
      return 'find out what starving does';
    case 'collapse':
      return 'find out what running out of energy does';
    case 'illness':
      return 'find out what an illness costs';
    case 'bodies':
      return 'find out that an unburied body makes people ill';
    case 'herb':
      return `find out that ${e.herb} heals`;
  }
}

function actionText(command: WorldCommand): string {
  switch (command.type) {
    case 'placeFood':
      return 'dropped food';
    case 'setWeather':
      return command.weather === 'drought' ? 'brought on a drought' : 'brought back the rain';
    case 'rainBurst':
      return 'used a rain burst';
    case 'thaw':
      return 'used a thaw';
    case 'storm':
      return 'called up a storm';
    case 'addVillager':
      return `sent ${command.name.trim()} to live here`;
  }
}

/** What the player did, the same things together. */
function actionLines(done: readonly Entry<'you'>[], player: string, terrain: Terrain): Dated[] {
  const alike = new Map<string, Entry<'you'>[]>();
  for (const e of done) {
    const what = actionText(e.command);
    alike.set(what, [...(alike.get(what) ?? []), e]);
  }
  return [...alike].map(([what, times]) => {
    const { tick, command } = times.at(-1)!;
    const days = [...new Set(times.map((e) => dayOf(e.tick)))];
    const where = times.length === 1 && command.type === 'placeFood' ? ` ${placePhrase(terrain, command.cell)}` : '';
    const often = times.length === 1 ? '' : ` ${times.length} times`;
    const when = days.length === 1 ? `on day ${days[0]}` : `on days ${listText(days.map(String))}`;
    return { tick, label: player, tone: 'plain', text: `${what}${where}${often} ${when}` };
  });
}

function deathLines(deaths: readonly Entry<'died'>[], nameOf: (id: number) => string): ChronicleLine[] {
  return DEATH_CAUSES.flatMap((cause) => {
    const who = deaths.filter((e) => e.cause === cause).map((e) => `${nameOf(e.id)} (day ${dayOf(e.tick)})`);
    return who.length === 0 ? [] : [{ label: 'Died', tone: 'bad', text: `of ${cause}: ${listText(who)}` }];
  });
}

function birthLines(births: readonly Entry<'born'>[], nameOf: (id: number) => string): ChronicleLine[] {
  if (births.length === 0) return [];
  // Separated by semicolons: every birth names its parents, joined by "and".
  const who = births.map((e) => `${nameOf(e.id)} (day ${dayOf(e.tick)}) to ${listText(e.parents.map(nameOf))}`);
  return [{ label: 'Born', tone: 'good', text: who.join('; ') }];
}

function takenInLines(taken: readonly Entry<'takenIn'>[], nameOf: (id: number) => string): ChronicleLine[] {
  if (taken.length === 0) return [];
  const who = taken.map((e) => `${nameOf(e.id)}, whose parents had died, by ${nameOf(e.by)} (day ${dayOf(e.tick)})`);
  return [{ label: 'Taken in', tone: 'good', text: who.join('; ') }];
}

/** Who moved from where to where. Whoever came to a village that stood empty has a line of their own. */
function movedLines(moved: readonly Entry<'moved'>[], nameOf: (id: number) => string): ChronicleLine[] {
  const ways = new Map<string, string[]>();
  for (const e of moved.filter((e) => !e.again)) {
    const way = `from ${e.from} to ${e.to}`;
    ways.set(way, [...(ways.get(way) ?? []), `${nameOf(e.id)} (day ${dayOf(e.tick)})`]);
  }
  return [...ways].map(([way, who]) => ({ label: 'Moved', tone: 'plain', text: `${way}: ${listText(who)}` }));
}

function returnLines(moved: readonly Entry<'moved'>[], nameOf: (id: number) => string): Dated[] {
  const back = moved.filter((e) => e.again);
  const together = (e: Entry<'moved'>) => back.filter((x) => x.tick === e.tick && x.to === e.to);
  return back
    .filter((e) => together(e)[0] === e)
    .map((e) => ({
      tick: e.tick,
      label: 'Lived in again',
      tone: 'good',
      text: `${e.to}, by ${listText(together(e).map((x) => nameOf(x.id)))} from ${e.from}, on day ${dayOf(e.tick)}`,
    }));
}

function emptiedText({ tick, village, last }: Entry<'emptied'>, nameOf: (id: number) => string): string {
  const fates = last.map((l) => ('to' in l ? `moved to ${l.to}` : `died of ${l.cause}`));
  const who = [...new Set(fates)].map(
    (fate) => `${listText(last.filter((_, i) => fates[i] === fate).map((l) => nameOf(l.id)))} ${fate}`,
  );
  return `${village}, on day ${dayOf(tick)}${who.length > 0 ? `: ${listText(who)}, the last to live there` : ''}`;
}

function weatherText(weather: readonly Entry<'weather'>[]): string {
  const count = (what: string) => weather.filter((e) => e.what === what).length;
  const [cold, storms] = [count('cold'), count('storm')];
  return listText([
    ...(cold > 0 ? [plural(cold, 'cold spell', 'cold spells')] : []),
    ...(storms > 0 ? [plural(storms, 'storm', 'storms')] : []),
    ...weather
      .filter((e) => e.what === 'drought')
      .map((e) => `a drought ${span(dayOf(e.tick), e.over === null ? null : dayOf(e.over - 1))}`),
  ]);
}

function figures(e: Entry<'season'>): ChronicleLine[] {
  const { food, cold, body } = e.fellIll ?? { food: 0, cold: 0, body: 0 };
  const from = [
    food > 0 && `${food} from food`,
    cold > 0 && `${cold} from the cold`,
    body > 0 && `${body} from an unburied body`,
  ].filter((x) => x !== false);
  const heal = e.knows.herbs > 0 ? `. ${e.knows.herbs} of ${e.alive} knew which herb heals` : '';
  return [
    {
      label: 'At its end',
      tone: 'plain',
      text:
        `${e.inCottages} of ${e.alive} lived in cottages. Food left: ${e.berries.amber} amber and ` +
        `${e.berries.violet} violet berries, and ${e.grain} grain in the granary${heal}`,
    },
    ...(e.people && e.people.length > 1
      ? [
          {
            label: 'Lived',
            tone: 'plain' as const,
            text: listText(e.people.map(({ village, people }) => `${people} in ${village}`)),
          },
        ]
      : []),
    ...(from.length > 0
      ? [
          {
            label: 'Ill',
            tone: 'bad' as const,
            text: `${plural(food + cold + body, 'time', 'times')}: ${listText(from)}`,
          },
        ]
      : []),
  ];
}

type Dated = ChronicleLine & { tick: number };

/** The whole chronicle, season by season, oldest first. `player` is who did what the player did. */
export function chronicleSeasons(
  { entries }: Chronicle,
  { tick, firstYearDay, terrain }: { tick: number; firstYearDay: number; terrain: Terrain },
  nameOf: (id: number) => string,
  player: 'You' | 'The player' = 'You',
): ChronicleSeason[] {
  const seasonThen = (t: number) => Math.floor((firstYearDay + t / TICKS_PER_DAY) / SEASON_DAYS);
  const bySeason = new Map<number, ChronicleEntry[]>();
  for (const e of entries) {
    const index = seasonThen(at(e));
    if (!bySeason.has(index)) bySeason.set(index, []);
    bySeason.get(index)!.push(e);
  }
  const droughts = only(entries, 'weather').filter((e) => e.what === 'drought');
  const seasons: ChronicleSeason[] = [];
  let people = 0;
  let cottages = 0;
  for (let index = seasonThen(0); index <= seasonThen(tick); index++) {
    const inIt = bySeason.get(index) ?? [];
    const now = index === seasonThen(tick);
    const deaths = only(inIt, 'died');
    const births = only(inIt, 'born');
    const early = deaths.filter((e) => e.cause !== 'old age').length;
    const [founded] = only(inIt, 'founded');
    const atStart = people + (founded?.people ?? 0);
    const joined = only(inIt, 'you').filter((e) => e.command.type === 'addVillager').length;
    // As it was counted at the end of the season, if it was.
    people = only(inIt, 'season')[0]?.alive ?? atStart + joined + births.length - deaths.length;

    const dated: Dated[] = [
      ...(founded ? [{ tick: 0, label: 'Founded', tone: 'good' as const, text: foundingText(founded) }] : []),
      ...only(inIt, 'newVillage').map((e) => ({
        tick: e.tick,
        label: 'Founded',
        tone: 'good' as const,
        text: `${e.name}, by ${plural(e.people, 'person', 'people')} on day ${dayOf(e.tick)}`,
      })),
      ...returnLines(only(inIt, 'moved'), nameOf),
      ...only(inIt, 'emptied').map((e) => ({
        tick: e.tick,
        label: 'Left empty',
        tone: 'bad' as const,
        text: emptiedText(e, nameOf),
      })),
      ...only(inIt, 'discovery').map((e) => ({
        tick: e.tick,
        label: 'First',
        tone: 'good' as const,
        text: `to ${discoveryText(e)}: ${nameOf(e.by)}, on day ${dayOf(e.tick)}`,
      })),
      ...only(inIt, 'built').map((e) => ({
        tick: e.tick,
        label: 'Built',
        tone: 'good' as const,
        text: `${e.what === 'granary' ? 'the granary' : `cottage ${++cottages}`} on day ${dayOf(e.tick)}: ${nameOf(e.by)} brought the last logs`,
      })),
      ...only(inIt, 'outbreak').map((e) => ({
        tick: e.tick,
        label: 'Ill',
        tone: 'bad' as const,
        text: outbreakText(e),
      })),
      ...actionLines(only(inIt, 'you'), player, terrain),
    ];
    // A drought is told in every season it lasted into.
    const weather = [
      ...only(inIt, 'weather').filter((e) => e.what !== 'drought'),
      ...droughts.filter((e) => seasonThen(e.tick) <= index && seasonThen((e.over ?? tick + 1) - 1) >= index),
    ];

    const from = Math.max(0, index * SEASON_DAYS - firstYearDay) + 1;
    const to = (index + 1) * SEASON_DAYS - firstYearDay;
    seasons.push({
      index,
      title: `${SEASON_NAMES[SEASONS[index % SEASONS.length]!]}, year ${Math.floor(index / SEASONS.length) + 1}`,
      about: now
        ? `Since day ${from} · ${plural(atStart, 'person', 'people')} at its start, ${people} now`
        : `Days ${from}–${to} · ${plural(atStart, 'person', 'people')} at its start, ${people} at its end`,
      hard:
        early >= HARD_DEATHS && early >= atStart * HARD_SHARE
          ? `A hard season: ${early} of ${atStart} died before their time`
          : null,
      lines: [
        ...only(inIt, 'season').flatMap(figures),
        ...birthLines(births, nameOf),
        ...takenInLines(only(inIt, 'takenIn'), nameOf),
        ...deathLines(deaths, nameOf),
        ...movedLines(only(inIt, 'moved'), nameOf),
        ...(weather.length > 0 ? [{ label: 'Weather', tone: 'plain' as const, text: weatherText(weather) }] : []),
        ...dated.sort((a, b) => b.tick - a.tick).map(({ label, tone, text }) => ({ label, tone, text })),
      ],
    });
  }
  return seasons;
}

/** For a village from before there was a chronicle: from when on everything is in it. */
export function sinceText({ since }: Chronicle): string | null {
  if (since === 0) return null;
  return `Everything is written down from day ${dayOf(since)} on. What is told of the time before comes from diaries and the list of what you did, which say nothing of the weather or of who fell ill.`;
}
