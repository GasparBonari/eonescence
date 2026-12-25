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
import { record } from './diary';
import { cellDistance } from './grid';
import { hearOfBerry, knowsBerryBetter } from './learning';
import { HERBS, TOPICS, type Beliefs, type Fact, type Topic, type Villager, type World } from './types';
import { currentCell, isAsleep, sense } from './villager';

const BERRIES = ['amber', 'violet'] as const;

/** What a villager believes about a topic: always the same facts in the same order. */
export function factsOn(b: Beliefs, topic: Topic): Fact[] {
  const spells = (kind: 'cold' | 'storm') => [
    ...Object.values(b.harm[kind]),
    b.withFire[kind],
    b.withoutFire[kind],
    b.skyTicks[kind],
  ];
  switch (topic) {
    case 'berries':
      return BERRIES.flatMap((food) => [b.portion[food].relief, b.portion[food].illChance, b.portion[food].illness]);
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
    case 'storms':
      return [...spells('storm'), b.skyTicks.clouds];
    case 'coldSpells':
      return spells('cold');
    case 'campfire':
      return [b.firewoodPerDay];
    case 'grain':
      return [b.grainRelief];
  }
}

/** How often a fact was observed by whoever found it out. */
const experience = (f: Fact) => f.told?.seen ?? f.count;

/** The listener knows nothing of it, or has only heard of it from someone with clearly less experience behind it. */
function believes(theirs: Fact, mine: Fact): boolean {
  if (mine.count === 0) return false;
  return theirs.count === 0 || (!!theirs.told && experience(mine) >= LISTEN_TO_EXPERIENCE * theirs.told.seen);
}

/** Whether `n` would learn something from `v` about this. */
function hasNews(world: World, v: Villager, n: Villager, topic: Topic): boolean {
  if (topic === 'berries') {
    if (!world.socialLearning || world.policy !== 'learning') return false;
    if (BERRIES.some((food) => knowsBerryBetter(v, n, food))) return true;
  }
  const mine = factsOn(v.mind.beliefs, topic);
  return factsOn(n.mind.beliefs, topic).some((f, i) => believes(f, mine[i]!));
}

function tell(world: World, v: Villager, n: Villager, topic: Topic): void {
  v.mind.factsTold += 1;
  const better = topic === 'berries' ? BERRIES.filter((food) => knowsBerryBetter(v, n, food)) : [];
  for (const food of better) hearOfBerry(world, n, v, food, sense(world, n));
  const mine = factsOn(v.mind.beliefs, topic);
  let from = v.id;
  factsOn(n.mind.beliefs, topic).forEach((f, i) => {
    const heard = mine[i]!;
    if (!believes(f, heard)) return;
    from = heard.told?.from ?? v.id;
    f.mean = heard.mean;
    f.count = TOLD_WEIGHT * n.traits.intelligence;
    f.told = { by: v.id, from, seen: experience(heard) };
  });
  // What it heard a berry is worth is an event of its own (hearOfBerry).
  if (better.length === 0) record(n, { tick: world.tick, kind: 'toldFact', neighbourId: v.id, topic, from });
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

/** Twice a day, tells everyone awake in earshot who would listen about the topic that is news to the most of them. */
export function talk(world: World, v: Villager): void {
  if (!world.talk || (world.tick + v.id) % TALK_INTERVAL_TICKS !== 0 || isAsleep(v)) return;
  const here = currentCell(v);
  const reach = SOCIAL_NOTICE_RADIUS * v.traits.sociability;
  const near = world.villagers.filter(
    (n) => n.id !== v.id && n.alive && !isAsleep(n) && cellDistance(currentCell(n), here) <= reach,
  );
  let topic: Topic | null = null;
  let listeners: Villager[] = [];
  for (const t of TOPICS) {
    const eager = near.filter((n) => hasNews(world, v, n, t));
    if (eager.length > listeners.length) [topic, listeners] = [t, eager];
  }
  if (topic) for (const n of listeners) tell(world, v, n, topic);
}
