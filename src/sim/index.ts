/**
 * The simulation engine. Pure TypeScript: no DOM, no rendering, no wall-clock
 * time, no unseeded randomness. Enforced by tsconfig.sim.json and ESLint.
 */
export * from './constants';
export * from './rng';
export * from './types';
export * from './grid';
export { findPath, reachableFrom } from './pathfinding';
export { createWorld, CLOTHING_COLOURS, HAIR_COLOURS, type WorldOptions } from './world';
export { step } from './step';
export {
  applyCommand,
  checkFoodPlacement,
  placementProblem,
  replayTo,
  PLACEMENT_MESSAGES,
  type PlacementProblem,
  type CommandResult,
} from './commands';
export { worldStats, type WorldStats } from './stats';
export { roleOf, regrowthMultiplier, edibleCounts, type FoodCounts } from './food';
export { isWalking, regionAt, currentCell, scoreGoals, knownColours, validActions } from './villager';
export { choiceReward, hungerBand } from './learning';
