/**
 * The village's chronicle in words, year by year and season by season. Every line is from what
 * the engine wrote down when it happened (src/sim/chronicle.ts), or a count of it.
 */
import {
  DEATH_CAUSES,
  SEASON_DAYS,
  SEASONS,
  TICKS_PER_DAY,
  type Chronicle,
  type ChronicleEntry,
  type Founding,
  type Person,
  type Terrain,
  type VillagePlaces,
} from '../sim';
import { dayOf, foodName, listText, placePhrase, plural, SEASON_NAMES } from './describe';

/** What the lines can be sifted by. */
export type Subject = 'people' | 'buildings' | 'disasters' | 'knowledge' | 'you';

/** The label begins the sentence that the text goes on with: "Died" "of cold: Ada (day 12)". */
export interface ChronicleLine {
  label: string;
  tone: 'good' | 'bad' | 'plain';
  text: string;
  /** Null for the figures at the end of a season. */
  subject: Subject | null;
  /** The label and the text are the name of an event. */
  named?: true;
  /** Of a hard season or drought with a name: who died in it, by id. */
  dead?: readonly number[];
}
export interface ChronicleSeason {
  /** Seasons since the first spring of the village's calendar. */
  index: number;
  title: string;
  about: string;
  /** How it stood at the end first, then the latest first. */
  lines: ChronicleLine[];
}
export interface ChronicleYear {
  /** Counted from 1, and the last of them: years in which nobody lived here any more are one. */
  year: number;
  until: number;
  about: string;
  /** The big events in a few lines, one for each kind. Outbreaks of illness aren't: they come every year. */
  big: ChronicleLine[];
  /** Everything that is written down, oldest season first. */
  seasons: ChronicleSeason[];
}

/** How a line names people and places. The page makes links of them. */
export interface Naming {
  person: (id: number) => string;
  village: (name: string) => string;
  /** A building or another spot, in words that say what is there. */
  spot: (cell: number, words: string) => string;
}
export const inWords = (person: Naming['person']): Naming => ({ person, village: (v) => v, spot: (_, words) => words });

/** What the page knows of the world the chronicle is of. */
export interface ToldOf {
  tick: number;
  firstYearDay: number;
  terrain: Terrain;
  /** By number, as they are now. */
  villages: readonly { name: string; places: VillagePlaces }[];
  people: readonly Pick<Person, 'id' | 'name' | 'created'>[];
  foundings: readonly (Founding | null)[];
}

/**
 * What is remembered by a name: a season in which so many died before their time, or were born, and at least one for
 * every so many there at its start; and a drought in which as many starved as die in such a season.
 */
export const MANY_DEATHS = { people: 3, oneIn: 10 };
export const MANY_BIRTHS = { people: 5, oneIn: 10 };
const isMany = (n: number, of: number, { people, oneIn }: typeof MANY_DEATHS) => n >= people && n * oneIn >= of;

type Entry<K extends ChronicleEntry['kind']> = Extract<ChronicleEntry, { kind: K }>;
export const only = <K extends ChronicleEntry['kind']>(entries: readonly ChronicleEntry[], kind: K) =>
  entries.filter((e): e is Entry<K> => e.kind === kind);

/** How many came with the world, by this entry: to the first village, or to another that was there from the start. */
export const settlersIn = (e: ChronicleEntry): number =>
  e.kind === 'founded' || (e.kind === 'newVillage' && e.tick === 0) ? e.people : 0;

/** When it happened. Seasons end and the ill are counted once a day is over, when the tick is already the next day's. */
export const at = (e: ChronicleEntry) => (e.kind === 'season' || e.kind === 'outbreak' ? e.tick - 1 : e.tick);

function span(from: number, to: number | null): string {
  if (to === null) return `since day ${from}`;
  return to > from ? `on days ${from}–${to}` : `on day ${from}`;
}

