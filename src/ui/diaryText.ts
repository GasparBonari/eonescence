/**
 * A villager's diary in words. Each line is one entry the engine wrote when it
 * happened (src/sim/diary.ts); nothing here adds a thought or a feeling.
 */
import {
  ADULT_YEARS,
  CLOSE_CALL_HEALTH,
  OLD_YEARS,
  seasonAt,
  TICKS_PER_DAY,
  YEAR_DAYS,
  type DiaryEntry,
  type Place,
  type Season,
} from '../sim';
import { amountText, claimText, dayOf, eventText, foodName, listText, plural, signed } from './describe';

/** What kind of moment it was: something it learned, did or came through, or something that befell those around it. */
export type DiaryTopic = 'learned' | 'did' | 'survived' | 'life';

const TOPIC_OF: Record<DiaryEntry['kind'], DiaryTopic> = {
  arrived: 'life',
  joined: 'life',
  movedIn: 'life',
  movedHome: 'life',
  settled: 'life',
  leaving: 'life',
  staying: 'life',
  becameCouple: 'life',
  parted: 'life',
  born: 'life',
  hadChild: 'life',
  tookIn: 'life',
  takenIn: 'life',
  setOut: 'life',
  lostHousemate: 'life',
  lostClose: 'life',
  grewUp: 'life',
  grewOld: 'life',
  died: 'life',
  wasBuried: 'life',
  ate: 'learned',
  leftBerries: 'learned',
  sawIll: 'learned',
  toldSeason: 'learned',
  toldFact: 'learned',
  toldBerry: 'learned',
  foundOut: 'learned',
  foundHerb: 'learned',
  sawYield: 'learned',
  prefers: 'learned',
  shaped: 'learned',
  goodCompany: 'learned',
  asGoodAs: 'learned',
  delivered: 'did',
  builtGranary: 'did',
  builtBridge: 'did',
  builtCottage: 'did',
  mended: 'did',
  planted: 'did',
  litFire: 'did',
  visited: 'did',
  gaveHerbs: 'did',
  fedBaby: 'did',
  buried: 'did',
  tookHerbs: 'survived',
  weathered: 'survived',
  closeCall: 'survived',
  gotWell: 'survived',
};

const WHERE: Record<Place, string> = {
  outside: 'outside',
  tent: 'in its tent',
  tornTent: 'in its torn tent',
  cottage: 'in its cottage',
};

export interface DiaryLine {
  topic: DiaryTopic;
  text: string;
}
export interface DiaryDay {
  day: number;
  season: Season;
  lines: DiaryLine[];
}

type Names = (id: number) => string;
const has = <K extends DiaryEntry['kind']>(earlier: readonly DiaryEntry[], kind: K) =>
  earlier.filter((e): e is Extract<DiaryEntry, { kind: K }> => e.kind === kind);

