/**
 * Individual preference learning: a contextual bandit (tabular Q-learning with
 * a discount of zero). It decides only *what* to forage for. Utility scores
 * decide *when* to look for food, and the nearest-site rule decides *where*.
 *
 * Inputs are the villager's hunger band and which berry colours it knows a site
 * for. Which berry is harmful is never an input: it is learned from meals.
 */
import {
  FAILED_TRIP_PENALTY,
  HIGH_HUNGER,
  LEARNING_RATE,
  RANDOM_TRY_CHANCE,
  RECENT_UPDATES,
  REWARD_PER_HEALTH_LOST,
  REWARD_PER_HUNGER_REDUCED,
} from './constants';
import { deriveRng, nextFloat, nextInt } from './rng';
import type {
  BerryColour,
  ChoiceOutcome,
  ForageAction,
  ForageDecision,
  HungerBand,
  Learning,
  LearningUpdate,
  ValueTable,
  Villager,
  World,
} from './types';

function zeroTable(): ValueTable {
  return {
    low: { amber: 0, violet: 0, explore: 0 },
    high: { amber: 0, violet: 0, explore: 0 },
  };
}

export function createLearning(seed: string, id: number): Learning {
  return {
    values: zeroTable(),
    tries: zeroTable(),
    pending: null,
    lastDecision: null,
    updates: [],
    decisions: 0,
    eaten: { amber: { portions: 0, ill: 0 }, violet: { portions: 0, ill: 0 } },
    rng: deriveRng(seed, `choices/${id}`),
  };
}

export function hungerBand(hunger: number): HungerBand {
  return hunger >= HIGH_HUNGER ? 'high' : 'low';
}

/** Reward for one resolved choice, in reward points. */
export function choiceReward(hungerReduced: number, healthLost: number, failed: boolean): number {
  return (
    REWARD_PER_HUNGER_REDUCED * hungerReduced - REWARD_PER_HEALTH_LOST * healthLost - (failed ? FAILED_TRIP_PENALTY : 0)
  );
}

/**
 * Picks an action among the valid ones. Learning: a random try with
 * probability RANDOM_TRY_CHANCE, otherwise the highest value, ties broken by
 * the villager's choice stream. Random policy: uniformly at random.
 */
export function chooseAction(world: World, v: Villager, valid: readonly ForageAction[]): ForageDecision {
  const learning = v.learning;
  const band = hungerBand(v.hunger);
  const values = { ...learning.values[band] };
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
    values,
    action,
    random,
  };
  learning.decisions += 1;
  learning.lastDecision = decision;
  return decision;
}

export function beginChoice(v: Villager, decision: ForageDecision): void {
  v.learning.pending = { decision, startHunger: v.hunger, healthLost: 0, portions: 0 };
}

/** Counts health lost toward the pending choice's reward and the villager's total. */
export function noteHealthLost(v: Villager, amount: number): void {
  if (amount <= 0) return;
  v.healthLost += amount;
  if (v.learning.pending) v.learning.pending.healthLost += amount;
}

/** Records one portion eaten. */
export function noteMeal(v: Villager, food: BerryColour | 'drop', healthLost: number): void {
  if (v.learning.pending) v.learning.pending.portions += 1;
  if (food === 'drop') return;
  v.learning.eaten[food].portions += 1;
  if (healthLost > 0) v.learning.eaten[food].ill += 1;
}

/**
 * Applies the reward for the pending choice once, measured from the villager's
 * needs since the decision, and updates that one value:
 * `Q += LEARNING_RATE × (reward − Q)`.
 */
export function resolveChoice(world: World, v: Villager, outcome: ChoiceOutcome): LearningUpdate | null {
  const learning = v.learning;
  const pending = learning.pending;
  if (!pending) return null;
  learning.pending = null;
  // With nothing else known, searching was the only option: there was no choice to learn from.
  if (pending.decision.valid.length === 1) return null;

  const { band, action } = pending.decision;
  const hungerReduced = pending.startHunger - v.hunger;
  const reward = choiceReward(hungerReduced, pending.healthLost, outcome === 'failed');
  const before = learning.values[band][action];
  const after = before + LEARNING_RATE * (reward - before);
  learning.values[band][action] = after;
  learning.tries[band][action] += 1;

  const update: LearningUpdate = {
    tick: world.tick,
    band,
    action,
    outcome,
    hungerReduced,
    healthLost: pending.healthLost,
    portions: pending.portions,
    reward,
    before,
    after,
  };
  learning.updates.push(update);
  if (learning.updates.length > RECENT_UPDATES) learning.updates.shift();
  return update;
}

/**
 * The villager gave up on its choice for another reason (tiredness, a food
 * drop). A meal already started still counts; otherwise nothing is learned.
 */
export function endChoice(world: World, v: Villager): void {
  if (v.learning.pending && v.learning.pending.portions > 0) resolveChoice(world, v, 'ate');
  else v.learning.pending = null;
}