/** What every line needs besides its entry. */
interface Telling extends ToldOf {
  name: Naming;
  /** Who did what the player did. */
  player: 'You' | 'The player';
  /** Where it happened, or null where it can't be told or there was only ever one village. */
  villageOf: (e: { tick: number; village?: string }) => string | null;
  /** Who starved while a drought lasted. */
  starvedIn: (drought: Entry<'weather'>) => readonly Entry<'died'>[];
}

/** Up to when there was one village, everything happened there, also where that isn't written down. */
function whereabouts(entries: readonly ChronicleEntry[], villages: ToldOf['villages']): Telling['villageOf'] {
  if (villages.length < 2) return () => null;
  const second = only(entries, 'newVillage')[0]?.tick ?? Infinity;
  return ({ tick, village }) => village ?? (tick < second ? villages[0]!.name : null);
}

/** " in Oakford", or nothing. */
function inVillage(e: { tick: number; village?: string }, { villageOf, name }: Telling): string {
  const village = villageOf(e);
  return village === null ? '' : ` in ${name.village(village)}`;
}

const onDay = (e: { tick: number }) => `(day ${dayOf(e.tick)})`;

/** Entries that share something, in the order the first of each came. */
export function together<E>(entries: readonly E[], by: (e: E) => string): E[][] {
  const groups = new Map<string, E[]>();
  for (const e of entries) {
    const key = by(e);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(e);
  }
  return [...groups.values()];
}

function foundingText({ people, elders }: Entry<'founded'>, { villages, name }: Telling): string {
  const among = elders > 0 ? `, ${plural(elders, 'elder', 'elders')} among them` : '';
  return `${name.village(villages[0]!.name)}, by ${people} people${among}`;
}

function newVillageText(e: Entry<'newVillage'>, { villages, foundings, name }: Telling): string {
  const by = foundings[villages.findIndex((v) => v.name === e.name)]?.by ?? [];
  const more = e.people - by.length;
  const who =
    by.length === 0 || e.tick === 0
      ? plural(e.people, 'person', 'people')
      : `${listText(by.map(name.person))}${more > 0 ? `, with ${more} more on their way there,` : ''}`;
  return `${name.village(e.name)}, by ${who} on day ${dayOf(e.tick)}`;
}

function outbreakText({ tick, over, worst: { ill, of } }: Entry<'outbreak'>): string {
  // The first and the last day whose count was that high.
  const from = dayOf(tick - 1);
  const to = over === null ? null : dayOf(over - 1) - 1;
  const when =
    to === null ? `the worst day since day ${from}` : to > from ? `the worst of days ${from}–${to}` : `day ${from}`;
  return `${ill} of ${of} at once on ${when}`;
}

export function discoveryText(e: Entry<'discovery'>): string {
  switch (e.what) {
    case 'berry':
      return `fall ill from ${foodName(e.food)}`;
    case 'grain':
      return 'eat grain';
    case 'fish':
      return 'catch a fish';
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
    case 'catching':
      return 'catch an illness from somebody else';
    case 'herb':
      return `find out that ${e.herb} heals`;
  }
}

function builtText(e: Entry<'built'>, telling: Telling): string {
  const { villages, name } = telling;
  const village = villages.length === 1 ? villages[0] : villages.find((v) => v.name === telling.villageOf(e));
  const building = e.what === 'cottage' ? village?.places.plots[e.plot] : village?.places.granary;
  const cell = e.what === 'bridge' ? e.cell : building?.cell;
  const words = { granary: 'the granary', cottage: 'a cottage', bridge: 'a bridge' }[e.what];
  const what = cell === undefined ? words : name.spot(cell, words);
  return `${what}${inVillage(e, telling)} on day ${dayOf(e.tick)}: ${name.person(e.by)} brought the last logs`;
}

