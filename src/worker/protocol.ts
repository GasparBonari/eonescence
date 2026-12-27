/** Typed messages between the main thread and the simulation worker. */
import type {
  HerbKind,
  Illness,
  BerryColour,
  BranchSample,
  ChallengeKind,
  ChallengeState,
  ExperimentScenario,
  LoggedCommand,
  CommandResult,
  ForageAction,
  ForageDecision,
  Learning,
  Life,
  LearningUpdate,
  Carried,
  PatchKind,
  Person,
  Memory,
  Mind,
  ActivityChoice,
  ActivityKind,
  Beliefs,
  BodyState,
  Death,
  Place,
  Task,
  Terrain,
  Topic,
  ValueParts,
  WorldCommand,
  WorldStats,
} from '../sim';

export const SPEEDS = [1, 2, 4] as const;
export type WorldMode = 'sandbox' | ChallengeKind;
export type Speed = (typeof SPEEDS)[number];

/** Main thread → worker. */
export type Command =
  /**
   * Starts a world, replacing the current one. With `resume`, the autosave is
   * restored instead if it holds the same seed and mode.
   */
  | {
      type: 'init';
      seed: string;
      mode: WorldMode;
      resume: boolean;
      /** A shared run to watch: these interventions are replayed at their ticks, the player's are refused, nothing is saved. */
      replay?: LoggedCommand[];
    }
  | { type: 'setPaused'; paused: boolean }
  | { type: 'setSpeed'; speed: Speed }
  | { type: 'select'; id: number | null }
  /** Forks the current world into branches A and B, which differ as the scenario says, and runs both. */
  | { type: 'startExperiment'; scenario: ExperimentScenario }
  /** Runs both branches again from the same fork, for the given scenario. */
  | { type: 'restartExperiment'; scenario: ExperimentScenario }
  /** Back to the main world, which was left untouched. */
  | { type: 'stopExperiment' }
  /** Changes the world. The worker stamps it with the tick it executes at. */
  | { type: 'world'; requestId: number; command: WorldCommand };

export interface PatchInfo {
  id: number;
  kind: PatchKind;
  cell: number;
  capacity: number;
}

/** Everything that doesn't change while the world runs, sent once. */
export interface StaticWorld {
  seed: string;
  mode: WorldMode;
  terrain: Terrain;
  /** Everyone there has ever been, the buried included: someone's id is its place here. */
  villagers: Person[];
  patches: PatchInfo[];
}

/** What the panel shows of anyone, the buried included: its life, and what else is on record about it. */
export interface LifeDetail extends Life {
  id: number;
  alive: boolean;
  /** For the dead: how, where and when, what has become of the body, and who lies in its grave now (an id). */
  death: (Death & { state: BodyState; inGrave: number | null }) | null;
  /** What it did for others: cottages it brought logs to, now built; neighbours it buried; and the herb that heals, if it was the first to give it. */
  deeds: { cottages: number; burials: number; herb: HerbKind | null };
  /** Who still goes by what it found out, and about what. */
  telling: { people: number; topics: Topic[] };
}

/** Someone buried: a life is all there is to show. */
export interface AncestorDetail extends LifeDetail {
  buried: true;
}

/** Full detail for the selected villager only. */
export interface VillagerDetail extends LifeDetail {
  buried: false;
  x: number;
  z: number;
  hunger: number;
  energy: number;
  health: number;
  task: Task;
  /** Remaining route, as cells. */
  route: number[];
  warmth: number;
  /** Null while well. */
  sick: Illness | null;
  /** Its home, and whether the weather reaches it where it is now. */
  home: { kind: 'tent' | 'cottage'; condition: number } | null;
  place: Place;
  /** What it is doing and why: its last choice (with the plan for each option) and what it has learned. */
  mind: {
    current: ActivityKind | null;
    lastChoice: ActivityChoice | null;
    beliefs: Beliefs;
    left: Mind['left'];
    choices: number;
    instincts: number;
  };
  memory: Memory[];
  carrying: Carried | null;
  carryCount: number;
  /** The doses of herbs it carries. */
  herbs: HerbKind[];
  /** Berry colours it knows a site worth visiting for right now: its valid berry choices. */
  known: BerryColour[];
  learning: Life['learning'] & {
    /** What its network expects of each option right now, from what it senses now, and what each value is made of. */
    now: { senses: number[]; values: Record<ForageAction, number>; parts: Record<ForageAction, ValueParts> };
    lastDecision: ForageDecision | null;
    /** True while the last decision's outcome is not known yet. */
    pending: boolean;
    updates: LearningUpdate[];
    /** The last bush it chose to walk to. */
    lastBush: Learning['lastBush'];
    /** The last time it weighed another portion of a berry. */
    lastPortion: Learning['lastPortion'];
  };
}

/** Per-frame data for one experiment branch. */
export interface BranchFrame {
  positions: Float32Array;
  portions: Float32Array;
  droughtLevel: number;
  stats: WorldStats;
}

/** Floats per villager in `positions`: x, z, activity code (plus what it carries, or what has become of its body, and whether it is ill). Indexed by villager id. */
export const SNAPSHOT_STRIDE = 3;

/** Worker → main thread. */
export type WorkerMessage =
  | { type: 'ready'; world: StaticWorld; resumed: boolean }
  /** Something the player should know, e.g. that saving isn't available. */
  | { type: 'notice'; text: string }
  /** The engine threw. The worker has stopped stepping; the page offers a restart. */
  | { type: 'fatal'; message: string }
  | {
      type: 'snapshot';
      tick: number;
      positions: Float32Array;
      /** Portions per patch id; -1 once a food drop is used up. */
      portions: Float32Array;
      droughtLevel: number;
      stats: WorldStats;
      selected: VillagerDetail | AncestorDetail | null;
      challenge: ChallengeState | null;
      /** The challenge's interventions so far (empty in the sandbox). */
      interventions: LoggedCommand[];
    }
  | {
      type: 'experimentSnapshot';
      scenario: ExperimentScenario;
      /** Ticks run since the fork, out of `totalTicks`. */
      ticksRun: number;
      totalTicks: number;
      /** The main world's day when it was forked. */
      forkDay: number;
      a: BranchFrame;
      b: BranchFrame;
      /** One sample per branch at the fork and at the end of each day. */
      history: { a: BranchSample; b: BranchSample }[];
    }
  | { type: 'patchAdded'; patch: PatchInfo }
  /** A villager joined the running world (Create a villager); sent before the command's result. */
  | { type: 'villagerAdded'; villager: Person }
  | { type: 'commandResult'; requestId: number; result: CommandResult };

/** How often the worker sends a snapshot, in wall-clock milliseconds. */
export const SNAPSHOT_INTERVAL_MS = 100;
