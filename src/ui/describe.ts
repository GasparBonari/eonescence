/**
 * Turns simulation state into words. Every sentence comes from real state or
 * recorded events; nothing here invents a villager's reasoning.
 */
import {
  DROUGHT_END_TICK,
  DROUGHT_START_TICK,
  HIGH_HUNGER,
  RANDOM_TRY_CHANCE,
  REGIONS,
  TICKS_PER_DAY,
  type BerryColour,
  type ChallengeState,
  type DeathCause,
  type FoodKind,
  type ForageAction,
  type ForageDecision,
  type HungerBand,
  type LearningUpdate,
  type LoggedCommand,
  type RegionId,
  type Terrain,
  type VillagerEvent,
} from '../sim';
import type { PatchInfo, VillagerDetail } from '../worker/protocol';

export function foodName(kind: FoodKind): string {
  return kind === 'drop' ? 'the food drop' : `${kind} berries`;
}

export function placePhrase(terrain: Terrain, cell: number): string {
  return REGIONS[(terrain.regions[cell] ?? 0) as RegionId].phrase;
}

export function dayOf(tick: number): number {
  return Math.floor(tick / TICKS_PER_DAY) + 1;
}

export function taskText(v: VillagerDetail, patches: PatchInfo[], terrain: Terrain): string {
  const task = v.task;
  switch (task.kind) {
    case 'dead':
      return 'Dead';
    case 'forage': {
      const patch = patches[task.patchId];
      if (!patch) return 'Going for food';
      const what = `${foodName(patch.kind)} ${placePhrase(terrain, patch.cell)}`;
      return v.route.length > 0 ? `Walking to ${what}` : `Reaching for ${what}`;
    }
    case 'eat': {
      const patch = patches[task.patchId];
      return patch ? `Eating ${foodName(patch.kind)}` : 'Eating';
    }
    case 'explore':
      return `Looking for food ${placePhrase(terrain, task.destination)}`;
    case 'rest':
      return task.resting ? 'Resting' : 'Walking home to rest';
    case 'wander':
      return `Strolling ${placePhrase(terrain, task.destination)}`;
    case 'idle':
      return 'Standing about';
  }
}

/** Event text. `nameOf` turns a villager id into a name, for events about neighbours. */
export function eventText(e: VillagerEvent, nameOf: (id: number) => string = () => 'a neighbour'): string {
  const where = 'region' in e ? REGIONS[e.region].phrase : '';
  switch (e.kind) {
    case 'ate': {
      const ill = e.healthLost > 0 ? `, then felt ill (health −${Math.round(e.healthLost)})` : '';
      return `Ate ${foodName(e.food)} ${where} (hunger −${Math.round(e.hungerRelief)})${ill}`;
    }
    case 'emptyPatch':
      return `Found ${foodName(e.food)} ${where} already eaten`;
    case 'found':
      return `Spotted ${foodName(e.food)} ${where}`;
    case 'noticedDrop':
      return `Noticed a food drop ${where}`;
    case 'unreachable':
      return `Couldn't find a way to ${foodName(e.food)} ${where}`;
    case 'exploring':
      return e.knewFood ? `Set out to explore ${where}` : `Knew of no food, so set out to explore ${where}`;
    case 'starving':
      return 'Started starving';
    case 'joined':
      return `Joined Riverbend ${where}`;
    case 'died':
      return `Died of ${e.cause}`;
    case 'sawIll':
      return `Saw ${nameOf(e.neighbourId)} fall ill after eating ${foodName(e.food)} ${where}`;
  }
}

// ── Learning ────────────────────────────────────────────────────────────────

export const ACTION_LABELS: Record<ForageAction, string> = { amber: 'Amber', violet: 'Violet', explore: 'Explore' };
export const BAND_LABELS: Record<HungerBand, string> = {
  low: `Hunger below ${HIGH_HUNGER}`,
  high: `Hunger ${HIGH_HUNGER}+`,
};
const BAND_PHRASE: Record<HungerBand, string> = { low: 'when hunger is low', high: 'when hunger is high' };

/** A value in reward points with an explicit sign, e.g. +0.8 or −2.1. */
export function signed(x: number, digits = 1): string {
  const rounded = Number(x.toFixed(digits));
  return `${rounded < 0 ? '−' : '+'}${Math.abs(rounded).toFixed(digits)}`;
}

function actionPhrase(a: ForageAction): string {
  return a === 'explore' ? 'to explore' : a;
}

function knownText(valid: readonly ForageAction[]): string {
  const colours = valid.filter((a) => a !== 'explore');
  if (colours.length === 0) return 'knew of no berries';
  if (colours.length === 1) return `knew of ${colours[0]} berries only`;
  return 'knew of amber and violet berries';
}