/** "a field in Oakford on day 40: Ada and Bo dug for it". Of bushes the chronicle has only each village's first. */
function plantedText(e: Entry<'planted'>, telling: Telling): string {
  const what = e.food ? `the first bush, of ${foodName(e.food)},` : 'a field';
  // A field may take sixteen people.
  const named = e.by.length > 4 ? 3 : e.by.length;
  const others = e.by.length > named ? [`${e.by.length - named} others`] : [];
  const who = listText([...e.by.slice(0, named).map(telling.name.person), ...others]);
  return `${what}${inVillage(e, telling)} on day ${dayOf(e.tick)}: ${who} dug for it`;
}

/**
 * "a field in Oakford on day 203: 190 portions had been reaped there since day 14, and it bears half as much as fresh
 * ground. 41 people lived there with 2 fields, and had planted no bushes". Or, when it is whole again, how little was reaped.
 */
function soilText(e: Entry<'soil'>, telling: Telling): string {
  const field = `${telling.name.spot(e.cell, 'a field')}${inVillage(e, telling)} on day ${dayOf(e.tick)}`;
  const since = `reaped there since day ${dayOf(e.since)}`;
  if (!e.worn)
    return `${field}: only ${plural(e.portions, 'portion was', 'portions were')} ${since}, and it bears as much as fresh ground again`;
  const planted = e.bushes === 0 ? 'no bushes' : plural(e.bushes, 'bush', 'bushes');
  return `${field}: ${plural(e.portions, 'portion', 'portions')} had been ${since}, and it bears half as much as fresh ground. ${plural(e.people, 'person', 'people')} lived there with ${plural(e.fields, 'field', 'fields')}, and had planted ${planted}`;
}

const soilLabel = (worn: boolean) => (worn ? 'Wore out' : 'Rested');

/**
 * "the pool by Oakford on day 44: 71 fish had been caught there since day 5, and a quarter of what it holds was left.
 * 41 people lived in the village". Or, when it has recovered, how few were caught.
 */
function poolText(e: Entry<'pool'>, { name }: Telling): string {
  const pool = `${name.spot(e.cell, 'the pool')} ${e.village === null ? 'where nobody lives' : `by ${name.village(e.village)}`} on day ${dayOf(e.tick)}`;
  const since = `caught there since day ${dayOf(e.since)}`;
  if (!e.few)
    return `${pool}: only ${plural(e.portions, 'fish was', 'fish were')} ${since}, and it is three quarters full again`;
  const lived = e.village === null ? '' : `. ${plural(e.people, 'person', 'people')} lived in the village`;
  return `${pool}: ${e.portions} fish had been ${since}, and a quarter of what it holds was left${lived}`;
}

const poolLabel = (few: boolean) => (few ? 'Fished out' : 'Recovered');

function actionText({ command }: Entry<'you'>, { people, name }: Telling): string {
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
    case 'addVillager': {
      const who = people.find((p) => p.created && p.name === command.name.trim());
      return `sent ${who ? name.person(who.id) : command.name.trim()} to live here`;
    }
  }
}

/** What the player did, the same things together. */
function actionLines(done: readonly Entry<'you'>[], telling: Telling): Dated[] {
  const { name, terrain, player } = telling;
  return together(done, (e) => actionText(e, telling)).map((times) => {
    const last = times.at(-1)!;
    const days = [...new Set(times.map((e) => dayOf(e.tick)))].map(String);
    const drops = times.flatMap(({ tick, command }) =>
      command.type === 'placeFood'
        ? [`${name.spot(command.cell, placePhrase(terrain, command.cell))} ${onDay({ tick })}`]
        : [],
    );
    const text =
      drops.length > 0
        ? `dropped food ${listText(drops)}`
        : `${actionText(last, telling)}${times.length === 1 ? '' : ` ${times.length} times`} on ${days.length === 1 ? 'day' : 'days'} ${listText(days)}`;
    return { tick: last.tick, label: player, tone: 'plain', text, subject: 'you' };
  });
}

