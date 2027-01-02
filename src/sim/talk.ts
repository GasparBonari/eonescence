/**
 * Villagers tell each other what they have learned, so what one found out
 * doesn't die with it. Twice a day each looks for something to tell: the topic
 * most people in earshot would listen to it about.
 *
 * Berries: the listener's network takes one learning step toward what the
 * teller's expects (hearOfBerry). Everything, what a portion of each berry does
 * included, is also a fact: the listener believes it until it lives through it
 * or sees it itself (TOLD_WEIGHT), and passes it on. Of what it has only heard, it believes whoever goes back to the
 * most experience, so a rumour from one unlucky case doesn't stick.
 *
 * Not told: what is the teller's own (its hunger and tiredness, how long its
 * trips and work take, its luck with food). Seasons are the elders' to tell
 * (tellOfSeason), and where food is has its own (tellNeighbours).
 */
import { LISTEN_TO_EXPERIENCE, SOCIAL_NOTICE_RADIUS, TALK_INTERVAL_TICKS, TOLD_WEIGHT } from './constants';
import { trusts } from './childhood';
import { record } from './diary';
import { hearOfBerry, knowsBerryBetter } from './learning';
import {
  BERRY_COLOURS,
  HERBS,
  SEASONS,
  TOPICS,
  WILD_FOODS,
  type Beliefs,
  type Fact,
  type HerbKind,
  type Topic,
  type Villager,
  type World,
} from './types';
import { sameVillage, villageAt } from './village';
import { inEarshot, isAsleep, sense } from './villager';

/** A villager's facts on a topic, and the places in that list of those it may still be told about. */
interface TopicFacts {
  facts: readonly Fact[];
  open: number[];
}

/** The lists already made, so that they are made once per villager. Not part of the world: they can always be made again. */
const factLists = new WeakMap<Beliefs, Record<Topic, TopicFacts>>();

function factsOf(b: Beliefs): Record<Topic, TopicFacts> {
  const made = factLists.get(b);
  if (made) return made;
  const lists = {} as Record<Topic, TopicFacts>;
  for (const topic of TOPICS) {
    const facts = listFacts(b, topic);
    lists[topic] = { facts, open: facts.map((_, i) => i) };
  }
  factLists.set(b, lists);
  return lists;
}

/**
 * What a villager believes about a topic: always the same facts in the same order. Facts are changed in place and
 * never replaced, so a list stays right.
 */
export function factsOn(b: Beliefs, topic: Topic): readonly Fact[] {
  return factsOf(b)[topic].facts;
}

/** How many of these people know anything of a topic; of herbs, which one heals. */
export const knowing = ({ herbs }: World, people: readonly Villager[], topic: Topic): number =>
  people.filter(({ mind: { beliefs } }) =>
    topic === 'herbs' ? beliefs.herbRelief[herbs.heals].count > 0 : factsOn(beliefs, topic).some((f) => f.count > 0),
  ).length;

function listFacts(b: Beliefs, topic: Topic): Fact[] {
  const spells = (kind: 'cold' | 'storm') => [
    ...Object.values(b.harm[kind]),
    b.withFire[kind],
    b.withoutFire[kind],
    b.skyTicks[kind],
  ];
  switch (topic) {
    case 'berries':
      return BERRY_COLOURS.flatMap((food) => [
        b.portion[food].relief,
        b.portion[food].illChance,
        b.portion[food].illness,
      ]);
    case 'starving':
      return [b.starvingAt, b.starvingPerDay];
    case 'collapse':
      return [b.collapseTicks];
    case 'illness':
      return [...b.illnessCost, b.recoverResting, b.recoverActive, b.seriousResting, b.seriousActive];
    case 'herbs':
      return HERBS.map((herb) => b.herbRelief[herb]);
    case 'bodies':
      return [b.bodyIllness];
    case 'catching':
      return [b.catching];
    case 'storms':
      return [...spells('storm'), b.skyTicks.clouds];
    case 'coldSpells':
      return spells('cold');
    case 'campfire':
      return [b.firewoodPerDay];
    case 'grain':
      return [b.grainRelief];
    case 'land':
      return b.lands.flatMap((l) => SEASONS.flatMap((s) => [l.berries[s], l.days[s]]));
    case 'planting':
      return [b.planting.field, b.planting.bush];
  }
}

/** How often a fact was observed by whoever found it out. */
export const experienceOf = (f: Fact) => f.told?.seen ?? f.count;

