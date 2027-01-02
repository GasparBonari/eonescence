/**
 * What happens to a villager, and what of it stays in its diary. Everything
 * notable goes into `events`, which keeps only the latest few. The diary keeps
 * the rest of its life: firsts, what it found out and from whom, what it came
 * through, what it built and whom it lost. Only what really happened is
 * written, at the moment it does.
 *
 * Nothing in the engine decides by the diary, and writing it draws no random
 * numbers, so a village lives the same life with it or without.
 */
import {
  ADULT_YEARS,
  CLOSE_CALL_HEALTH,
  DIARY_GOOD_COMPANY,
  TELLING_DAYS,
  DIARY_TOLD_POINTS,
  DIARY_WEATHER_HARM,
  RECENT_EVENTS,
  SAFE_HEALTH,
  TICKS_PER_DAY,
  YEAR_DAYS,
} from './constants';
import { oldFrom } from './body';
import { isBaby } from './ages';
import { homeOf } from './homes';
import { villagerById } from './people';
import { closest } from './ties';
import type { DeathCause, DiaryEntry, Fact, HerbKind, Place, Topic, Villager, VillagerEvent, World } from './types';

/** What it can find out that the diary keeps. Storms and cold spells are written as it comes through them (noteWeather). */
type FoundOut = Extract<DiaryEntry, { kind: 'foundOut' }>['topic'];

/** Everyone sees the campfire's pile and the first grain eaten: hearing about them is no news worth keeping. */
const TOLD_TOPICS: readonly Topic[] = [
  'starving',
  'collapse',
  'illness',
  'herbs',
  'bodies',
  'catching',
  'storms',
  'coldSpells',
];

export function record(v: Villager, event: VillagerEvent): void {
  v.events.push(event);
  if (v.events.length > RECENT_EVENTS) v.events.shift();
  keep(v, event);
}

/**
 * A diary begins with arriving, or being born. One that never began, in a
 * village saved before there were any, stays empty: what comes next may be no
 * first at all.
 */
export function note(v: Villager, entry: DiaryEntry): void {
  if (v.diary.length > 0 || entry.kind === 'joined' || entry.kind === 'born') v.diary.push(entry);
}

function all<K extends DiaryEntry['kind']>(v: Villager, kind: K): Extract<DiaryEntry, { kind: K }>[] {
  return v.diary.filter((e): e is Extract<DiaryEntry, { kind: K }> => e.kind === kind);
}

/** Puts an event in the diary if it is a milestone, or the first of its sort. A copy: deliveries in a row are counted in one event. */
function keep(v: Villager, e: VillagerEvent): void {
  switch (e.kind) {
    case 'joined':
    case 'builtGranary':
    case 'builtBridge':
    case 'builtCottage':
    case 'movedIn':
    case 'movedHome':
    case 'settled':
    case 'leaving':
    case 'staying':
    case 'becameCouple':
    case 'parted':
    case 'born':
    case 'hadChild':
    case 'tookIn':
    case 'takenIn':
    case 'buried':
    case 'died':
    case 'wasBuried':
    case 'sawYield':
      note(v, { ...e });
      return;
    case 'ate': {
      const before = all(v, 'ate').filter((x) => x.food === e.food);
      if (before.length === 0 || (e.illness > 0 && !before.some((x) => x.illness > 0))) note(v, { ...e });
      return;
    }
    case 'sawIll': {
      const knew =
        all(v, 'sawIll').some((x) => x.food === e.food) ||
        all(v, 'ate').some((x) => x.food === e.food && x.illness > 0);
      if (!knew) note(v, { ...e });
      return;
    }
    case 'leftBerries':
    case 'toldBerry':
      if (e.kind === 'toldBerry' && Math.abs(e.value) < DIARY_TOLD_POINTS) return;
      if (!all(v, e.kind).some((x) => x.food === e.food)) note(v, { ...e });
      return;
    case 'toldSeason':
      if (!all(v, 'toldSeason').some((x) => x.season === e.season)) note(v, { ...e });
      return;
    case 'toldFact':
      // Having heard which herbs do nothing, it is news which one heals.
      if (
        TOLD_TOPICS.includes(e.topic) &&
        !all(v, 'toldFact').some((x) => x.topic === e.topic && (!e.herb || x.herb === e.herb)) &&
        !lived(v, e.topic)
      )
        note(v, { ...e });
      return;
    case 'delivered':
      if (!all(v, 'delivered').some((x) => x.item === e.item)) note(v, { ...e });
      return;
    case 'fedBaby':
      if (all(v, 'fedBaby').length === 0) note(v, { ...e });
      return;
    case 'mended':
      if (all(v, 'mended').length === 0) note(v, { ...e });
      return;
    case 'planted':
      if (!all(v, 'planted').some((x) => x.crop === e.crop)) note(v, { ...e });
      return;
    case 'visited':
      if (e.village !== undefined && !all(v, 'visited').some((x) => x.village === e.village)) note(v, { ...e });
      return;
    case 'litFire':
      if (!e.fed && all(v, 'litFire').length === 0) note(v, { ...e });
      return;
    case 'gaveHerbs':
      if (![...all(v, 'gaveHerbs'), ...all(v, 'foundHerb')].some((x) => x.herb === e.herb)) note(v, { ...e });
      return;
    case 'tookHerbs':
      if (e.points > 0 && sinceSetOut(v, 'tookHerbs').length === 0) note(v, { ...e });
      return;
  }
}

