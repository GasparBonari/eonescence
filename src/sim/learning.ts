/**
 * Individual preference learning: Q-learning in which a meal ends the search for
 * food and a failed trip doesn't. A meal is judged by itself. After a failed
 * trip the villager is as hungry as before and has to choose again, so that trip
 * is judged by what still lies ahead too: what the villager itself expects of the
 * best it can do next. Walks for nothing add up that way, and one empty bush
 * isn't held against a berry that is easily found elsewhere.
 *
 * It decides only *what* to forage for. The plan decides *when* to look for food
 * (activity.ts), and what it has learned of bushes decides *where* (bushes.ts).
 *
 * Inputs are the villager's hunger band and which berry colours it knows a site
 * for. Which berry is harmful is never an input: it is learned from meals, and,
 * with social learning on, from seeing neighbours fall ill after theirs or find
 * a bush empty, and from being told by whoever has eaten or seen more of it.
 */
import {
  DIARY_PREFERENCE_LEAD,
  FACT_MEMORY,
  FAILED_TRIP_PENALTY,
  HIDDEN_UNITS,
  NETWORK_LEARNING_RATE,
  NETWORK_SOCIAL_LEARNING_RATE,
  NETWORK_VALUE_SCALE,
  HIGH_HUNGER,
  LEARNING_RATE,
  LISTEN_TO_EXPERIENCE,
  RANDOM_TRY_CHANCE,
  RECENT_UPDATES,
  REWARD_PER_HEALTH_LOST,
  REWARD_PER_HUNGER_REDUCED,
  REWARD_PER_URGENT_HUNGER_REDUCED,
  SEEN_WEIGHT,
  SOCIAL_LEARNING_RATE,
  SOCIAL_NOTICE_RADIUS,
  URGENT_HUNGER,
} from './constants';
import { note, record } from './diary';
import { cellAt, cellDistance } from './grid';
import { contributions, createNetwork, forward, train } from './network';
import { deriveRng, nextFloat, nextInt } from './rng';
import { forWatchers, known, mealTicks, noteFoodOutcome, sicknessCost, starvingToll } from './activity';
import { FORAGE_ACTIONS, Region, SENSES } from './types';
import type {
  BerryColour,
  ChoiceOutcome,
  FoodKind,
  ForageAction,
  ForageDecision,
  GrainChoice,
  HungerBand,
  Learning,
  LearningUpdate,
  PortionChoice,
  RegionId,
  Sense,
  StillLooking,
  ValueParts,
  ValueTable,
  Villager,
  WalkTolls,
  WildFood,
  World,
} from './types';

const zeros = (): Record<ForageAction, number> => ({ amber: 0, violet: 0, explore: 0, granary: 0, drop: 0, fish: 0 });

function zeroTable(): ValueTable {
  return { low: zeros(), high: zeros() };
}

export function createLearning(seed: string, id: number): Learning {
  return {
    values: zeroTable(),
    tries: zeroTable(),
    seen: zeroTable(),
    seenFailed: zeros(),
    pending: null,
    lastDecision: null,
    updates: [],
    lastSeen: null,
    decisions: 0,
    lastBush: null,
    lastPortion: null,
    heard: { amber: { times: 0, by: null }, violet: { times: 0, by: null }, fish: { times: 0, by: null } },
    eaten: { amber: { portions: 0, ill: 0 }, violet: { portions: 0, ill: 0 } },
    rng: deriveRng(seed, `choices/${id}`),
    network: createNetwork(SENSES.length, HIDDEN_UNITS, FORAGE_ACTIONS.length, deriveRng(seed, `network/${id}`)),
  };
}

export function hungerBand(hunger: number): HungerBand {
  return hunger >= HIGH_HUNGER ? 'high' : 'low';
}

/**
 * How much a level of hunger costs, in reward points: REWARD_PER_HUNGER_REDUCED
 * per point, plus REWARD_PER_URGENT_HUNGER_REDUCED per point above URGENT_HUNGER.
 */
export function hungerCost(hunger: number): number {
  const urgent = hunger > URGENT_HUNGER ? hunger - URGENT_HUNGER : 0;
  return REWARD_PER_HUNGER_REDUCED * hunger + REWARD_PER_URGENT_HUNGER_REDUCED * urgent;
}

