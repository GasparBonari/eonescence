import type { Network } from './network';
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
  /** Fenced field rectangles: top-left cell, width and depth in cells; `edges`: walkable cells beside it, where it is harvested. */
  fields: { cell: number; width: number; depth: number; edges: number[] }[];
  /** The granary's plot near the plaza: marked from the start, built by villagers. */
  granary: Building;
  /** Walkable cells next to a tree, reachable from the plaza: where wood can be cut. */
  woodcuts: number[];
}

// ── Food ────────────────────────────────────────────────────────────────────

export type BerryColour = 'amber' | 'violet';
/** Grain is only eaten from the granary. */
export type FoodKind = BerryColour | 'drop' | 'grain';
/** What a food site is: a berry bush, a food drop, or the granary (which holds berries of both colours). */
export type PatchKind = BerryColour | 'drop' | 'granary';
/** Hidden from villagers: which colour nourishes and which is hardy but harmful. */
export type BerryRole = 'nourishing' | 'hardy';

export interface FoodPatch {
  /** Stable index into World.patches. */
  readonly id: number;
  readonly kind: PatchKind;
  readonly cell: number;
  portions: number;
  readonly capacity: number;
  /** Fractional regrowth carried between ticks. */
  regrowth: number;
  /** Food drops are removed from play once empty; berry patches stay. */
  active: boolean;
}

// ── Villagers ───────────────────────────────────────────────────────────────

export type Activity = 'standing' | 'walking' | 'eating' | 'resting' | 'dead' | 'working';
export const ACTIVITY_CODES: Record<Activity, number> = {
  standing: 0,
  walking: 1,
  eating: 2,
  resting: 3,
  dead: 4,
  working: 5,
};
/** What a villager carries. */
export type Carried = 'wood' | 'grain';
/** Snapshot activity code = activity + CARRY_CODE_STEP × carry code. */
export const CARRY_CODES: Record<Carried, number> = { wood: 1, grain: 2 };
export const CARRY_CODE_STEP = 8;

export type Task =
  | { kind: 'idle'; untilTick: number }
  | { kind: 'wander'; destination: number }
  /** `secondHelping`: still hungry after a portion, so claiming another from the same food. */
  | { kind: 'forage'; patchId: number; destination: number; secondHelping: boolean }
  /** A search for food that gives up at `giveUpTick`. */
  | { kind: 'explore'; destination: number; giveUpTick: number }
  | { kind: 'eat'; patchId: number; untilTick: number }
  | { kind: 'rest'; destination: number; resting: boolean }
  /** Cutting wood: walking to a spot by a tree, then cutting until `untilTick` (null while walking). */
  | { kind: 'chop'; destination: number; untilTick: number | null }
  /** Harvesting grain: walking to the edge of field `field` (index into World.fields), then reaping until `untilTick`. */
  | { kind: 'harvest'; field: number; destination: number; untilTick: number | null }
  /** Carrying wood or grain to the granary. */
  | { kind: 'deliver'; destination: number }
  | { kind: 'dead' };

/** What the villager believes about a food site; may be out of date. */
export interface Memory {
  patchId: number;
  portionsSeen: number;
  tickSeen: number;
}

export type VillagerEvent =
  | {
      tick: number;
      kind: 'ate';
      food: FoodKind;
      region: RegionId;
      hungerRelief: number;
      healthLost: number;
      /** Taken from the granary rather than a bush. */
      stored?: boolean;
    }
  | { tick: number; kind: 'emptyPatch'; food: PatchKind; region: RegionId }
  | { tick: number; kind: 'found'; food: PatchKind; region: RegionId }
  | { tick: number; kind: 'noticedDrop'; region: RegionId }
  | { tick: number; kind: 'unreachable'; food: PatchKind; region: RegionId }
  | { tick: number; kind: 'exploring'; region: RegionId; knewFood: boolean }
  | { tick: number; kind: 'starving' }
  | { tick: number; kind: 'joined'; region: RegionId }
  | { tick: number; kind: 'sawIll'; neighbourId: number; food: BerryColour; region: RegionId }
  | { tick: number; kind: 'died'; cause: DeathCause }
  /** Consecutive deliveries of the same thing are counted in one event. */
  | { tick: number; kind: 'delivered'; item: Carried; count: number }
  | { tick: number; kind: 'builtGranary' };

