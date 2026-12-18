/**
 * The simulation engine. Pure TypeScript: no DOM, no rendering, no wall-clock
 * time, no unseeded randomness. Enforced by tsconfig.sim.json and ESLint.
 */
export * from './constants';
export * from './rng';
export * from './types';
export { createWorld, CLOTHING_COLOURS } from './world';
export { step, isMoving } from './step';
