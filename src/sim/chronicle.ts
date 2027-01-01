/**
 * The village's chronicle: its founding, first discoveries, buildings, bad
 * weather, outbreaks of illness, births, deaths, who moved to another village and which was left empty, what the player did, and how it stands
 * at the end of each season.
 *
 * It only watches. Once a tick has passed, it looks at what that tick left in
 * diaries, the command log and the sky, and writes down what a village would
 * remember. No rule reads it, and it draws no random numbers, so a village lives
 * the same life with it, without it, or with it wiped every day.
 */
import { OUTBREAK_OVER_SHARE, OUTBREAK_PEOPLE, OUTBREAK_SHARE, SEASON_DAYS, TICKS_PER_DAY } from './constants';
import { edibleCounts } from './food';
import { homeOf } from './homes';
import { lifeOfAncestor } from './people';
import { factsOn } from './talk';
import {
  TOPICS,
  type Chronicle,
  type ChronicleEntry,
  type DiaryEntry,
  type Lasting,
  type Person,
  type SeasonFigures,
  type Topic,
  type Village,
  type World,
} from './types';
import { villageOf } from './village';

const nobodyIll = () => ({ food: 0, cold: 0, body: 0, person: 0 });

function founding(settlers: readonly Person[]): ChronicleEntry {
  return { tick: 0, kind: 'founded', people: settlers.length, elders: settlers.filter((p) => p.elder).length };
}

/** `settlers`: who came to the first village. `others`: what other villages there are from the start, and how many came to each. */
export function createChronicle(
  settlers: readonly Person[],
  others: readonly { name: string; people: number }[] = [],
): Chronicle {
  const more = others.map((o): ChronicleEntry => ({ tick: 0, kind: 'newVillage', ...o }));
  return { since: 0, entries: [founding(settlers), ...more], going: {}, fellIll: nobodyIll() };
}

type FromDiary = Extract<ChronicleEntry, { kind: 'born' | 'takenIn' | 'died' | 'moved' | 'built' | 'discovery' }>;

/** What a line of someone's diary means to the whole village, or null. Of a discovery only the first counts (write). */
function fromDiary(world: World, id: number, e: DiaryEntry): FromDiary | null {
  const { tick } = e;
  switch (e.kind) {
    case 'born':
      return { tick, kind: 'born', id, parents: e.parents };
    case 'takenIn':
      return { tick, kind: 'takenIn', id, by: e.neighbourId };
    case 'died':
      return { tick, kind: 'died', id, cause: e.cause };
    case 'settled':
      // Whoever founded it is counted in the line about that.
      return e.founded || !e.from
        ? null
        : { tick, kind: 'moved', id, from: e.from, to: e.village, again: e.again === true };
    case 'builtGranary':
      return { tick, kind: 'built', what: 'granary', by: id };
    case 'builtBridge':
      return { tick, kind: 'built', what: 'bridge', by: id, cell: e.cell };
    case 'builtCottage': {
      const plot = world.villages
        .map((v) => v.plots.findIndex((p) => p.builtTick === tick && p.builders.some((b) => b.id === id)))
        .find((index) => index >= 0);
      return { tick, kind: 'built', what: 'cottage', by: id, plot: plot ?? -1 };
    }
    case 'ate':
      if (e.food === 'grain' || e.food === 'fish') return { tick, kind: 'discovery', what: e.food, by: id };
      if (e.food !== 'drop' && e.illness > 0) return { tick, kind: 'discovery', what: 'berry', by: id, food: e.food };
      return null;
    case 'litFire':
      return { tick, kind: 'discovery', what: 'campfire', by: id };
    case 'foundHerb':
      return { tick, kind: 'discovery', what: 'herb', by: id, herb: e.herb };
    case 'foundOut':
      // Of a herb that is what someone saw a healer do: the healer found it (foundHerb).
      return e.topic === 'herbs' ? null : { tick, kind: 'discovery', what: e.topic, by: id };
    default:
      return null;
  }
}

function write(entries: ChronicleEntry[], line: ChronicleEntry | null): void {
  if (!line) return;
  if (line.kind === 'discovery' && entries.some((e) => e.kind === 'discovery' && e.what === line.what)) return;
  entries.push(line);
}

/** Where in a list what was added at this tick begins. */
function firstAt(tick: number, list: readonly { tick: number }[]): number {
  let i = list.length;
  while (i > 0 && list[i - 1]!.tick === tick) i -= 1;
  return i;
}

/** Writes down the tick that has just passed. Runs last in a tick, when the world's tick is already the next. */
export function writeChronicle(world: World): void {
  const { commandLog, chronicle } = world;
  const { entries, fellIll } = chronicle;
  const tick = world.tick - 1;
  // The player acts between ticks, so before anything else in this one.
  for (let i = firstAt(tick, commandLog); i < commandLog.length; i++)
    write(entries, { tick, kind: 'you', command: commandLog[i]!.command });
  for (const v of world.villagers) {
    for (let i = firstAt(tick, v.diary); i < v.diary.length; i++) {
      const line = fromDiary(world, v.id, v.diary[i]!);
      write(entries, line && line.kind !== 'moved' ? { ...line, village: villageOf(world, v).name } : line);
    }
    if (fellIll && v.sick?.since === tick) fellIll[v.sick.cause] += 1;
  }
  for (const village of world.villages)
    if (village.empty === tick)
      entries.push({ tick, kind: 'emptied', village: village.name, last: whoWasLast(world, village) });
  for (const what of ['cold', 'storm'] as const)
    follow(world, what, world.sky.kind === what, tick, () => ({ tick, kind: 'weather', what, over: null }));
  follow(world, 'drought', world.weather === 'drought', tick, () => ({
    tick,
    kind: 'weather',
    what: 'drought',
    over: null,
  }));
  if (world.tick % TICKS_PER_DAY === 0) countTheIll(world);
  if ((world.firstYearDay * TICKS_PER_DAY + world.tick) % (SEASON_DAYS * TICKS_PER_DAY) === 0) closeSeason(world);
}