/** Reward for one resolved choice, in reward points: hunger cost removed, minus health lost. */
export function choiceReward(startHunger: number, endHunger: number, healthLost: number, failed: boolean): number {
  return (
    hungerCost(startHunger) -
    hungerCost(endHunger) -
    REWARD_PER_HEALTH_LOST * healthLost -
    (failed ? FAILED_TRIP_PENALTY : 0)
  );
}

/**
 * Picks an action among the valid ones. Learning: a random try with
 * probability RANDOM_TRY_CHANCE, otherwise the highest value, ties broken by
 * the villager's choice stream. Random policy: uniformly at random.
 */
/** The network's value of each action, in reward points, for what the villager senses. */
export function networkValues(learning: Learning, senses: readonly number[]): Record<ForageAction, number> {
  const out = forward(learning.network, senses).out;
  const values = zeros();
  FORAGE_ACTIONS.forEach((a, i) => (values[a] = (out[i] ?? 0) * NETWORK_VALUE_SCALE));
  return values;
}

/** What the network's value of `action` is made of, in reward points: a part per sense plus a baseline. */
export function valueParts(learning: Learning, senses: readonly number[], action: ForageAction): ValueParts {
  const { baseline, parts } = contributions(learning.network, senses, FORAGE_ACTIONS.indexOf(action));
  return { baseline: baseline * NETWORK_VALUE_SCALE, parts: parts.map((p) => p * NETWORK_VALUE_SCALE) };
}

/** What it expects of each option, in reward points, for what it senses: by its network, or by the table it replaced. */
export function valuesNow(world: World, v: Villager, senses: readonly number[]): Record<ForageAction, number> {
  return world.learner === 'network'
    ? networkValues(v.learning, senses)
    : { ...v.learning.values[hungerBand(v.hunger)] };
}

/** The same values, less what it reckons starving on a long walk would cost it. */
export function lessTolls(values: Record<ForageAction, number>, tolls: WalkTolls): Record<ForageAction, number> {
  const less = { ...values };
  for (const a of FORAGE_ACTIONS) less[a] -= tolls[a] ?? 0;
  return less;
}

/**
 * A made-up moment to ask every network the same question: hungry, otherwise well, on green land, with a bush of
 * either berry beside it that is sure to have food. Senses in SENSES order.
 */
const PREFERENCE_PROBE: Readonly<Record<Sense, number>> = {
  hunger: 0.6,
  hungerAboveHalf: 0.2,
  health: 1,
  energy: 1,
  amberNear: 1,
  violetNear: 1,
  amberLikely: 1,
  violetLikely: 1,
  dryLand: 0,
  sitesKnown: 0.5,
  granaryNear: 0,
  granaryHadFood: 0,
  dropNear: 0,
  fishNear: 0,
  fishLikely: 0,
};

/** What it expects of either berry at that moment. */
export function berryValues(world: World, v: Villager): Record<ForageAction, number> {
  if (world.learner !== 'network') return v.learning.values.high;
  return networkValues(
    v.learning,
    SENSES.map((s) => PREFERENCE_PROBE[s]),
  );
}

/** For the diary, once a day: which berry it has come to expect more of, when that is new. */
export function notePreference(world: World, v: Villager): void {
  const { amber, violet } = berryValues(world, v);
  if (Math.abs(amber - violet) < DIARY_PREFERENCE_LEAD) return;
  const food = amber > violet ? 'amber' : 'violet';
  const last = v.diary.filter((e) => e.kind === 'prefers').at(-1);
  if (last?.food !== food) note(v, { tick: world.tick, kind: 'prefers', food, expects: { amber, violet } });
}