/** It has already found this out by itself, so being told it is no news. */
function lived(v: Villager, topic: Topic): boolean {
  if (topic === 'storms') return all(v, 'weathered').some((x) => x.sky === 'storm');
  if (topic === 'coldSpells') return all(v, 'weathered').some((x) => x.sky === 'cold');
  if (topic === 'herbs' && knowsHerb(v)) return true;
  return all(v, 'foundOut').some((x) => x.topic === topic);
}

/** It has given or taken a herb that helped. */
function knowsHerb(v: Villager): boolean {
  return (
    all(v, 'foundHerb').length > 0 ||
    sinceSetOut(v, 'tookHerbs').length > 0 ||
    all(v, 'gaveHerbs').some((x) => x.points > 0)
  );
}

/** Without what it lived through as a baby, which it has forgotten (families.ts). */
function sinceSetOut<K extends DiaryEntry['kind']>(v: Villager, kind: K): Extract<DiaryEntry, { kind: K }>[] {
  const out = all(v, 'setOut')[0]?.tick ?? 0;
  return all(v, kind).filter((e) => e.tick >= out);
}

/** The first time it learns this from its own life (`of` null), or from seeing what became of a neighbour. */
export function noteFoundOut(
  v: Villager,
  tick: number,
  topic: FoundOut,
  value: number,
  of: number | null,
  herb: HerbKind | null = null,
): void {
  // A baby keeps nothing of what it lives through (families.ts).
  if (isBaby(v, tick) || all(v, 'foundOut').some((x) => x.topic === topic) || (topic === 'herbs' && knowsHerb(v)))
    return;
  note(v, { tick, kind: 'foundOut', topic, value, of, herb });
}

/** It came through a cold spell or a storm: the first of each, and any that cost it clearly more than those before. */
export function noteWeather(v: Villager, tick: number, sky: 'cold' | 'storm', place: Place, lost: number): void {
  if (isBaby(v, tick)) return;
  const before = all(v, 'weathered').filter((x) => x.sky === sky);
  const worst = Math.max(0, ...before.map((x) => x.lost));
  if (before.length === 0 || lost >= worst + DIARY_WEATHER_HARM) note(v, { tick, kind: 'weathered', sky, place, lost });
}

const openCall = (v: Villager) => all(v, 'closeCall').find((x) => x.over === null);

/** Its health is so low that it may die: one entry, with how low it falls, until it is out of danger (noteSafe) or dead. */
export function noteDanger(v: Villager, tick: number): void {
  if (v.health >= CLOSE_CALL_HEALTH || v.health <= 0) return;
  const cause = v.lastHarm ?? 'starvation';
  const open = openCall(v);
  if (!open) note(v, { tick, kind: 'closeCall', cause, lowest: v.health, over: null });
  else if (v.health < open.lowest) Object.assign(open, { cause, lowest: v.health });
}

