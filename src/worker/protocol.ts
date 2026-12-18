/** Typed messages between the main thread and the simulation worker. */
import type {
  BerryColour,
  CommandResult,
  ForageDecision,
  LearningUpdate,
  FoodKind,
  Memory,
  Scores,
  Task,
  Terrain,
  ValueTable,
  VillagerEvent,
  WorldCommand,
  WorldStats,
} from '../sim';

export const SPEEDS = [1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

/** Main thread → worker. */
export type Command =
  | { type: 'init'; seed: string }
  | { type: 'setPaused'; paused: boolean }
  | { type: 'setSpeed'; speed: Speed }
  | { type: 'select'; id: number | null }
  /** Changes the world. The worker stamps it with the tick it executes at. */
  | { type: 'world'; requestId: number; command: WorldCommand };

export interface VillagerInfo {
  id: number;
  name: string;
  clothing: number;
  hair: number;
}

export interface PatchInfo {
  id: number;
  kind: FoodKind;
  cell: number;
  capacity: number;
}

/** Everything that doesn't change while the world runs, sent once. */
export interface StaticWorld {
  seed: string;
  terrain: Terrain;
  villagers: VillagerInfo[];
  patches: PatchInfo[];
}

/** Full detail for the selected villager only. */
export interface VillagerDetail {
  id: number;
  alive: boolean;
  x: number;
  z: number;
  hunger: number;
  energy: number;
  health: number;
  task: Task;
  /** Remaining route, as cells. */
  route: number[];
  scores: Scores;
  memory: Memory[];
  events: VillagerEvent[];
  /** Berry colours it knows a site worth visiting for right now: its valid berry choices. */
  known: BerryColour[];
  learning: {
    values: ValueTable;
    tries: ValueTable;
    lastDecision: ForageDecision | null;
    /** True while the last decision's outcome is not known yet. */
    pending: boolean;
    updates: LearningUpdate[];
    eaten: Record<BerryColour, { portions: number; ill: number }>;
  };
}

/** Floats per villager in `positions`: x, z, activity code. Indexed by villager id. */
export const SNAPSHOT_STRIDE = 3;

/** Worker → main thread. */
export type WorkerMessage =
  | { type: 'ready'; world: StaticWorld }
  | {
      type: 'snapshot';
      tick: number;
      positions: Float32Array;
      /** Portions per patch id; -1 once a food drop is used up. */
      portions: Float32Array;
      droughtLevel: number;
      stats: WorldStats;
      selected: VillagerDetail | null;
    }
  | { type: 'patchAdded'; patch: PatchInfo }
  | { type: 'commandResult'; requestId: number; result: CommandResult };

/** How often the worker sends a snapshot, in wall-clock milliseconds. */
export const SNAPSHOT_INTERVAL_MS = 100;