type Last = Extract<ChronicleEntry, { kind: 'emptied' }>['last'];

/** Whoever died in a village or moved away from it in the tick that has just passed. */
function whoWasLast(world: World, village: Village): Last {
  const last: Last = [];
  for (const v of world.villagers)
    for (const e of v.diary.slice(firstAt(world.tick - 1, v.diary))) {
      if (e.kind === 'settled' && e.from === village.name) last.push({ id: v.id, to: e.village });
      if (e.kind === 'died' && villageOf(world, v) === village) last.push({ id: v.id, cause: e.cause });
    }
  return last;
}

/** Begins a line when something begins, and ends it when that is over. */
function follow(world: World, what: Lasting, on: boolean, tick: number, begin: () => ChronicleEntry): void {
  const { entries, going } = world.chronicle;
  const place = going[what];
  if (on && place === undefined) {
    going[what] = entries.length;
    entries.push(begin());
  } else if (!on && place !== undefined) {
    if (place !== null) (entries[place] as { over: number | null }).over = tick;
    delete going[what];
  }
}

type IllNow = { ill: number; of: number };
const shareOf = ({ ill, of }: IllNow) => ill / Math.max(1, of);
const isOutbreak = (now: IllNow) => shareOf(now) >= OUTBREAK_SHARE && now.ill >= OUTBREAK_PEOPLE;

function illNow(world: World): IllNow {
  const living = world.villagers.filter((v) => v.alive);
  return { ill: living.filter((v) => v.sick).length, of: living.length };
}

/** Once a day: an outbreak begins, gets worse, or is over. */
function countTheIll(world: World): void {
  const { entries, going } = world.chronicle;
  const now = illNow(world);
  const on = going.outbreak === undefined ? isOutbreak(now) : shareOf(now) > OUTBREAK_OVER_SHARE;
  const { tick } = world;
  follow(world, 'outbreak', on, tick, () => ({ tick, kind: 'outbreak', over: null, worst: now }));
  const line = entries[going.outbreak ?? -1];
  if (line?.kind === 'outbreak' && shareOf(now) > shareOf(line.worst)) line.worst = now;
}

const sum = (counts: number[]) => counts.reduce((a, b) => a + b, 0);

/** How the village stands at this moment. */
export function standing(world: World): SeasonFigures {
  const { chronicle, herbs, villages } = world;
  const living = world.villagers.filter((v) => v.alive);
  const { amber, violet, fish } = edibleCounts(world);
  const knowing = (topic: Topic) =>
    living.filter(({ mind: { beliefs } }) =>
      topic === 'herbs' ? beliefs.herbRelief[herbs.heals].count > 0 : factsOn(beliefs, topic).some((f) => f.count > 0),
    ).length;
  return {
    tick: world.tick,
    kind: 'season',
    alive: living.length,
    people: villages.flatMap((village) => {
      const people = living.filter((v) => villageOf(world, v) === village).length;
      return people > 0 ? [{ village: village.name, people }] : [];
    }),
    cottages: sum(villages.map((v) => v.plots.filter((p) => p.built).length)),
    inCottages: living.filter((v) => homeOf(world, v)?.kind === 'cottage').length,
    berries: { amber, violet },
    fish,
    grain: sum(villages.map((v) => world.patches[v.granary.patchId]?.portions ?? 0)),
    firewood: sum(villages.map((v) => v.campfire.wood)),
    fellIll: chronicle.fellIll,
    knows: Object.fromEntries(TOPICS.map((topic) => [topic, knowing(topic)])) as Record<Topic, number>,
  };
}

function closeSeason(world: World): void {
  world.chronicle.entries.push(standing(world));
  world.chronicle.fellIll = nobodyIll();
}

/**
 * The chronicle of a village saved before there was one: what its people's
 * diaries and the command log still tell. The rest begins now: weather,
 * outbreaks and seasons were never written down.
 */
export function chronicleFromRecords(world: World): Chronicle {
  const diaries = [
    ...world.villagers.map((v) => ({ person: v as Person, diary: v.diary })),
    ...world.ancestors.map((a) => ({ person: a as Person, diary: lifeOfAncestor(world, a).diary })),
  ].sort((a, b) => a.person.id - b.person.id);
  const lines = [
    ...world.commandLog.map(({ tick, command }): ChronicleEntry => ({ tick, kind: 'you', command })),
    ...diaries.flatMap(({ person, diary }) => diary.map((e) => fromDiary(world, person.id, e))),
  ].filter((line): line is ChronicleEntry => line !== null && line.tick < world.tick);
  const entries = [founding(diaries.map((d) => d.person).filter((p) => !p.created && !p.parents))];
  for (const line of lines.sort((a, b) => a.tick - b.tick)) write(entries, line);
  const going: Chronicle['going'] = {};
  if (world.sky.kind === 'cold' || world.sky.kind === 'storm') going[world.sky.kind] = null;
  if (world.weather === 'drought') going.drought = null;
  if (isOutbreak(illNow(world))) going.outbreak = null;
  return { since: world.tick, entries, going, fellIll: null };
}
