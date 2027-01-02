/** Typed messages between the main thread and the simulation worker. */
import type {
  HerbKind,
  Illness,
  BranchSample,
  ChallengeKind,
  ChallengeState,
  Chronicle,
  ChronicleEntry,
  Pupil,
  SeasonFigures,
  ExperimentScenario,
  LoggedCommand,
  CommandResult,
  ForageAction,
  ForageDecision,
  Founding,
  Idea,
  IdeaTree,
  GrainChoice,
  MoveChoice,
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
  VillagePlaces,
  Topic,
  ValueParts,
  WorldCommand,
  WorldStats,
  WalkTolls,
  Reason,
  VillageWays,
  Way,
} from '../sim';
import type { SavedVillage } from '../storage/villages';

export const SPEEDS = [1, 2, 4] as const;
export type WorldMode = 'sandbox' | ChallengeKind;
export type Speed = (typeof SPEEDS)[number];

/** Which world to start. What was lived in the one before is saved first. */
export type Start =
  /** A fresh one. */
  | { kind: 'new'; seed: string; mode: WorldMode }
  /** The last village played in this mode, of this seed or of any (null). If there is none, a fresh one from `fresh`. */
  | { kind: 'latest'; mode: WorldMode; seed: string | null; fresh: string }
  /** A saved village, by its id. */
  | { kind: 'saved'; id: string }
  /** A shared run to watch: these interventions are replayed at their ticks, the player's are refused, nothing is saved. */
  | { kind: 'watch'; seed: string; mode: WorldMode; replay: LoggedCommand[] };

/** Main thread → worker. */
export type Command =
  | { type: 'start'; start: Start }
  /** Asks for the saved villages. The one being played is saved first, so that it is among them as it is now. */
  | { type: 'listVillages' }
  | { type: 'renameVillage'; id: string; name: string }
  | { type: 'deleteVillage'; id: string }
  | { type: 'setPaused'; paused: boolean }
  | { type: 'setSpeed'; speed: Speed }
  | { type: 'select'; id: number | null }
  /** Asks for the village's chronicle. */
  | { type: 'chronicle' }
  /** Asks who had each idea from whom. */
  | { type: 'ideas' }
  /** Asks how the people of each village live. */
  | { type: 'ways' }
  /** Asks why these two villages live differently. The answer takes a while. */
  | { type: 'askWhy'; villages: [number, number] }
  /** Forks the current world into branches A and B, which differ as the scenario says, and runs both. */
  | { type: 'startExperiment'; scenario: ExperimentScenario }
  /** Runs both branches again from the same fork, for the given scenario. */
  | { type: 'restartExperiment'; scenario: ExperimentScenario }
  /** Back to the main world, which was left untouched. */
  | { type: 'stopExperiment' }
  /** Changes the world. The worker stamps it with the tick it executes at. */
  | { type: 'world'; requestId: number; command: WorldCommand };

/** The test of why two villages live differently (customs.ts). */
export interface Why {
  villages: [number, number];
  /** When it was asked, and how many of the COPIES have lived on since. */
  tick: number;
  copies: number;
  /** Null until all have. */
  reasons: Record<Way, Reason | null> | null;
}

export interface PatchInfo {
  id: number;
  kind: PatchKind;
  cell: number;
  capacity: number;
}