export type DeathCause = 'starvation' | 'sickness';

/** Utility scores from the last decision, kept so the inspector can show real numbers. */
export interface Scores {
  food: number;
  rest: number;
  wander: number;
  /** 0 when there is no work this villager can do. */
  work: number;
}

/**
 * Each trait scales one rule; 1 is the village norm.
 * curiosity: how far a search for food goes. stamina: divides the energy cost of
 * walking and standing. sociability: how far away it notices a neighbour's meal.
 * restfulness: how strongly tiredness pulls it to rest, so how early it stops to rest.
 */
export interface Traits {
  curiosity: number;
  stamina: number;
  sociability: number;
  restfulness: number;
}

/** A created villager's colours: indices into the renderer's clothing and hair palettes. */
export interface Looks {
  clothing: number;
  hair: number;
}

export const TRAIT_KEYS: readonly (keyof Traits)[] = ['curiosity', 'stamina', 'sociability', 'restfulness'];

export interface Villager {
  /** Stable for the life of the world; also the index into snapshot buffers. */
  readonly id: number;
  readonly name: string;
  /** Index into the renderer's clothing palette. */
  readonly clothing: number;
  readonly hair: number;
  readonly traits: Traits;
  /** Added by the player (Create a villager) rather than generated with the world. */
  readonly created: boolean;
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
  carrying: Carried | null;
  /** How many: one log, or up to HARVEST_BASKET portions of grain. */
  carryCount: number;
  /** What last cost health, used to name the cause of death. */
  lastHarm: DeathCause | null;
  /** Health lost from sickness and starvation over the villager's life. */
  healthLost: number;
  learning: Learning;
  /** This villager's own random stream. */
  rng: RngState;
}

// ── Learning (contextual bandit: tabular Q-learning with discount 0) ─────────

/** What a villager can choose to do when it looks for food. */
export type ForageAction = BerryColour | 'explore' | 'granary';
export const FORAGE_ACTIONS: readonly ForageAction[] = ['amber', 'violet', 'explore', 'granary'];
/** The learning state: below or at/above HIGH_HUNGER. */
export type HungerBand = 'low' | 'high';
export const HUNGER_BANDS: readonly HungerBand[] = ['low', 'high'];
/** How villagers choose: from their learned values, or uniformly at random (the comparison baseline). */
export type ChoicePolicy = 'learning' | 'random';
export type ChoiceOutcome = 'ate' | 'failed' | 'died';

export type ValueTable = Record<HungerBand, Record<ForageAction, number>>;

/**
 * What a villager senses when it chooses, each scaled to 0–1: the network's
 * inputs. Which berry is harmful is never one of them.
 */
export const SENSES = [
  'hunger',
  'hungerAboveHalf',
  'health',
  'energy',
  'amberNear',
  'violetNear',
  'amberHadFood',
  'violetHadFood',
  'dryLand',
  'sitesKnown',
  'granaryNear',
  'granaryHadFood',
] as const;
export type Sense = (typeof SENSES)[number];
/** A network value split exactly into a part per sense (SENSES order) plus a baseline, in reward points. */
export interface ValueParts {
  baseline: number;
  parts: number[];
}
/** Which learner villagers use. The app always uses one; the other exists only for headless comparison. */
export type Learner = 'table' | 'network';

/** One foraging choice exactly as it was made. */
export interface ForageDecision {
  tick: number;
  band: HungerBand;
  hunger: number;
  /** Valid actions: the berry colours the villager knew a site for, and explore. */
  valid: ForageAction[];
  /** The villager's values for this hunger band at the moment of choosing. */
  values: Record<ForageAction, number>;
  /** What the villager sensed (network inputs, in SENSES order). */
  senses: number[];
  /** What the chosen action's value was made of (network learner only). */
  parts: ValueParts | null;
  action: ForageAction;
  /** True for a random try (or every choice under the random policy), false for the highest value. */
  random: boolean;
}