function deathLines(deaths: readonly Entry<'died'>[], telling: Telling): ChronicleLine[] {
  return DEATH_CAUSES.flatMap((cause) =>
    together(
      deaths.filter((e) => e.cause === cause),
      (e) => inVillage(e, telling),
    ).map((who): ChronicleLine => {
      const names = who.map((e) => `${telling.name.person(e.id)} ${onDay(e)}`);
      const text = `of ${cause}${inVillage(who[0]!, telling)}: ${listText(names)}`;
      return { label: 'Died', tone: 'bad', text, subject: 'people' };
    }),
  );
}

function birthLines(births: readonly Entry<'born'>[], telling: Telling): ChronicleLine[] {
  const { person } = telling.name;
  return together(births, (e) => inVillage(e, telling)).map((born) => {
    // Separated by semicolons: every birth names its parents, joined by "and".
    const who = born.map((e) => `${person(e.id)} ${onDay(e)} to ${listText(e.parents.map(person))}`);
    const where = inVillage(born[0]!, telling);
    return { label: 'Born', tone: 'good', text: `${where && `${where.trim()}: `}${who.join('; ')}`, subject: 'people' };
  });
}

function takenInLines(taken: readonly Entry<'takenIn'>[], telling: Telling): ChronicleLine[] {
  if (taken.length === 0) return [];
  const { person } = telling.name;
  const who = taken.map(
    (e) => `${person(e.id)}, whose parents had died, by ${person(e.by)}${inVillage(e, telling)} ${onDay(e)}`,
  );
  return [{ label: 'Taken in', tone: 'good', text: who.join('; '), subject: 'people' }];
}

/** Who moved from where to where. Whoever came to a village that stood empty has a line of their own. */
function movedLines(moved: readonly Entry<'moved'>[], { name }: Telling): ChronicleLine[] {
  return together(
    moved.filter((e) => !e.again),
    (e) => `from ${name.village(e.from)} to ${name.village(e.to)}`,
  ).map((who) => {
    const { from, to } = who[0]!;
    const names = listText(who.map((e) => `${name.person(e.id)} ${onDay(e)}`));
    const text = `from ${name.village(from)} to ${name.village(to)}: ${names}`;
    return { label: 'Moved', tone: 'plain', text, subject: 'people' };
  });
}

function returnLines(moved: readonly Entry<'moved'>[], { name }: Telling): Dated[] {
  return together(
    moved.filter((e) => e.again),
    (e) => `${e.tick} ${e.to}`,
  ).map((who) => {
    const { tick, from, to } = who[0]!;
    const names = listText(who.map((x) => name.person(x.id)));
    const text = `${name.village(to)}, by ${names} from ${name.village(from)}, on day ${dayOf(tick)}`;
    return { tick, label: 'Lived in again', tone: 'good', text, subject: 'people' };
  });
}

function emptiedText({ tick, village, last }: Entry<'emptied'>, { name }: Telling): string {
  const fate = (l: (typeof last)[number]) => ('to' in l ? `moved to ${name.village(l.to)}` : `died of ${l.cause}`);
  const who = together(last, fate).map((same) => `${listText(same.map((l) => name.person(l.id)))} ${fate(same[0]!)}`);
  return `${name.village(village)}, on day ${dayOf(tick)}${who.length > 0 ? `: ${listText(who)}, the last to live there` : ''}`;
}

const droughtDays = (e: Entry<'weather'>) => span(dayOf(e.tick), e.over === null ? null : dayOf(e.over - 1));

function weatherText(weather: readonly Entry<'weather'>[]): string {
  const count = (what: string) => weather.filter((e) => e.what === what).length;
  const [cold, storms] = [count('cold'), count('storm')];
  return listText([
    ...(cold > 0 ? [plural(cold, 'cold spell', 'cold spells')] : []),
    ...(storms > 0 ? [plural(storms, 'storm', 'storms')] : []),
    ...weather.filter((e) => e.what === 'drought').map((e) => `a drought ${droughtDays(e)}`),
  ]);
}