/** What is there when a world opens. What comes later, or changes, has messages of its own. */
export interface StaticWorld {
  seed: string;
  mode: WorldMode;
  /** The day of the year (0-based) it began on. */
  firstYearDay: number;
  terrain: Terrain;
  /** Each village's places, in World.villages order. */
  villages: VillagePlaces[];
  /** The village to open on: the first that anyone lives in, or the very first if nobody is left. */
  opensOn: number;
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
  /** Who first heard something from it. */
  taught: Pupil[];
  /** What it was the first of all to find out or do, from the chronicle. */
  firsts: Extract<ChronicleEntry, { kind: 'discovery' }>[];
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
  company: number;
  /** Whom it is with, by id. */
  companion: number | null;
  /** Whom it would be with if they weren't ill. */
  shuns: number | null;
  /** Null while well. */
  sick: Illness | null;
  /** Its home, and whether the weather reaches it where it is now. */
  home: { kind: 'tent' | 'cottage'; condition: number } | null;
  /** With whom it is a couple, by id. */
  partner: number | null;
  /** The baby in its arms, and who took it in as a baby itself, by id. */
  holds: number | null;
  raisedBy: number | null;
  /** Whoever is giving it something to eat right now, by id. */
  fedBy: number | null;
  place: Place;
  /** What it is doing and why: its last choice (with the plan for each option) and what it has learned. */
  mind: {
    current: ActivityKind | null;
    lastChoice: ActivityChoice | null;
    beliefs: Beliefs;
    left: Mind['left'];
    choices: number;
    instincts: number;
    move: MoveChoice | null;
  };
  /** The part of the land it lives in, and the name of the village in each part. */
  lives: { part: number; villages: (string | null)[] };
  memory: Memory[];
  carrying: Carried | null;
  carryCount: number;
  /** The doses of herbs it carries. */
  herbs: HerbKind[];
  /** What it could choose between if it went for food right now. */
  options: ForageAction[];
  /** How it would weigh the grain it knows of right now, or null if it knows of none. */
  grain: GrainChoice | null;
  learning: Life['learning'] & {
    /**
     * What its network expects of each option right now, from what it senses now, and what each value is made of.
     * `values` are less what it reckons a long walk would cost it: `tolls`. `parts` add up to them without that.
     */
    now: {
      senses: number[];
      values: Record<ForageAction, number>;
      parts: Record<ForageAction, ValueParts>;
      tolls: WalkTolls;
    };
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

/** The land's cells and what each of them is called, and every village's places, as they are now. A village gets no place without a cell changing. */
export type Ground = Pick<Terrain, 'cells' | 'regions'> & Pick<StaticWorld, 'villages' | 'patches'>;

/** Per-frame data for one experiment branch. */
export interface BranchFrame {
  tick: number;
  positions: Float32Array;
  portions: Float32Array;
  droughtLevel: number;
  stats: WorldStats;
  /** All of it, if any has changed since the last message, or in the first. Otherwise null. */
  ground: Ground | null;
}

/**
 * Floats per villager in `positions`: x, z, activity code (plus what it carries, or what has become of its body, and
 * whether it is ill), and whom it is with, or for a baby who holds it (an id, or -1). Indexed by villager id.
 */
export const SNAPSHOT_STRIDE = 4;

/** Worker → main thread. */
export type WorkerMessage =
  /** A world is there: its village (null for a shared run, which isn't saved), and what changed for it if its rules did since it was saved. */
  | { type: 'ready'; world: StaticWorld; stats: WorldStats; village: SavedVillage | null; changes: string[] }
  /** The saved villages, the last played first (null if storage isn't available), and which of them is being played here. */
  | { type: 'villages'; villages: SavedVillage[] | null; open: string | null }
  /** The village's chronicle, and how the village stands at this moment. */
  | { type: 'chronicle'; chronicle: Chronicle; now: SeasonFigures }
  | { type: 'ideas'; ideas: Record<Idea, IdeaTree> }
  /** In World.villages order. */
  | { type: 'ways'; ways: VillageWays[] }
  /** Null if the test broke off. */
  | { type: 'why'; why: Why | null }
  /** The village was opened in another tab, so what happens to it here is no longer saved. */
  | { type: 'takenOver' }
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
      /** All of it, if any has changed since the last message. Otherwise null. */
      ground: Ground | null;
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
  /** Who founded each village, by its number (null if nobody's diary tells): when a world opens, and when another is founded. */
  | { type: 'foundings'; foundings: (Founding | null)[] }
  /** Someone new in the running world: born, or added by the player (Create a villager), and then sent before the command's result. */
  | { type: 'villagerAdded'; villager: Person }
  | { type: 'commandResult'; requestId: number; result: CommandResult };

/** How often the worker sends a snapshot, in wall-clock milliseconds. */
export const SNAPSHOT_INTERVAL_MS = 100;
