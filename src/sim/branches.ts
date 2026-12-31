/**
 * Experiments fork one world into two independent branches. A branch is a
 * deep copy: nothing done to one can reach the other.
 */
import { applyCommand } from './commands';
import { edibleCounts } from './food';
import { TICKS_PER_DAY } from './constants';
import type { Weather, World } from './types';

/**
 * Deep copy of plain world data: objects, arrays, typed arrays and primitives
 * (the World holds nothing else). The engine compiles without DOM types, so it
 * can't rely on structuredClone.
 */
export function clonePlain<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (ArrayBuffer.isView(value)) return (value as unknown as Uint8Array).slice() as unknown as T;
  if (Array.isArray(value)) return value.map((item: unknown) => clonePlain(item)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) out[key] = clonePlain(item);
  return out as T;
}

/** A copy of the world for an experiment branch: a sandbox world with the given weather. */
export function forkBranch(world: World, weather: Weather): World {
  const branch = clonePlain(world);
  branch.challenge = null;
  applyCommand(branch, { type: 'setWeather', weather });
  return branch;
}

/**
 * What an experiment compares. Branch A is the world as it is; branch B
 * differs in one thing:
 * - drought: A has normal rainfall, B drought, for the whole run.
 * - noLearning: B's villagers choose what food to seek at random from now on.
 * - noNeighbours: B's villagers stop learning from the meals they see neighbours eat, and tell each other nothing.
 */
export type ExperimentScenario = 'drought' | 'noLearning' | 'noNeighbours';
export const EXPERIMENT_SCENARIOS: readonly ExperimentScenario[] = ['drought', 'noLearning', 'noNeighbours'];

/** The two branches of a scenario: identical copies of the world except for B's one change. */
export function forkScenario(world: World, scenario: ExperimentScenario): { a: World; b: World } {
  if (scenario === 'drought') return { a: forkBranch(world, 'normal'), b: forkBranch(world, 'drought') };
  const a = forkBranch(world, world.weather);
  const b = forkBranch(world, world.weather);
  return {
    a,
    b: scenario === 'noLearning' ? { ...b, policy: 'random' } : { ...b, socialLearning: false, talk: false },
  };
}

/** One point of an experiment's chart strip. */
export interface BranchSample {
  alive: number;
  /** Edible portions on the map. */
  food: number;
  /** Mean hunger of the living. */
  hunger: number;
}

export function sampleBranch(world: World): BranchSample {
  const living = world.villagers.filter((v) => v.alive);
  const counts = edibleCounts(world);
  return {
    alive: living.length,
    food: counts.amber + counts.violet + counts.drop + counts.fish,
    hunger: living.length ? living.reduce((s, v) => s + v.hunger, 0) / living.length : 0,
  };
}

export const EXPERIMENT_DAYS = 60;
export const EXPERIMENT_TICKS = EXPERIMENT_DAYS * TICKS_PER_DAY;