export function chooseAction(
  world: World,
  v: Villager,
  valid: readonly ForageAction[],
  senses: readonly number[],
  expected: readonly WildFood[],
  tolls: WalkTolls = {},
  grain: GrainChoice | null = null,
): ForageDecision {
  const learning = v.learning;
  const band = hungerBand(v.hunger);
  const values = lessTolls(valuesNow(world, v, senses), tolls);
  const pick = (options: readonly ForageAction[]): ForageAction =>
    options.length === 1
      ? (options[0] as ForageAction)
      : (options[nextInt(learning.rng, options.length)] as ForageAction);

  let action: ForageAction;
  let random: boolean;
  if (world.policy === 'random' || nextFloat(learning.rng) < RANDOM_TRY_CHANCE) {
    action = pick(valid);
    random = true;
  } else {
    let best = -Infinity;
    for (const a of valid) if (values[a] > best) best = values[a];
    action = pick(valid.filter((a) => values[a] === best));
    random = false;
  }

  const decision: ForageDecision = {
    tick: world.tick,
    band,
    hunger: v.hunger,
    valid: [...valid],
    ...(grain ? { grain } : {}),
    expected: [...expected],
    values,
    ...(Object.keys(tolls).length > 0 ? { tolls } : {}),
    senses: [...senses],
    parts: world.learner === 'network' ? valueParts(learning, senses, action) : null,
    action,
    random,
  };
  learning.decisions += 1;
  learning.lastDecision = decision;
  return decision;
}

export function beginChoice(v: Villager, decision: ForageDecision): void {
  v.learning.pending = {
    decision,
    startHunger: v.hunger,
    healthLost: 0,
    portions: 0,
    food: null,
    sickness: 0,
    startIllness: v.sick?.level ?? 0,
  };
}

/** Counts health lost toward the pending choice's reward and the villager's total. */
export function noteHealthLost(v: Villager, amount: number): void {
  if (amount <= 0) return;
  v.healthLost += amount;
  if (v.learning.pending) v.learning.pending.healthLost += amount;
}

/** Records one portion eaten, and the points of illness it brought on. */
export function noteMeal(v: Villager, food: FoodKind, illness: number): void {
  if (v.learning.pending) {
    v.learning.pending.portions += 1;
    v.learning.pending.food = food;
    v.learning.pending.sickness += illness;
  }
  if (food === 'drop' || food === 'grain' || food === 'fish') return;
  v.learning.eaten[food].portions += 1;
  if (illness > 0) v.learning.eaten[food].ill += 1;
}

/**
 * Weighs another portion of the berry it is eating, by what it has learned: the
 * hunger it would take away and the starving that would spare it before its next
 * meal, against the illness it may bring on. It knows nothing against a berry
 * until one has made it ill, or a neighbour it saw or listened to. It has
 * another if that is worth more than nothing.
 */
export function weighPortion(world: World, v: Villager, food: BerryColour): PortionChoice {
  const { mealRelief, portion } = v.mind.beliefs;
  const { relief, illChance, illness } = portion[food];
  const after = Math.max(0, v.hunger - known(relief, known(mealRelief, v.hunger)));
  const cost = (hunger: number) => hungerCost(hunger) + starvingToll(world, v, hunger, mealTicks(v.mind.beliefs));
  const gain = cost(v.hunger) - cost(after);
  const risk = known(illChance) * sicknessCost(world, v, v.sick?.level ?? 0, known(illness));
  const choice = { tick: world.tick, food, hunger: v.hunger, gain, cost: risk, ate: gain > risk };
  v.learning.lastPortion = choice;
  return choice;
}

/** What this learner expects of the best a villager still looking for food can do. */
function bestAhead(world: World, learning: Learning, { valid, senses, band }: StillLooking): number {
  const values = world.learner === 'network' ? networkValues(learning, senses) : learning.values[band];
  return Math.max(...valid.map((a) => values[a]));
}

/**
 * Applies the reward for the pending choice once, measured from the villager's
 * needs since the decision, and updates that one value:
 * `Q += LEARNING_RATE × (reward − Q)`. After a failed trip `next` says where it
 * is left, and what it expects from there counts as well (ahead):
 * `Q += LEARNING_RATE × (reward + ahead − Q)`.
 */