/** The listener knows nothing of it, or has only heard of it from someone with clearly less experience behind it. */
function believes(theirs: Fact, mine: Fact): boolean {
  if (mine.count === 0) return false;
  return theirs.count === 0 || (!!theirs.told && experienceOf(mine) >= LISTEN_TO_EXPERIENCE * theirs.told.seen);
}

/**
 * Whether what someone knows on a topic would be news to a neighbour with these facts. `knows` says which of its own
 * facts it knows anything about. What the neighbour has lived through or seen itself, hearsay never changes again:
 * such a fact is taken off the list, and not looked at the next time.
 */
function hasNews({ facts, open }: TopicFacts, mine: readonly Fact[], knows: readonly boolean[]): boolean {
  for (let k = 0; k < open.length; k++) {
    const i = open[k]!;
    if (!knows[i]) continue;
    const f = facts[i]!;
    if (f.count > 0 && !f.told) open.splice(k--, 1);
    else if (believes(f, mine[i]!)) return true;
  }
  return false;
}

function tell(world: World, v: Villager, n: Villager, topic: Topic): void {
  v.mind.factsTold += 1;
  const better = topic === 'berries' ? WILD_FOODS.filter((food) => knowsBerryBetter(v, n, food)) : [];
  for (const food of better) hearOfBerry(world, n, v, food, sense(world, n));
  const mine = factsOn(v.mind.beliefs, topic);
  let from = v.id;
  let herb: HerbKind | undefined;
  factsOn(n.mind.beliefs, topic).forEach((f, i) => {
    const heard = mine[i]!;
    if (!believes(f, heard)) return;
    const finder = heard.told?.from ?? v.id;
    // Of several herbs, the one that heals is the news.
    if (!herb) from = finder;
    if (topic === 'herbs' && heard.mean > 0) herb = HERBS[i];
    f.mean = heard.mean;
    f.count = TOLD_WEIGHT * n.traits.intelligence;
    f.told = { by: v.id, from: finder, seen: experienceOf(heard) };
  });
  // What it heard a berry is worth is an event of its own (hearOfBerry).
  if (better.length > 0) return;
  record(n, {
    tick: world.tick,
    kind: 'toldFact',
    neighbourId: v.id,
    topic,
    from,
    ...(herb && { herb }),
    ...(!sameVillage(world, v, n) && { at: villageAt(world, n) }),
  });
}

/** Who among the living still goes by what a villager found out and told, never having seen it themselves: how many people, and about what. */
export function legacyOf(world: World, id: number): { people: number; topics: Topic[] } {
  const topics = new Set<Topic>();
  let people = 0;
  for (const v of world.villagers) {
    if (!v.alive || v.id === id) continue;
    let goesByIt = false;
    for (const t of TOPICS) {
      if (!factsOn(v.mind.beliefs, t).some((f) => f.told?.from === id)) continue;
      topics.add(t);
      goesByIt = true;
    }
    if (goesByIt) people += 1;
  }
  return { people, topics: TOPICS.filter((t) => topics.has(t)) };
}

/** Twice a day, tells everyone awake in earshot who would listen, and takes its word, about the topic that is news to the most of them. */
export function talk(world: World, v: Villager): void {
  if (!world.talk || (world.tick + v.id) % TALK_INTERVAL_TICKS !== 0 || isAsleep(v)) return;
  const reach = SOCIAL_NOTICE_RADIUS * v.traits.sociability;
  const near = world.villagers.filter((n) => n.id !== v.id && inEarshot(world, v, n, reach) && trusts(world, n, v));
  const mine = factsOf(v.mind.beliefs);
  const berries = world.socialLearning && world.policy === 'learning';
  const topics = TOPICS.map((topic) => {
    const { facts } = mine[topic];
    return { topic, facts, knows: facts.map((f) => f.count > 0), listeners: [] as Villager[] };
  }).filter(({ topic, knows }) =>
    // What a berry is worth it may know from meals alone. Of anything else, it can only tell what it knows something about.
    topic === 'berries' ? berries : knows.includes(true),
  );
  for (const n of near) {
    const theirs = factsOf(n.mind.beliefs);
    for (const { topic, facts, knows, listeners } of topics) {
      const better = topic === 'berries' && WILD_FOODS.some((food) => knowsBerryBetter(v, n, food));
      if (better || hasNews(theirs[topic], facts, knows)) listeners.push(n);
    }
  }
  let best: { topic: Topic; listeners: Villager[] } | null = null;
  for (const t of topics) if (t.listeners.length > (best?.listeners.length ?? 0)) best = t;
  if (best) for (const n of best.listeners) tell(world, v, n, best.topic);
}