/** A choice whose outcome is not known yet. Saved with the villager, so it survives save and load. */
export interface PendingChoice {
  decision: ForageDecision;
  startHunger: number;
  /** Health lost to sickness or starvation since the decision. */
  healthLost: number;
  /** Portions eaten since the decision. */
  portions: number;
  /** What was eaten, if anything: a choice's meal comes from one patch. */
  food: FoodKind | null;
  /** Health lost to sickness from the food itself (not starvation), which neighbours can see. */
  sickness: number;
}

/** One learning update, kept so the inspector can show the old and new value. */
export interface LearningUpdate {
  tick: number;
  /** 'own': the villager's own meal. 'neighbour': it saw a neighbour's meal (social learning). */
  source: 'own' | 'neighbour';
  /** The neighbour seen, for 'neighbour' updates. */
  neighbourId: number | null;
  band: HungerBand;
  action: ForageAction;
  outcome: ChoiceOutcome;
  /** Hunger when the choice was made. */
  startHunger: number;
  hungerReduced: number;
  healthLost: number;
  /** Health lost to sickness from the food itself (not starvation). */
  sickness: number;
  portions: number;
  reward: number;
  before: number;
  after: number;
}

export interface Learning {
  values: ValueTable;
  /** How many updates each value has had from the villager's own meals. */
  tries: ValueTable;
  /** How many updates each value has had from seeing neighbours' meals. */
  seen: ValueTable;
  pending: PendingChoice | null;
  lastDecision: ForageDecision | null;
  /** Updates from the villager's own meals, most recent last. */
  updates: LearningUpdate[];
  /** The latest update from seeing a neighbour's meal (kept apart: they are frequent). */
  lastSeen: LearningUpdate | null;
  /** Foraging choices made so far. */
  decisions: number;
  /** Portions of each berry eaten, and how many made the villager ill. */
  eaten: Record<BerryColour, { portions: number; ill: number }>;
  /** Random stream for choices only, so the learning and random policies draw alike. */
  rng: RngState;
  network: Network;
}

// ── World ───────────────────────────────────────────────────────────────────

export type Weather = 'normal' | 'drought';

export type WorldCommand =
  | { type: 'placeFood'; cell: number }
  | { type: 'setWeather'; weather: Weather }
  /** Challenge only: normal regrowth for two days. */
  | { type: 'rainBurst' }
  /** Sandbox only: a villager made by the player joins at the plaza. */
  | { type: 'addVillager'; name: string; traits: Traits; looks?: Looks };

/** Progress through The Long Dry. */
export interface ChallengeState {
  dropsLeft: number;
  rainBurstsLeft: number;
  /** While a rain burst lasts, the tick it ends; otherwise null. */
  rainUntilTick: number | null;
  status: 'playing' | 'won' | 'lost';
  /** The tick the challenge ended at. */
  endTick: number | null;
}

export interface GranaryState {
  /** Index into World.patches of the granary's food site (inactive until built). Its `portions` is the grain held. */
  patchId: number;
  wood: number;
  built: boolean;
  builtTick: number | null;
  /** Portions of grain stored and eaten over the world's life. */
  stored: number;
  eaten: number;
}

/** Grain ripening in one field (same order as Terrain.fields). */
export interface FieldState {
  grain: number;
  /** Fractional growth carried between ticks. */
  growth: number;
}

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
  /** How villagers choose what to forage. The app always uses 'learning'; 'random' is the baseline. */
  readonly policy: ChoicePolicy;
  /** Villagers also learn from seeing neighbours' berry meals. Always on in the app; off only in headless comparisons. */
  socialLearning: boolean;
  readonly learner: Learner;
  weather: Weather;
  /** Visible drought level 0–1, easing toward the current weather. Rendering only. */
  droughtLevel: number;
  patches: FoodPatch[];
  villagers: Villager[];
  deaths: { id: number; tick: number; cause: DeathCause }[];
  commandLog: LoggedCommand[];
  /** The Long Dry's progress, or null in the sandbox. */
  challenge: ChallengeState | null;
  granary: GranaryState;
  fields: FieldState[];
  /** Villagers cut wood, build and stock the granary. Always on in the app; off only in headless comparisons. */
  readonly building: boolean;
  streams: {
    /** Seeded order for resolving competing claims on food. */
    claims: RngState;
  };
}