export function resolveChoice(
  world: World,
  v: Villager,
  outcome: ChoiceOutcome,
  next: StillLooking | null = null,
): LearningUpdate | null {
  const learning = v.learning;
  const pending = learning.pending;
  if (!pending) return null;
  learning.pending = null;
  if (outcome !== 'died') noteFoodOutcome(v, outcome === 'failed');
  const { band, action } = pending.decision;
  const hungerReduced = pending.startHunger - v.hunger;
  // An illness costs health for days; the meal that brought it on is judged at once, by what the villager has learned one costs.
  const harm = pending.healthLost + sicknessCost(world, v, pending.startIllness, pending.sickness);
  const reward = choiceReward(pending.startHunger, v.hunger, harm, outcome === 'failed');
  const seen = {
    tick: world.tick,
    band,
    outcome,
    startHunger: pending.startHunger,
    hungerReduced,
    healthLost: pending.healthLost,
    sickness: pending.sickness,
    portions: pending.portions,
    reward,
  };

  // A meal, and whether it made the villager ill, is visible to neighbours.
  const food = pending.food;
  if (outcome !== 'failed' && food !== null)
    witnessMeal(world, v, food === 'grain' ? 'granary' : food, seen, pending.decision.senses);
  if (!world.aftermath) next = null;
  // So is a trip that comes to nothing, and what a search turns up.
  const found = action === 'explore' && outcome === 'ate' && food !== null;
  if (world.aftermath && (next || found)) witnessTrip(world, v, action, seen, pending.decision.senses, next);

  // With nothing else known, searching was the only option: there was no choice to learn from.
  if (pending.decision.valid.length === 1) return null;
  const ahead = next && bestAhead(world, learning, next);
  const { before, after } = learn(
    world,
    learning,
    pending.decision.senses,
    band,
    action,
    reward + (ahead ?? 0),
    LEARNING_RATE,
    v.traits.intelligence,
  );
  learning.tries[band][action] += 1;

  const update: LearningUpdate = { ...seen, source: 'own', neighbourId: null, action, ahead, before, after };
  pushUpdate(learning, update);
  return update;
}

/** Moves the value of `action` toward `reward`: the table cell at `rate`, or the network by one gradient step. Both rates × intelligence. */
function learn(
  world: World,
  learning: Learning,
  senses: readonly number[],
  band: HungerBand,
  action: ForageAction,
  reward: number,
  rate: number,
  intelligence: number,
): { before: number; after: number } {
  if (world.learner === 'network') {
    const index = FORAGE_ACTIONS.indexOf(action);
    const networkRate = rate === LEARNING_RATE ? NETWORK_LEARNING_RATE : NETWORK_SOCIAL_LEARNING_RATE;
    const before = train(learning.network, senses, index, reward / NETWORK_VALUE_SCALE, networkRate * intelligence);
    return { before: before * NETWORK_VALUE_SCALE, after: networkValues(learning, senses)[action] };
  }
  const before = learning.values[band][action];
  const after = before + rate * intelligence * (reward - before);
  learning.values[band][action] = after;
  return { before, after };
}

function pushUpdate(learning: Learning, update: LearningUpdate): void {
  learning.updates.push(update);
  if (learning.updates.length > RECENT_UPDATES) learning.updates.shift();
}

/**
 * Social learning: awake villagers near a neighbour who has just eaten
 * update their own value for that food towards the neighbour's measured
 * reward, at the social rate. Good meals and illness alike, so what they learn
 * is not biased towards either (docs/DECISIONS.md). Once per meal; no
 * randomness, villagers in id order. Only illness is recorded as an event.
 */
type SeenMeal = Pick<
  LearningUpdate,
  'tick' | 'band' | 'outcome' | 'startHunger' | 'hungerReduced' | 'healthLost' | 'sickness' | 'portions' | 'reward'
>;