/**
 * It has been with someone. Written down the first time it finds that somebody's company does it good, and when
 * somebody's comes to do it as much good as that of someone it lost.
 */
export function noteCompany(v: Villager, tick: number, id: number, company: Fact): void {
  if (company.count < TELLING_DAYS) return;
  const perDay = company.mean;
  if (perDay >= DIARY_GOOD_COMPANY && all(v, 'goodCompany').length === 0)
    note(v, { tick, kind: 'goodCompany', neighbourId: id, perDay });
  const lost = unmatched(v.diary)
    .filter((e) => perDay >= e.company!.perDay)
    .map((e) => e.neighbourId);
  if (lost.length > 0) note(v, { tick, kind: 'asGoodAs', neighbourId: id, lost, perDay });
}

/** Those it lost whose company did it good, while nobody's has done it as much good since. */
export function unmatched(diary: readonly DiaryEntry[]): Extract<DiaryEntry, { kind: 'lostClose' }>[] {
  const since = new Set(diary.flatMap((e) => (e.kind === 'asGoodAs' ? e.lost : [])));
  return diary.filter(
    (e): e is Extract<DiaryEntry, { kind: 'lostClose' }> =>
      e.kind === 'lostClose' && e.company !== null && e.asGood === null && !since.has(e.neighbourId),
  );
}

/** Someone died: written down by their partner, by those they were closest to, and by whoever lived with them. */
export function noteDeath(world: World, dead: Villager, cause: DeathCause, partnerId: number | null): void {
  const { tick } = world;
  const home = homeOf(world, dead)?.kind;
  const felt = (v: Villager, x: Villager): Fact | null => {
    const fact = v.mind.beliefs.ties.find((t) => t.id === x.id)?.[isBaby(x, tick) ? 'baby' : 'company'];
    return fact && fact.count >= TELLING_DAYS && fact.mean > 0 ? fact : null;
  };
  for (const v of world.villagers) {
    if (!v.alive) continue;
    const shared = home && v.home === dead.home ? home : null;
    const partner = v.id === partnerId;
    const alive = (id: number) => id === dead.id || (villagerById(world, id)?.alive ?? false);
    // A baby keeps nothing of what it lives through (families.ts).
    if (partner || (!isBaby(v, tick) && closest(v, alive).some((t) => t.id === dead.id))) {
      const had = felt(v, dead);
      let asGood: number | null = null;
      let most = had?.mean ?? Infinity;
      for (const x of world.villagers) {
        const perDay = x.alive ? (felt(v, x)?.mean ?? -Infinity) : -Infinity;
        if (perDay < most) continue;
        asGood = x.id;
        most = perDay;
      }
      const company = had && { days: had.count, perDay: had.mean };
      const entry = { neighbourId: dead.id, cause, partner, home: shared, company, asGood };
      note(v, { tick, kind: 'lostClose', ...entry });
    } else if (shared) note(v, { tick, kind: 'lostHousemate', neighbourId: dead.id, cause, home: shared });
  }
}

/** Looked at once a day: it has grown up, or grown old. */
export function noteAge(v: Villager, tick: number): void {
  if (v.born === null) return;
  // Since yesterday, or since it came.
  const since = Math.max(tick - TICKS_PER_DAY, v.diary[0]?.tick ?? 0);
  const turned = (years: number) => {
    const at = v.born! + years * YEAR_DAYS * TICKS_PER_DAY;
    return at > since && at <= tick;
  };
  if (turned(ADULT_YEARS)) note(v, { tick, kind: 'grewUp' });
  if (turned(oldFrom(v.traits))) note(v, { tick, kind: 'grewOld' });
}

/** Looked at once a day: it is out of danger once its health is back at SAFE_HEALTH. */
export function noteSafe(v: Villager, tick: number): void {
  if (v.health < SAFE_HEALTH) return;
  const open = openCall(v);
  if (open) open.over = tick;
}
