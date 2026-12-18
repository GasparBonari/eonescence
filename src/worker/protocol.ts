/** Typed messages between the main thread and the simulation worker. */

export const SPEEDS = [1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

/** Main thread → worker. */
export type Command =
  { type: 'init'; seed: string } | { type: 'setPaused'; paused: boolean } | { type: 'setSpeed'; speed: Speed };

export interface VillagerInfo {
  id: number;
  name: string;
  clothing: number;
}

/** Floats per villager in a snapshot: x, z, moving (0 or 1). Indexed by villager id. */
export const SNAPSHOT_STRIDE = 3;

/** Worker → main thread. */
export type WorkerMessage =
  | { type: 'ready'; seed: string; villagers: VillagerInfo[] }
  | { type: 'snapshot'; tick: number; positions: Float32Array };

/** How often the worker sends a snapshot, in wall-clock milliseconds. */
export const SNAPSHOT_INTERVAL_MS = 100;