function witnessMeal(
  world: World,
  eater: Villager,
  food: Exclude<ForageAction, 'explore'>,
  seen: SeenMeal,
  senses: readonly number[],
): void {
  const band = seen.band;
  if (!world.socialLearning || world.policy !== 'learning') return;
  const here = cellAt(world.terrain, eater.x, eater.z);
  const region = (world.terrain.regions[here] ?? Region.None) as RegionId;
  for (const w of world.villagers) {
    if (w.id === eater.id || !w.alive) continue;
    if ((w.task.kind === 'rest' && w.task.resting) || w.task.kind === 'held') continue;
    if (
      cellDistance(world.terrain, cellAt(world.terrain, w.x, w.z), here) >
      SOCIAL_NOTICE_RADIUS * w.traits.sociability
    )
      continue;
    const learning = w.learning;
    const { before, after } = learn(
      world,
      learning,
      senses,
      band,
      food,
      seen.reward,
      SOCIAL_LEARNING_RATE,
      w.traits.intelligence,
    );
    learning.seen[band][food] += 1;
    learning.lastSeen = {
      ...seen,
      source: 'neighbour',
      neighbourId: eater.id,
      action: food,
      ahead: null,
      before,
      after,
    };
    if (seen.sickness <= 0 || food === 'granary' || food === 'drop' || food === 'fish') continue;
    record(w, { tick: world.tick, kind: 'sawIll', neighbourId: eater.id, food, region });
  }
}

/**
 * A neighbour's trip to food or its search for some came to nothing, or its
 * search turned something up: whoever sees it learns what such a choice brings,
 * as from a meal. Seeing only the trips to a bush that end with food would make
 * a berry look easier to get than it is, and seeing none of the searches fail
 * would make searching look better than walking to a bush (docs/DECISIONS.md).
 * What still lies ahead each judges by its own values: nobody can see what the
 * neighbour expects.
 */
function witnessTrip(
  world: World,
  v: Villager,
  action: ForageAction,
  seen: SeenMeal,
  senses: readonly number[],
  next: StillLooking | null,
): void {
  if (!world.socialLearning || world.policy !== 'learning') return;
  forWatchers(world, v, (w) => {
    const { learning } = w;
    const ahead = next && bestAhead(world, learning, next);
    const { before, after } = learn(
      world,
      learning,
      senses,
      seen.band,
      action,
      seen.reward + (ahead ?? 0),
      SOCIAL_LEARNING_RATE,
      w.traits.intelligence,
    );
    if (next) {
      learning.seenFailed[action] += 1;
      learning.lastSeen = { ...seen, source: 'neighbour', neighbourId: v.id, action, ahead, before, after };
    } else learning.seen[seen.band][action] += 1;
  });
}

/**
 * The villager gave up on its choice for another reason (tiredness, or to choose
 * again). A meal already started still counts; otherwise nothing is learned.
 */
export function endChoice(world: World, v: Villager): void {
  if (v.learning.pending && v.learning.pending.portions > 0) resolveChoice(world, v, 'ate');
  else v.learning.pending = null;
}

/**
 * Meals of a berry it has learned from, as far as they count (FACT_MEMORY): its own, and at
 * SEEN_WEIGHT those it saw and those it was told of, since either moves its network as much.
 */
function mealsLearnedFrom({ tries, seen, heard }: Learning, food: WildFood): number {
  const own = tries.low[food] + tries.high[food];
  return Math.min(FACT_MEMORY, own + SEEN_WEIGHT * (seen.low[food] + seen.high[food] + heard[food].times));
}

/** Whether the teller has learned from so many more meals of this berry that the listener believes it. */
export function knowsBerryBetter(teller: Villager, listener: Villager, food: WildFood): boolean {
  const theirs = mealsLearnedFrom(teller.learning, food);
  return theirs >= 1 && theirs >= LISTEN_TO_EXPERIENCE * mealsLearnedFrom(listener.learning, food);
}

/**
 * A neighbour tells it what a berry is worth: one learning step, as from a meal
 * it saw, toward what the neighbour's own network expects of that berry in the
 * listener's situation (`senses`).
 */
export function hearOfBerry(
  world: World,
  v: Villager,
  teller: Villager,
  food: WildFood,
  senses: readonly number[],
): void {
  const band = hungerBand(v.hunger);
  const value =
    world.learner === 'network' ? networkValues(teller.learning, senses)[food] : teller.learning.values[band][food];
  learn(world, v.learning, senses, band, food, value, SOCIAL_LEARNING_RATE, v.traits.intelligence);
  v.learning.heard[food].times += 1;
  v.learning.heard[food].by = teller.id;
  record(v, { tick: world.tick, kind: 'toldBerry', neighbourId: teller.id, food, value });
}
