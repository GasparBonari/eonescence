/** Typed messages between the main thread and the simulation worker. */
import type {
  HerbKind,
  Illness,
  Skills,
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
  LearningUpdate,
  Carried,
  PatchKind,
  Memory,
  Mind,
  ActivityChoice,
  ActivityKind,
  Beliefs,
  BodyState,
  Death,
  DiaryEntry,
  Place,
  Task,
  Terrain,
  Topic,
  Traits,
  ValueParts,
  ValueTable,
  VillagerEvent,
  WorldCommand,
  WorldStats,
  MainWork,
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

export interface VillagerInfo {
  id: number;
  name: string;
  clothing: number;
  hair: number;
  traits: Traits;
  /** Added by the player (Create a villager). */
  created: boolean;
  /** Remembers a year lived elsewhere (Villager.elder). */
  elder: boolean;
}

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
  warmth: number;
  /** Null while well. */
  sick: Illness | null;
  /** Its home, and whether the weather reaches it where it is now. */
  home: { kind: 'tent' | 'cottage'; condition: number } | null;
  place: Place;
  /** What practice made it better at, how it has spent its life so far (ticks), and the news of food it has passed on. Its talents are hidden: they stay in the engine. */
  skills: Skills;
  timeSpent: Record<ActivityKind, number>;
  /** What it mostly worked at lately. */
  mainWork: MainWork;
  news: { told: number; helped: number };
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
  events: VillagerEvent[];
  diary: DiaryEntry[];
  /** For the dead: how, where and when, and what has become of the body. */
  death: (Death & { state: BodyState }) | null;
  /** What it has done for others that is on record: cottages it brought logs to, now built, and neighbours it buried. */
  /** What it did for others. herb: the herb that heals, if it was the first to give it. */
  deeds: { cottages: number; burials: number; herb: HerbKind | null };
  /** Times it told a neighbour something new, and who still goes by what it found out. */
  telling: { times: number; people: number; topics: Topic[] };
  carrying: Carried | null;
  carryCount: number;
  /** The doses of herbs it carries. */
  herbs: HerbKind[];
  /** Berry colours it knows a site worth visiting for right now: its valid berry choices. */
  known: BerryColour[];
  learning: {
    /** What its network expects of each option right now, from what it senses now, and what each value is made of. */
    now: { senses: number[]; values: Record<ForageAction, number>; parts: Record<ForageAction, ValueParts> };
    tries: ValueTable;
    /** Updates per value from seeing neighbours' meals. */
    seen: ValueTable;
    seenFailed: Learning['seenFailed'];
    /** What neighbours told it of each berry. */
    heard: Learning['heard'];
    lastDecision: ForageDecision | null;
    /** True while the last decision's outcome is not known yet. */
    pending: boolean;
    updates: LearningUpdate[];
    /** The latest update from seeing a neighbour's meal. */
    lastSeen: LearningUpdate | null;
    /** The last bush it chose to walk to. */
    lastBush: Learning['lastBush'];
    /** The last time it weighed another portion of a berry. */
    lastPortion: Learning['lastPortion'];
    eaten: Record<BerryColour, { portions: number; ill: number }>;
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
      selected: VillagerDetail | null;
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
  | { type: 'villagerAdded'; villager: VillagerInfo }
  | { type: 'commandResult'; requestId: number; result: CommandResult };

/** How often the worker sends a snapshot, in wall-clock milliseconds. */
export const SNAPSHOT_INTERVAL_MS = 100;