/** One entry in words. What came `earlier` says whether it was the first of its sort. */
export function diaryText(e: DiaryEntry, earlier: readonly DiaryEntry[], nameOf: Names, ownId: number): string {
  switch (e.kind) {
    case 'arrived':
      return `Arrived ${e.village ? `in ${e.village} ` : ''}with the first settlers`;
    case 'ate': {
      const ill = e.illness > 0;
      if (has(earlier, 'ate').some((x) => x.food === e.food))
        return `Fell ill from ${foodName(e.food)} for the first time`;
      const from = e.food === 'drop' ? 'from a food drop' : foodName(e.food);
      return `Ate ${from} for the first time (hunger −${Math.round(e.hungerRelief)})${ill ? ', and fell ill' : ''}`;
    }
    case 'delivered': {
      const [one, many] = { wood: ['log', 'logs'], firewood: ['piece', 'pieces'], grain: ['portion', 'portions'] }[
        e.item as 'wood' | 'firewood' | 'grain'
      ] as [string, string];
      const to = {
        granary: 'the granary',
        cottage: 'a cottage plot',
        campfire: 'the campfire',
        bridge: 'a new bridge',
      }[e.to];
      return `Brought ${e.item} for the first time: ${plural(Math.max(1, Math.round(e.count)), one, many)} to ${to}`;
    }
    case 'mended':
      return 'Mended its tent for the first time';
    case 'litFire':
      return 'Lit the campfire for the first time';
    case 'planted':
      return `${eventText(e, nameOf)} for the first time`;
    case 'visited':
      return `Went to ${e.village} for the first time, to see ${nameOf(e.neighbourId)}`;
    case 'fedBaby':
      return `Fed a child for the first time: ${nameOf(e.babyId)}`;
    case 'foundHerb':
      return `Gave ${e.herb} to ${e.patientId === ownId ? 'itself' : nameOf(e.patientId)}, and was the first in the village to find that it heals`;
    case 'foundOut': {
      const n = Math.round(e.value);
      const who = e.of === null ? null : nameOf(e.of);
      switch (e.topic) {
        case 'starving':
          return who
            ? `Saw ${who} starve to death: starving costs about ${n} health a day`
            : `Starved for the first time: it costs about ${n} health a day`;
        case 'collapse': {
          const days = (e.value / TICKS_PER_DAY).toFixed(1);
          return `Ran out of energy for the first time, and could do nothing but rest for ${days} ${days === '1.0' ? 'day' : 'days'}`;
        }
        case 'illness':
          return who
            ? `Saw what an illness cost ${who}: ${n} health`
            : `Got over an illness for the first time: it cost ${n} health`;
        case 'bodies':
          return `Found out that a body left unburied makes people ill: ${who ?? 'a neighbour'}’s did`;
        case 'catching':
          return `Found out that illness passes from one person to another: it caught one from ${who ?? 'a neighbour'}`;
        case 'herbs':
          return `Saw ${who ?? 'a neighbour'} give ${e.herb ?? 'a herb'}: it took away ${plural(n, 'point', 'points')} of illness`;
      }
      break;
    }
    case 'prefers': {
      const other = e.food === 'amber' ? 'violet' : 'amber';
      const start = has(earlier, 'prefers').length > 0 ? 'Changed its mind: now expects' : 'Came to expect';
      return `${start} more from ${foodName(e.food)} (${signed(e.expects[e.food])} points) than from ${other} ones (${signed(e.expects[other])})`;
    }
    case 'shaped': {
      const { topic, part, before, after } = e;
      const than = before === null ? '' : `, not ${amountText(topic, before)}`;
      const learned = `${claimText(topic, part, after)}${than}`;
      if (e.of === null) return `Learned that ${learned}`;
      const who = nameOf(e.of);
      if (topic === 'herbs') return `Saw ${who} give ${part}, and learned that ${learned}`;
      return `Saw what ${topic === 'bodies' ? `${who}’s body did` : `happened to ${who}`}, and learned that ${learned}`;
    }
    case 'goodCompany':
      return `Came to find that ${nameOf(e.neighbourId)}’s company does it good: about ${Math.round(e.perDay)} points a day`;
    case 'weathered': {
      const name = e.sky === 'storm' ? 'storm' : 'cold spell';
      const which = has(earlier, 'weathered').some((x) => x.sky === e.sky)
        ? `the worst ${name} yet`
        : `its first ${name}`;
      const lost = Math.round(e.lost);
      return `Came through ${which}, ${WHERE[e.place]}${lost > 0 ? `: it cost about ${lost} health` : ', unharmed'}`;
    }
    case 'closeCall': {
      if (e.over === null) return `In danger of dying of ${e.cause}: health below ${CLOSE_CALL_HEALTH}`;
      const low = Math.round(e.lowest);
      return `Came close to dying of ${e.cause}: health down to ${low < 1 ? 'less than 1' : low}, out of danger by day ${dayOf(e.over)}`;
    }
    case 'gotWell':
      return `Got over a serious illness after ${plural(Math.max(1, Math.round(e.days)), 'day', 'days')}; at its worst it was ${Math.round(e.worst)} of 100`;
    case 'setOut':
      return 'Left home for the first time, half a year old';
    case 'grewUp':
      return `Grew up: ${ADULT_YEARS} years old, and at full strength`;
    case 'grewOld':
      return `Turned ${OLD_YEARS}, and began to grow old`;
    case 'lostHousemate':
      return `${nameOf(e.neighbourId)}, who shared its ${e.home}, died of ${e.cause}`;
    case 'lostClose': {
      const who = `Lost ${e.partner ? 'its partner ' : ''}${nameOf(e.neighbourId)}, who ${e.home ? `shared its ${e.home} and ` : ''}died of ${e.cause}`;
      if (!e.company) return e.partner ? who : `${who}: few had done it as much good`;
      const as = e.asGood === null ? 'nobody else’s did as much' : `${nameOf(e.asGood)}’s did as much`;
      return `${who}: their company did it good, about ${Math.round(e.company.perDay)} points a day, and ${as}`;
    }
    case 'asGoodAs': {
      const lost = listText(e.lost.map((id) => `${nameOf(id)}’s`));
      return `Came to find that ${nameOf(e.neighbourId)}’s company does it as much good as ${lost} did: about ${Math.round(e.perDay)} points a day`;
    }
    default:
      return eventText(e, nameOf, ownId);
  }
}

/** The season `tick` fell in, from the day of the year it is `now`. */
function seasonThen(tick: number, now: { tick: number; yearDay: number }): Season {
  const day = now.yearDay - (now.tick - tick) / TICKS_PER_DAY;
  return seasonAt(((day % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS);
}

/** The whole diary, day by day, oldest first. */
export function diaryDays(
  diary: readonly DiaryEntry[],
  nameOf: Names,
  ownId: number,
  now: { tick: number; yearDay: number },
): DiaryDay[] {
  const days: DiaryDay[] = [];
  diary.forEach((e, i) => {
    const day = dayOf(e.tick);
    if (days.at(-1)?.day !== day) days.push({ day, season: seasonThen(e.tick, now), lines: [] });
    days.at(-1)!.lines.push({ topic: TOPIC_OF[e.kind], text: diaryText(e, diary.slice(0, i), nameOf, ownId) });
  });
  return days;
}

/** The last `n` lines, under their days. */
export function latestLines(days: readonly DiaryDay[], n: number): DiaryDay[] {
  const latest: DiaryDay[] = [];
  let left = n;
  for (const day of [...days].reverse()) {
    if (left <= 0) break;
    latest.unshift({ ...day, lines: day.lines.slice(-left) });
    left -= day.lines.length;
  }
  return latest;
}