/** The last foraging decision, in sentences built from the values it was made with. */
export function decisionText(name: string, d: ForageDecision): string[] {
  const lines = [`Day ${dayOf(d.tick)}: hunger ${Math.round(d.hunger)}, and ${name} ${knownText(d.valid)}.`];
  if (d.valid.length === 1) {
    lines.push('Exploring was the only option, so there was no choice to learn from.');
    return lines;
  }
  lines.push(
    `Values ${BAND_PHRASE[d.band]}: ${d.valid.map((a) => `${ACTION_LABELS[a].toLowerCase()} ${signed(d.values[a])}`).join(', ')}.`,
  );
  if (d.random) {
    lines.push(
      `${name} made a random try and chose ${actionPhrase(d.action)} (${Math.round(RANDOM_TRY_CHANCE * 100)}% of choices are random, so other options keep getting tested).`,
    );
  } else {
    const best = d.values[d.action];
    const tied = d.valid.filter((a) => d.values[a] === best).length > 1;
    lines.push(
      tied
        ? `${name} chose ${actionPhrase(d.action)}: tied for the highest value, picked at random.`
        : `${name} chose ${actionPhrase(d.action)}, the highest value.`,
    );
  }
  return lines;
}

function hungerChange(reduced: number): string {
  const r = Math.round(reduced);
  return r >= 0 ? `hunger −${r}` : `hunger +${-r}`;
}

/** What one learning update measured and how the value moved. */
export function updateText(
  u: LearningUpdate,
  nameOf: (id: number) => string = () => 'a neighbour',
): { headline: string; detail: string } {
  const headline = `${ACTION_LABELS[u.action]} ${BAND_PHRASE[u.band]}: ${signed(u.before)} → ${signed(u.after)}`;
  const health = u.healthLost > 0 ? `, health −${Math.round(u.healthLost)}` : '';
  const portions = `${u.portions} ${u.portions === 1 ? 'portion' : 'portions'}`;
  if (u.source === 'neighbour') {
    const who = u.neighbourId === null ? 'a neighbour' : nameOf(u.neighbourId);
    const seenWhat =
      u.outcome === 'died'
        ? `Saw ${who} die after eating ${portions}`
        : u.sickness > 0
          ? `Saw ${who} fall ill after eating ${portions}`
          : `Saw ${who} eat ${portions} without falling ill`;
    return {
      headline,
      detail: `${seenWhat} (${hungerChange(u.hungerReduced)}${health}, reward ${signed(u.reward)}). Learned at half the weight of its own meals.`,
    };
  }
  let what: string;
  switch (u.outcome) {
    case 'ate':
      what = u.action === 'explore' ? `Found new food and ate ${portions}` : `Ate ${portions}`;
      break;
    case 'failed':
      what =
        u.action === 'explore'
          ? 'Found no new food (−1 for a wasted trip)'
          : 'The food was gone (−1 for a wasted trip)';
      break;
    case 'died':
      what = 'Died before it was over';
      break;
  }
  return {
    headline,
    detail: `${what}. Since the choice: ${hungerChange(u.hungerReduced)}${health}. Reward ${signed(u.reward)}.`,
  };
}

/** How often each berry has made the villager ill so far. */
export function illnessText(
  name: string,
  eaten: Record<BerryColour, { portions: number; ill: number }>,
): string | null {
  const parts = (['amber', 'violet'] as const)
    .filter((c) => eaten[c].portions > 0)
    .map((c) => `${c} ${eaten[c].ill} of ${eaten[c].portions} portions`);
  if (parts.length === 0) return null;
  return `So far ${name} has felt ill after ${parts.join(' and ')}.`;
}

// ── The Long Dry ────────────────────────────────────────────────────────────

/** One intervention, e.g. "Day 12 · Food drop in the village". */
export function interventionText(entry: LoggedCommand, terrain: Terrain): string {
  const when = `Day ${dayOf(entry.tick)}`;
  switch (entry.command.type) {
    case 'placeFood':
      return `${when} · Food drop ${placePhrase(terrain, entry.command.cell)}`;
    case 'rainBurst':
      return `${when} · Rain burst`;
    case 'setWeather':
      return `${when} · ${entry.command.weather === 'drought' ? 'Drought' : 'Rain'}`;
    case 'addVillager':
      return `${when} · ${entry.command.name.trim()} joined`;
  }
}

/** The challenge's weather in words, from the schedule and any rain burst. */
export function challengeWeatherText(tick: number, challenge: ChallengeState): string {
  if (challenge.rainUntilTick !== null && tick < challenge.rainUntilTick) {
    const days = (challenge.rainUntilTick - tick) / TICKS_PER_DAY;
    return `Rain burst · full regrowth for ${days.toFixed(1)} more ${days > 1.05 ? 'days' : 'day'}`;
  }
  if (tick < DROUGHT_START_TICK) return `Normal rainfall · drought from day ${dayOf(DROUGHT_START_TICK)}`;
  if (tick < DROUGHT_END_TICK) return `Drought until the end of day ${dayOf(DROUGHT_END_TICK - 1)}`;
  return 'The rain is back · full regrowth';
}

export function lossesText(losses: Record<DeathCause, number>): string {
  const parts = (['starvation', 'sickness'] as const).filter((c) => losses[c] > 0).map((c) => `${losses[c]} to ${c}`);
  return parts.length ? parts.join(', ') : 'none';
}