function figures(e: Entry<'season'>, { name }: Telling): ChronicleLine[] {
  const { food, cold, body, person } = e.fellIll ?? { food: 0, cold: 0, body: 0, person: 0 };
  const from = [
    food > 0 && `${food} from food`,
    cold > 0 && `${cold} from the cold`,
    body > 0 && `${body} from an unburied body`,
    person > 0 && `${person} from each other`,
  ].filter((x) => x !== false);
  const heal = e.knows.herbs > 0 ? `. ${e.knows.herbs} of ${e.alive} knew which herb heals` : '';
  const lines: ChronicleLine[] = [
    {
      label: 'At its end',
      tone: 'plain',
      text:
        `${e.inCottages} of ${e.alive} lived in cottages. Food left: ${e.berries.amber} amber and ` +
        `${e.berries.violet} violet berries, ${e.fish === undefined ? '' : `${e.fish} fish `}and ${e.grain} grain in the granary${heal}`,
      subject: null,
    },
  ];
  if (e.people && e.people.length > 1) {
    const lived = listText(e.people.map(({ village, people }) => `${people} in ${name.village(village)}`));
    lines.push({ label: 'Lived', tone: 'plain', text: lived, subject: 'people' });
  }
  if (from.length > 0) {
    const text = `${plural(food + cold + body + person, 'time', 'times')}: ${listText(from)}`;
    lines.push({ label: 'Ill', tone: 'bad', text, subject: 'disasters' });
  }
  return lines;
}

type Dated = ChronicleLine & { tick: number };

/** What happened to whole villages: that they began, stood empty, or were lived in again. */
function villageLines(entries: readonly ChronicleEntry[], telling: Telling): Dated[] {
  return [
    ...only(entries, 'founded').map((e): Dated => {
      return { tick: 0, label: 'Founded', tone: 'good', text: foundingText(e, telling), subject: 'people' };
    }),
    ...only(entries, 'newVillage').map((e): Dated => {
      return { tick: e.tick, label: 'Founded', tone: 'good', text: newVillageText(e, telling), subject: 'people' };
    }),
    ...returnLines(only(entries, 'moved'), telling),
    ...only(entries, 'emptied').map((e): Dated => {
      return { tick: e.tick, label: 'Left empty', tone: 'bad', text: emptiedText(e, telling), subject: 'people' };
    }),
  ];
}

const latestFirst = (lines: Dated[]): ChronicleLine[] =>
  lines.sort((a, b) => b.tick - a.tick).map(({ label, tone, text, subject }) => ({ label, tone, text, subject }));

interface Season extends ChronicleSeason {
  entries: ChronicleEntry[];
  /** How many lived there at its start, and at its end or now. */
  people: [number, number];
  /** The names of what happened in it: many deaths, many births, droughts that began in it. */
  names: ChronicleLine[];
  /** Those droughts. */
  namedDroughts: Entry<'weather'>[];
}

