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
}

interface Line extends Pick<Knower, 'id' | 'how' | 'from'> {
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
      return e.topic === idea ? line('heard', e.neighbourId, 1, idea === 'herbs' && !e.herb) : null;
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
  /** Of the buried only what they knew of herbs is kept. */
  facts: Partial<Record<Idea, Fact>>;
}

const LINES: readonly DiaryEntry['kind'][] = ['toldFact', 'foundOut', 'foundHerb', 'gaveHerbs', 'tookHerbs'];
/** Of its time as a baby nobody keeps anything (families.ts). */
const linesOf = (diary: readonly DiaryEntry[]) =>
  diary.slice(diary.findIndex((e) => e.kind === 'setOut') + 1).filter((e) => LINES.includes(e.kind));

/** What the buried left stays as it is, and reading a whole life takes a while: each is read once. */
const readBuried = new WeakMap<Ancestor, Records>();

function recordsOf(world: World): Records[] {
  const { heals } = world.herbs;
  const buried = world.ancestors.flatMap((a) => {
    if (isBaby(a, a.death.tick)) return [];
    let records = readBuried.get(a);
    if (!records) {
      const { diary, mind } = lifeOfAncestor(world, a);
      records = { id: a.id, alive: false, lines: linesOf(diary), facts: { herbs: mind.beliefs.herbRelief[heals] } };
      readBuried.set(a, records);
    }
    return records;
  });
  const others = world.villagers.flatMap((v) => {
    if (isBaby(v, v.alive ? world.tick : world.deaths.find((d) => d.id === v.id)!.tick)) return [];
    const { herbRelief, collapseTicks, starvingPerDay } = v.mind.beliefs;
    const facts = { herbs: herbRelief[heals], collapse: collapseTicks, starving: starvingPerDay };
    return { id: v.id, alive: v.alive, lines: linesOf(v.diary), facts };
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
  for (const { id, tick, how, from, vague } of lines) {
    // Told about herbs by somebody who knew the one that heals, it was told about that one too. Now its diary would say so.
    if (vague && !knowers.has(from!)) continue;
    if (knowers.has(id)) continue;
    if (vague) unsureUntil = tick;
    knowers.set(id, { id, tick, how, from, now: nowOf(byId.get(id)!) });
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
    });
  }
  return { knowers: [...knowers.values()], unsureUntil };
}
