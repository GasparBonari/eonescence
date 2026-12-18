import type { RngState } from './rng';

export interface Villager {
  /** Stable for the life of the world; also the index into snapshot buffers. */
  readonly id: number;
  readonly name: string;
  /** Index into the renderer's clothing palette. */
  readonly clothing: number;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  /** Ticks left before choosing the next destination. */
  restTicks: number;
  /** This villager's own random stream. */
  rng: RngState;
}

/** The whole simulation state: plain data, safe to structured-clone and save. */
export interface World {
  readonly engineVersion: number;
  readonly seed: string;
  tick: number;
  villagers: Villager[];
}
