import type { RngState } from './rng';

// ── Terrain ─────────────────────────────────────────────────────────────────

/** Named places, so events can say where things happened. Index into REGIONS. */
export const Region = {
  None: 0,
  Village: 1,
  Fields: 2,
  Mill: 3,
  Bridge: 4,
  RiverBank: 5,
  Woods: 6,
  EastMeadow: 7,
  River: 8,
} as const;
export type RegionId = (typeof Region)[keyof typeof Region];

/** Name and the phrase used in event text, e.g. "by the bridge". */
export const REGIONS: Record<RegionId, { name: string; phrase: string }> = {
  0: { name: 'Riverbend', phrase: 'in Riverbend' },
  1: { name: 'Village', phrase: 'in the village' },
  2: { name: 'Wheat fields', phrase: 'by the fields' },
  3: { name: 'Mill', phrase: 'near the mill' },
  4: { name: 'Bridge', phrase: 'by the bridge' },
  5: { name: 'River bank', phrase: 'on the river bank' },
  6: { name: 'Woods', phrase: 'in the woods' },
  7: { name: 'East meadow', phrase: 'in the east meadow' },
  8: { name: 'River', phrase: 'at the river' },
};

export interface Building {
  /** Top-left cell of a 2×2 footprint. */
  cell: number;
  /** The walkable cell in front of the door. */
  door: number;
}

/** Static layout: generated once from the seed, never changed by the simulation. */
export interface Terrain {
  /** Cell type per cell (see grid.ts `Cell`). */
  cells: Uint8Array;
  /** Region id per cell. */
  regions: Uint8Array;
  /** Cell where the village paths meet. */
  plaza: number;
  cottages: Building[];
  mill: Building;
  /** Bridge cells, west to east. */
  bridge: number[];
  /** Fenced field rectangles: top-left cell, width and depth in cells. */
  fields: { cell: number; width: number; depth: number }[];
}

// ── Food ────────────────────────────────────────────────────────────────────

export type BerryColour = 'amber' | 'violet';
export type FoodKind = BerryColour | 'drop';
/** Hidden from villagers: which colour nourishes and which is hardy but harmful. */
export type BerryRole = 'nourishing' | 'hardy';

export interface FoodPatch {
  /** Stable index into World.patches. */
  readonly id: number;
  readonly kind: FoodKind;
  readonly cell: number;
  portions: number;
  readonly capacity: number;
  /** Fractional regrowth carried between ticks. */
  regrowth: number;
  /** Food drops are removed from play once empty; berry patches stay. */
  active: boolean;
}

// ── Villagers ───────────────────────────────────────────────────────────────

export type Activity = 'standing' | 'walking' | 'eating' | 'resting' | 'dead';
export const ACTIVITY_CODES: Record<Activity, number> = { standing: 0, walking: 1, eating: 2, resting: 3, dead: 4 };

export type Task =
  | { kind: 'idle'; untilTick: number }
  | { kind: 'wander'; destination: number }
  | { kind: 'forage'; patchId: number; destination: number }
  | { kind: 'explore'; destination: number }
  | { kind: 'eat'; patchId: number; untilTick: number }
  | { kind: 'rest'; destination: number; resting: boolean }
  | { kind: 'dead' };

/** What the villager believes about a food site; may be out of date. */
export interface Memory {
  patchId: number;
  portionsSeen: number;
  tickSeen: number;
}

export type VillagerEvent =
  | { tick: number; kind: 'ate'; food: FoodKind; region: RegionId; hungerRelief: number; healthLost: number }
  | { tick: number; kind: 'emptyPatch'; food: FoodKind; region: RegionId }
  | { tick: number; kind: 'found'; food: FoodKind; region: RegionId }
  | { tick: number; kind: 'noticedDrop'; region: RegionId }
  | { tick: number; kind: 'unreachable'; food: FoodKind; region: RegionId }
  | { tick: number; kind: 'exploring'; region: RegionId }
  | { tick: number; kind: 'starving' }
  | { tick: number; kind: 'died'; cause: DeathCause };

export type DeathCause = 'starvation' | 'sickness';

/** Utility scores from the last decision, kept so the inspector can show real numbers. */
export interface Scores {
  food: number;
  rest: number;
  wander: number;
}

export interface Villager {
  /** Stable for the life of the world; also the index into snapshot buffers. */
  readonly id: number;
  readonly name: string;
  /** Index into the renderer's clothing palette. */
  readonly clothing: number;
  readonly hair: number;
  /** Scales how far this villager explores. */
  readonly curiosity: number;
  readonly home: number;
  x: number;
  z: number;
  hunger: number;
  energy: number;
  health: number;
  alive: boolean;
  task: Task;
  /** Remaining route as cell indices; the villager walks to path[pathIndex] next. */
  path: number[];
  pathIndex: number;
  nextDecisionTick: number;
  scores: Scores;
  memory: Memory[];
  events: VillagerEvent[];
  /** What last cost health, used to name the cause of death. */
  lastHarm: DeathCause | null;
  /** This villager's own random stream. */
  rng: RngState;
}

// ── World ───────────────────────────────────────────────────────────────────

export type Weather = 'normal' | 'drought';

export type WorldCommand = { type: 'placeFood'; cell: number } | { type: 'setWeather'; weather: Weather };

/** A command and the tick it executed at, for replays and intervention history. */
export interface LoggedCommand {
  tick: number;
  command: WorldCommand;
}

/** The whole simulation state: plain data, safe to structured-clone and save. */
export interface World {
  readonly engineVersion: number;
  readonly seed: string;
  tick: number;
  readonly terrain: Terrain;
  readonly roles: Record<BerryColour, BerryRole>;
  weather: Weather;
  /** Visible drought level 0–1, easing toward the current weather. Rendering only. */
  droughtLevel: number;
  patches: FoodPatch[];
  villagers: Villager[];
  deaths: { id: number; tick: number; cause: DeathCause }[];
  commandLog: LoggedCommand[];
  streams: {
    /** Seeded order for resolving competing claims on food. */
    claims: RngState;
  };
}