function seasonOf(index: number, inIt: ChronicleEntry[], before: number, telling: Telling): Season {
  const { tick, firstYearDay } = telling;
  const now = index === seasonThen(tick, firstYearDay);
  const deaths = only(inIt, 'died');
  const births = only(inIt, 'born');
  const atStart = before + inIt.reduce((n, e) => n + settlersIn(e), 0);
  const joined = only(inIt, 'you').filter((e) => e.command.type === 'addVillager').length;
  // As it was counted at the end of the season, if it was.
  const people = only(inIt, 'season')[0]?.alive ?? atStart + joined + births.length - deaths.length;
  const weather = only(inIt, 'weather');
  const namedDroughts = weather.filter(
    (e) =>
      e.what === 'drought' &&
      seasonThen(e.tick, firstYearDay) === index &&
      isMany(telling.starvedIn(e).length, atStart, MANY_DEATHS),
  );
  const names = [
    ...seasonNames(index, deaths, births.length, atStart, now),
    ...namedDroughts.map((e) => droughtName(e, yearOf(index), telling)),
  ];

  const dated: Dated[] = [
    ...villageLines(inIt, telling),
    ...only(inIt, 'discovery').map((e): Dated => {
      const text = `to ${discoveryText(e)}: ${telling.name.person(e.by)}${inVillage(e, telling)}, on day ${dayOf(e.tick)}`;
      return { tick: e.tick, label: 'First', tone: 'good', text, subject: 'knowledge' };
    }),
    ...only(inIt, 'built').map((e): Dated => {
      return { tick: e.tick, label: 'Built', tone: 'good', text: builtText(e, telling), subject: 'buildings' };
    }),
    ...only(inIt, 'planted').map((e): Dated => {
      const label = e.food ? 'Planted' : 'Cleared';
      return { tick: e.tick, label, tone: 'good', text: plantedText(e, telling), subject: 'buildings' };
    }),
    ...only(inIt, 'soil').map((e): Dated => {
      const tone = e.worn ? 'bad' : 'good';
      return { tick: e.tick, label: soilLabel(e.worn), tone, text: soilText(e, telling), subject: 'buildings' };
    }),
    ...only(inIt, 'pool').map((e): Dated => {
      const tone = e.few ? 'bad' : 'good';
      return { tick: e.tick, label: poolLabel(e.few), tone, text: poolText(e, telling), subject: 'buildings' };
    }),
    ...only(inIt, 'outbreak').map((e): Dated => {
      return { tick: e.tick, label: 'Ill', tone: 'bad', text: outbreakText(e), subject: 'disasters' };
    }),
    ...actionLines(only(inIt, 'you'), telling),
  ];
  const lines: ChronicleLine[] = [
    ...names,
    ...only(inIt, 'season').flatMap((e) => figures(e, telling)),
    ...birthLines(births, telling),
    ...takenInLines(only(inIt, 'takenIn'), telling),
    ...deathLines(deaths, telling),
    ...movedLines(only(inIt, 'moved'), telling),
  ];
  if (weather.length > 0)
    lines.push({ label: 'Weather', tone: 'plain', text: weatherText(weather), subject: 'disasters' });

  const from = Math.max(0, index * SEASON_DAYS - firstYearDay) + 1;
  const to = (index + 1) * SEASON_DAYS - firstYearDay;
  return {
    index,
    title: `${seasonName(index)}, year ${yearOf(index)}`,
    about: now
      ? `Since day ${from} · ${plural(atStart, 'person', 'people')} at its start, ${people} now`
      : `Days ${from}–${to} · ${plural(atStart, 'person', 'people')} at its start, ${people} at its end`,
    lines: [...lines, ...latestFirst(dated)],
    entries: inIt,
    people: [atStart, people],
    names,
    namedDroughts,
  };
}

/** "The winter of year 12," "when 9 died before their time: 7 of cold and 2 of starvation". */
function seasonNames(
  index: number,
  deaths: readonly Entry<'died'>[],
  births: number,
  atStart: number,
  now: boolean,
): ChronicleLine[] {
  const label = `The ${seasonName(index).toLowerCase()} of year ${yearOf(index)},`;
  const soFar = now ? ' so far' : '';
  const early = deaths.filter((e) => e.cause !== 'old age');
  const names: ChronicleLine[] = [];
  if (isMany(early.length, atStart, MANY_DEATHS)) {
    const causes = together(early, (e) => e.cause).sort((a, b) => b.length - a.length);
    const text =
      causes.length === 1
        ? `when ${early.length} died of ${early[0]!.cause}${soFar}`
        : `when ${early.length} died before their time${soFar}: ${listText(causes.map((same) => `${same.length} of ${same[0]!.cause}`))}`;
    names.push({ label, tone: 'bad', text, subject: 'disasters', named: true, dead: early.map((e) => e.id) });
  }
  if (isMany(births, atStart, MANY_BIRTHS)) {
    const text = `when ${births} children were born${soFar}`;
    names.push({ label, tone: 'good', text, subject: 'people', named: true });
  }
  return names;
}

