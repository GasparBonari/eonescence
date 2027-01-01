/**
 * How an idea came from whoever found it out to those who go by it today, as their diaries tell. Somebody has it from
 * whoever it first had it from: who told it, or whom it saw do it or saw it happen to. What it lives through or hears
 * later doesn't change that.
 *
 * Only what somebody learns in one go, and what is in its diary when it does. What a berry is worth, or how much a
 * storm costs, is learned bit by bit.
 *
 * No rule reads any of it.
 */
import { isBaby } from './ages';
import { lifeOfAncestor } from './people';
import type { Ancestor, DiaryEntry, Fact, HerbKind, Topic, World } from './types';
import { villageNumber } from './village';

/** Which herb heals, what running out of energy costs, and what starving does. */
export const IDEAS = ['herbs', 'collapse', 'starving'] as const satisfies readonly Topic[];
export type Idea = (typeof IDEAS)[number];

/** Somebody who has ever known it, and how it first did. */
export interface Knower {
  id: number;
  /** Null if that isn't written down, which happens only in villages from before there was a tree. */
  tick: number | null;
  /** Found it out by itself, was given the herb, saw it, or was told. */
  how: 'found' | 'given' | 'saw' | 'heard' | 'unknown';
  /** From whom. Not always somebody who knew it: a baby that starves to death knows nothing. */
  from: number | null;
  /** Whether somebody alive has seen it for itself by now, or goes by what it heard. */
  now: 'dead' | 'heard' | 'seen';
  /** The village it lived in then, by number. */
  village: number;
  /** Whom it had it from lived in another one, `from`. `at`: the village where they met, or null on open land; not there if it isn't written down. */
  across: { from: number; at?: number | null } | null;
}

/** How an idea came to a village: the first of those who lived there to know it, and since when one did. */
export interface Coming {
  id: number;
  tick: number;
  /** The village it had lived in before, if it knew it when it came. */
  movedFrom: number | null;
}

interface Line extends Pick<Knower, 'id' | 'how' | 'from'> {
  /** Where somebody of another village told it. */
  at?: string | null;
  tick: number;
  /** What came first in a tick (step.ts): starving, then talk, then herbs and getting up again; and whose turn it was. */
  order: number;
  turn: number;
  /** Told about herbs, but not which one. */
  vague: boolean;
}

function lineOf(id: number, e: DiaryEntry, idea: Idea, heals: HerbKind): Line | null {
  const line = (how: Line['how'], from: number | null, order: number, vague = false): Line => ({
    id,
    tick: e.tick,
    how,
    from,
    order,
    turn: from ?? id,
    vague,
  });
  switch (e.kind) {
    case 'toldFact':
      if (e.topic !== idea) return null;
      return {
        ...line('heard', e.neighbourId, 1, idea === 'herbs' && !e.herb),
        ...(e.at !== undefined && { at: e.at }),
      };
    case 'foundOut':
      return e.topic === idea ? line(e.of === null ? 'found' : 'saw', e.of, idea === 'starving' ? 0 : 2) : null;
    case 'foundHerb':
    case 'gaveHerbs':
      return idea === 'herbs' && e.herb === heals ? line('found', null, 2) : null;
    case 'tookHerbs':
      if (idea !== 'herbs' || e.herb !== heals) return null;
      return e.healerId === id ? line('found', null, 2) : line('given', e.healerId, 2);
    default:
      return null;
  }
}

/** What there is to go by of one person: the lines of its diary that may tell how it learned something, and what it believed last. */
interface Records {
  id: number;
  alive: boolean;
  lines: readonly DiaryEntry[];
  /** Where it has lived, and since when, the last first. */
  homes: { village: number; since: number }[];
  /** Of the buried only what they knew of herbs is kept. */
  facts: Partial<Record<Idea, Fact>>;
}

const LINES: readonly DiaryEntry['kind'][] = ['toldFact', 'foundOut', 'foundHerb', 'gaveHerbs', 'tookHerbs'];
/** Of its time as a baby nobody keeps anything (families.ts). */
const linesOf = (diary: readonly DiaryEntry[]) =>
  diary.slice(diary.findIndex((e) => e.kind === 'setOut') + 1).filter((e) => LINES.includes(e.kind));

/** Its diary tells of every move to another village. `last`: the one it belongs to now, or did when it died. */
function homesOf({ villages }: World, diary: readonly DiaryEntry[], last: number): Records['homes'] {
  const moves = diary.flatMap((e) => (e.kind === 'settled' ? [e] : []));
  const number = (name: string) => villages.findIndex((v) => v.name === name);
  const from = moves[0]?.from;
  // Until version 52 it wasn't written down from where: nearly all came from the first.
  const first = moves.length === 0 ? last : from === undefined ? 0 : number(from);
  return [
    { village: first, since: -Infinity },
    // In the tick it moved, it had talked before.
    ...moves.map((e) => ({ village: number(e.village), since: e.tick + 1 })),
  ].reverse();
}

const homeAt = ({ homes }: Records, tick: number) => homes.find((h) => h.since <= tick)!.village;

