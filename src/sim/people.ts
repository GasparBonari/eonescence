/**
 * Everyone who ever lived in the village. The living, and the dead who aren't
 * buried yet, are in World.villagers. Once buried, or gone without a grave, someone is an Ancestor: who it
 * was, how it died, and its life written down short (pack.ts). So the dead cost
 * next to nothing, however long a village lasts.
 *
 * A villager's id is its number for good: nobody else ever gets it. It isn't its
 * place in World.villagers, so look people up here.
 */
import { BODY_GONE_TICKS, KEPT_EVENTS } from './constants';
import { networkValues } from './learning';
import { pack, unpack } from './pack';
import { mainWork } from './skills';
import { closest } from './ties';
import {
  HERBS,
  type Ancestor,
  type DiaryEntry,
  type Life,
  type Person,
  type Pupil,
  type Villager,
  type World,
} from './types';
import { sense } from './villager';

/** One of the living or the unburied; undefined once buried. */
export function villagerById(world: World, id: number): Villager | undefined {
  return world.villagers.find((v) => v.id === id);
}

/** Anyone there has ever been, by its number. */
export function personById(world: World, id: number): Person | undefined {
  return villagerById(world, id) ?? world.ancestors.find((a) => a.id === id);
}

/** How many people there have ever been. Also the next newcomer's id: they are given out in order. */
export function headcount(world: World): number {
  return world.villagers.length + world.ancestors.length;
}

/** Everyone there has ever been, in id order. */
export function everyone(world: World): Person[] {
  return [...world.ancestors, ...world.villagers].sort((a, b) => a.id - b.id);
}

/**
 * How many are alive of those who came here, not born here. The challenges and
 * the reports count these, so that a birth makes up for nobody's death.
 */
export function survivors(world: World): number {
  let n = 0;
  for (const v of world.villagers) if (v.alive && !v.parents) n += 1;
  return n;
}

/** Only who someone is, without the rest of its life. */
export function personOf({ id, name, clothing, hair, traits, created, elder, born, parents }: Person): Person {
  return { id, name, clothing, hair, traits: { ...traits }, created, elder, born, parents };
}

/** What a life comes to so far: what is kept of it once it is over. */
export function lifeOf(world: World, v: Villager): Life {
  const { tries, seen, seenFailed, heard, lastSeen, eaten } = v.learning;
  const { brings, others, firewood } = v.mind.beliefs;
  // Which days shaped it is only told of the living.
  const herbRelief = { ...v.mind.beliefs.herbRelief };
  for (const herb of HERBS) {
    herbRelief[herb] = { ...herbRelief[herb] };
    delete herbRelief[herb].days;
  }
  return {
    timeSpent: v.timeSpent,
    skills: v.skills,
    mainWork: mainWork(v),
    news: { told: v.mind.newsTold, helped: v.mind.helped },
    factsTold: v.mind.factsTold,
    closest: closest(v),
    mind: { beliefs: { brings, others, firewood, herbRelief }, left: v.mind.left },
    learning: {
      now: { values: networkValues(v.learning, sense(world, v)) },
      tries,
      seen,
      seenFailed,
      heard,
      lastSeen,
      eaten,
    },
    events: v.events.slice(-KEPT_EVENTS),
    diary: v.diary,
  };
}

export function lifeOfAncestor(world: World, a: Ancestor): Life {
  const life = unpack(a.life, world.shapes) as Life;
  // Nobody visited anyone yet when those buried before engine version 37 lived, fed a baby before 42, or stayed with someone as a child before 43.
  const { visit = 0, feed = 0, follow = 0, move = 0 } = life.timeSpent as Partial<Life['timeSpent']>;
  return { ...life, timeSpent: { ...life.timeSpent, visit, feed, follow, move } };
}

const heardIn = (id: number, diary: readonly DiaryEntry[]): Pupil[] =>
  diary.flatMap((e) =>
    e.kind === 'toldFact' || e.kind === 'toldBerry' || e.kind === 'toldSeason' ? [{ id, entry: e }] : [],
  );
/** What the buried were told stays as it is, and reading a whole life takes a while: each is read once. */
const heardByBuried = new WeakMap<Ancestor, readonly Pupil[]>();

/** Who first heard something from somebody, as the diaries of those who heard it say, in the order they did. */
export function pupilsOf(world: World, teacher: number): Pupil[] {
  const buried = world.ancestors.flatMap((a) => {
    let heard = heardByBuried.get(a);
    if (!heard) heardByBuried.set(a, (heard = heardIn(a.id, lifeOfAncestor(world, a).diary)));
    return heard;
  });
  return [...buried, ...world.villagers.flatMap((v) => heardIn(v.id, v.diary))]
    .filter(({ entry }) => entry.neighbourId === teacher)
    .sort((a, b) => a.entry.tick - b.entry.tick);
}

/** Whoever has been buried leaves the villagers, and its record takes its place. So does whoever nobody buried, once nothing is left of the body. */
export function layToRest(world: World): void {
  for (const d of world.deaths)
    if (!d.grave && d.carrier === null && world.tick - d.tick >= BODY_GONE_TICKS) {
      const { x, z } = villagerById(world, d.id)!;
      d.gone = { x, z };
    }
  const buried = world.deaths.filter((d) => d.grave || d.gone);
  if (buried.length === 0) return;
  for (const death of buried) {
    const v = villagerById(world, death.id)!;
    world.ancestors.push({ ...personOf(v), death, life: pack(lifeOf(world, v), world.shapes) });
  }
  world.villagers = world.villagers.filter((v) => !buried.some((d) => d.id === v.id));
  world.deaths = world.deaths.filter((d) => !buried.includes(d));
}