function droughtName(e: Entry<'weather'>, year: number, { starvedIn }: Telling): ChronicleLine {
  const starved = starvedIn(e);
  const text = `when ${starved.length} died of starvation${e.over === null ? ' so far' : ''}, ${droughtDays(e)}`;
  const dead = starved.map((s) => s.id);
  return { label: `The drought of year ${year},`, tone: 'bad', text, subject: 'disasters', named: true, dead };
}

export const seasonThen = (tick: number, firstYearDay: number) =>
  Math.floor((firstYearDay + tick / TICKS_PER_DAY) / SEASON_DAYS);
export const seasonName = (index: number) => SEASON_NAMES[SEASONS[index % SEASONS.length]!];
export const yearOf = (index: number) => Math.floor(index / SEASONS.length) + 1;

/** Nobody lived there, and there was nothing but weather. */
const isDeserted = ({ people, entries }: Season) =>
  people[0] === 0 && people[1] === 0 && entries.every((e) => e.kind === 'season' || e.kind === 'weather');

/** The big events of a year, a line for each kind. What happened several times is counted. */
function bigLines(seasons: readonly Season[], telling: Telling): ChronicleLine[] {
  const entries = seasons.flatMap((s) => s.entries);
  const lines = latestFirst(villageLines(entries, telling));
  const add = (subject: Subject, label: string, tone: ChronicleLine['tone'], text: string) =>
    lines.push({ label, tone, text, subject });

  lines.push(...seasons.flatMap((s) => s.names).reverse());
  // It is told in every season it lasted into, so more than once in a year.
  const droughts = new Set(only(entries, 'weather').filter((e) => e.what === 'drought'));
  for (const e of seasons.flatMap((s) => s.namedDroughts)) droughts.delete(e);
  if (droughts.size > 0) add('disasters', 'Drought', 'bad', listText([...droughts].map(droughtDays)));
  const built = only(entries, 'built');
  const cottages = built.filter((e) => e.what === 'cottage').length;
  const bridges = built.filter((e) => e.what === 'bridge').length;
  if (built.length === 1) add('buildings', 'Built', 'good', builtText(built[0]!, telling));
  if (built.length > 1)
    add(
      'buildings',
      'Built',
      'good',
      listText([
        ...built.filter((e) => e.what === 'granary').map((e) => `the granary${inVillage(e, telling)}`),
        ...(cottages > 0 ? [plural(cottages, 'cottage', 'cottages')] : []),
        ...(bridges > 0 ? [plural(bridges, 'bridge', 'bridges')] : []),
      ]),
    );
  const planted = only(entries, 'planted');
  const fields = planted.filter((e) => e.crop === 'field').length;
  if (fields > 0) add('buildings', 'Cleared', 'good', plural(fields, 'field', 'fields'));
  for (const e of planted) if (e.food) add('buildings', 'Planted', 'good', plantedText(e, telling));
  for (const worn of [true, false]) {
    const tired = only(entries, 'soil').filter((e) => e.worn === worn).length;
    if (tired > 0) add('buildings', soilLabel(worn), worn ? 'bad' : 'good', plural(tired, 'field', 'fields'));
    const pools = only(entries, 'pool').filter((e) => e.few === worn).length;
    if (pools > 0)
      add(
        'buildings',
        poolLabel(worn),
        worn ? 'bad' : 'good',
        plural(pools, 'pool in the river', 'pools in the river'),
      );
  }
  const found = only(entries, 'discovery');
  if (found.length > 0) add('knowledge', 'First', 'good', `to ${listText(found.map(discoveryText))}`);
  const done = together(only(entries, 'you'), (e) => actionText(e, telling));
  if (done.length > 0)
    add(
      'you',
      telling.player,
      'plain',
      listText(
        done.map((times) => `${actionText(times[0]!, telling)}${times.length > 1 ? ` ${times.length} times` : ''}`),
      ),
    );
  return lines;
}