/** Which village each of the dead lived in, as the chronicle says: they may lie in another. */
const lastHomes = ({ chronicle, villages }: World) =>
  new Map(
    chronicle.entries.flatMap((e) =>
      e.kind === 'died' && e.village ? [[e.id, villages.findIndex((v) => v.name === e.village)]] : [],
    ),
  );

/** What the buried left stays as it is, and reading a whole life takes a while: each is read once. */
const readBuried = new WeakMap<Ancestor, Records>();

function recordsOf(world: World): Records[] {
  const { heals } = world.herbs;
  const diedIn = lastHomes(world);
  const buried = world.ancestors.flatMap((a) => {
    if (isBaby(a, a.death.tick)) return [];
    let records = readBuried.get(a);
    if (!records) {
      const { diary, mind } = lifeOfAncestor(world, a);
      const facts = { herbs: mind.beliefs.herbRelief[heals] };
      // At first the chronicle didn't say. Nearly everyone lived in the first village then.
      const last = diedIn.get(a.id) ?? 0;
      records = { id: a.id, alive: false, lines: linesOf(diary), homes: homesOf(world, diary, last), facts };
      readBuried.set(a, records);
    }
    return records;
  });
  const others = world.villagers.flatMap((v) => {
    if (isBaby(v, v.alive ? world.tick : world.deaths.find((d) => d.id === v.id)!.tick)) return [];
    const { herbRelief, collapseTicks, starvingPerDay } = v.mind.beliefs;
    const facts = { herbs: herbRelief[heals], collapse: collapseTicks, starving: starvingPerDay };
    const homes = homesOf(world, v.diary, villageNumber(world, v));
    return { id: v.id, alive: v.alive, lines: linesOf(v.diary), homes, facts };
  });
  return [...buried, ...others];
}

/** The family tree of an idea. */
export interface IdeaTree {
  /** Everyone who has ever known it, the dead included, in the order they first did: nobody comes before whom it had it from. */
  knowers: Knower[];
  /**
   * Until this tick diaries didn't say which herb somebody was told about, so of those who first learned it by then a few
   * may have had it sooner, from somebody else. Null in villages founded since.
   */
  unsureUntil: number | null;
  /** How it came to each village, by number: null where nobody who lived there has known it, as far as is written down. */
  villages: (Coming | null)[];
}

export function treeOf(world: World, idea: Idea): IdeaTree {
  const people = recordsOf(world);
  const knowers = new Map<number, Knower>();
  const nowOf = ({ alive, facts }: Records): Knower['now'] => (!alive ? 'dead' : facts[idea]!.told ? 'heard' : 'seen');
  const lines = people
    .flatMap((p) => p.lines.flatMap((e) => lineOf(p.id, e, idea, world.herbs.heals) ?? []))
    // Of those in one turn, first whoever's turn it was.
    .sort((a, b) => a.tick - b.tick || a.order - b.order || a.turn - b.turn || +(b.id === b.turn) - +(a.id === a.turn));
  const byId = new Map(people.map((p) => [p.id, p]));
  let unsureUntil: number | null = null;
  const number = (name: string) => world.villages.findIndex((v) => v.name === name);
  for (const { id, tick, how, from, vague, at } of lines) {
    // Told about herbs by somebody who knew the one that heals, it was told about that one too. Now its diary would say so.
    if (vague && !knowers.has(from!)) continue;
    if (knowers.has(id)) continue;
    if (vague) unsureUntil = tick;
    const person = byId.get(id)!;
    const village = homeAt(person, tick);
    const teller = from === null ? undefined : byId.get(from);
    const theirs = teller ? homeAt(teller, tick) : village;
    const met = at === undefined ? {} : { at: at === null ? null : number(at) };
    const across = theirs === village ? null : { from: theirs, ...met };
    knowers.set(id, { id, tick, how, from, now: nowOf(person), village, across });
  }

  // Whoever knows it though no line says since when: after whoever told it, so that nobody comes before those it had it from.
  const left = people.filter((p) => !knowers.has(p.id) && (p.facts[idea]?.count ?? 0) > 0);
  while (left.length > 0) {
    const next = Math.max(
      0,
      left.findIndex((p) => knowers.has(p.facts[idea]!.told?.by ?? -1)),
    );
    const [p] = left.splice(next, 1) as [Records];
    const { told } = p.facts[idea]!;
    knowers.set(p.id, {
      id: p.id,
      tick: null,
      how: told ? 'heard' : 'unknown',
      from: told?.by ?? null,
      now: nowOf(p),
      village: p.homes[0]!.village,
      across: null,
    });
  }

  const villages = world.villages.map((): Coming | null => null);
  for (const { id, tick } of knowers.values()) {
    if (tick === null) continue;
    const { homes } = byId.get(id)!;
    homes.forEach(({ village, since }, i) => {
      // It had moved on by then.
      if (i > 0 && homes[i - 1]!.since <= tick) return;
      const from = Math.max(tick, since);
      if (from >= (villages[village]?.tick ?? Infinity)) return;
      villages[village] = { id, tick: from, movedFrom: tick < since ? homes[i + 1]!.village : null };
    });
  }
  return { knowers: [...knowers.values()], unsureUntil, villages };
}