/** The whole chronicle, year by year, oldest first. `player` is who did what the player did. */
export function chronicleYears(
  { entries }: Chronicle,
  world: ToldOf,
  name: Naming,
  player: Telling['player'] = 'You',
): ChronicleYear[] {
  const { tick, firstYearDay } = world;
  const starved = only(entries, 'died').filter((e) => e.cause === 'starvation');
  const telling: Telling = {
    ...world,
    name,
    player,
    villageOf: whereabouts(entries, world.villages),
    starvedIn: ({ tick: from, over }) => starved.filter((e) => e.tick >= from && e.tick < (over ?? Infinity)),
  };
  const last = seasonThen(tick, firstYearDay);
  const first = seasonThen(0, firstYearDay);
  const bySeason: ChronicleEntry[][] = Array.from({ length: last - first + 1 }, () => []);
  for (const e of entries) {
    const from = seasonThen(at(e), firstYearDay);
    // A drought is told in every season it lasted into.
    const to = e.kind === 'weather' && e.what === 'drought' ? seasonThen((e.over ?? tick + 1) - 1, firstYearDay) : from;
    for (let index = from; index <= to; index++) bySeason[index - first]!.push(e);
  }
  const seasons: Season[] = [];
  for (const [k, inIt] of bySeason.entries())
    seasons.push(seasonOf(first + k, inIt, seasons.at(-1)?.people[1] ?? 0, telling));

  const rows: Season[][] = [];
  for (const inYear of together(seasons, (s) => String(yearOf(s.index)))) {
    const before = rows.at(-1);
    if (before?.every(isDeserted) && inYear.every(isDeserted)) before.push(...inYear);
    else rows.push(inYear);
  }
  return rows.map((inIt) => {
    const [begins, ends] = [inIt[0]!, inIt.at(-1)!];
    const [year, until] = [yearOf(begins.index), yearOf(ends.index)];
    const now = until === yearOf(last);
    const from = Math.max(0, (year - 1) * SEASONS.length * SEASON_DAYS - firstYearDay) + 1;
    const to = until * SEASONS.length * SEASON_DAYS - firstYearDay;
    const of = (kind: 'born' | 'died') => inIt.reduce((n, s) => n + only(s.entries, kind).length, 0);
    const lived =
      `${plural(begins.people[0], 'person', 'people')} at its start, ${ends.people[1]} ${now ? 'now' : 'at its end'} · ` +
      `${of('born')} born, ${of('died')} died`;
    return {
      year,
      until,
      about: `${now ? `Since day ${from}` : `Days ${from}–${to}`} · ${inIt.every(isDeserted) ? 'Nobody lived here any more' : lived}`,
      big: bigLines(inIt, telling),
      seasons: inIt.map(({ index, title, about, lines }) => ({ index, title, about, lines })),
    };
  });
}

/** What gets a name, for the page. */
export function namedText(): string {
  const many = ({ people, oneIn }: typeof MANY_DEATHS, who: string) =>
    `at least ${people} ${who}, and one for every ${oneIn} who lived there at its start`;
  return (
    `A season has a name if many died in it before their time (${many(MANY_DEATHS, 'people')}) or many were born in it ` +
    `(${many(MANY_BIRTHS, 'children')}). A drought has one if as many starved while it lasted as die in such a season.`
  );
}

/** For a village from before there was a chronicle: from when on everything is in it. */
export function sinceText({ since }: Chronicle): string | null {
  if (since === 0) return null;
  return `Everything is written down from day ${dayOf(since)} on. What is told of the time before comes from diaries and the list of what you did, which say nothing of the weather or of who fell ill.`;
}
