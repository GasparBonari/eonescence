import { create } from 'zustand';
import {
  ACTIVITY_CODES,
  CARRY_CODE_STEP,
  COMMAND_MESSAGES,
  cellI,
  cellIndex,
  cellJ,
  inBounds,
  placementProblem,
  type PlacementProblem,
  TICKS_PER_DAY,
  type BranchSample,
  type ExperimentScenario,
  type ChallengeState,
  type CommandProblem,
  type LoggedCommand,
  type Looks,
  type Traits,
  type Weather,
  type WorldStats,
} from '../sim';
import {
  SNAPSHOT_STRIDE,
  type PatchInfo,
  type Speed,
  type StaticWorld,
  type AncestorDetail,
  type VillagerDetail,
  type WorldMode,
} from '../worker/protocol';
import type { Recorded } from '../storage/results';
import { CHALLENGE_TEXT } from '../ui/challenges';
import { encodeRun, shareUrl, type RunResult, type SharedRun } from '../ui/runs';
import { frames, initWorld, sendCommand, sendWorldCommand } from './simBridge';

export type Tool = 'select' | 'addFood';
export type View = 'world' | 'experiment';

/** The running experiment, as last reported by the worker. */
export interface ExperimentState {
  scenario: ExperimentScenario;
  ticksRun: number;
  totalTicks: number;
  forkDay: number;
  a: WorldStats;
  b: WorldStats;
  history: { a: BranchSample; b: BranchSample }[];
}

/** UI state only. Per-frame positions live in simBridge's `frames`, outside React. */
interface AppState {
  world: StaticWorld | null;
  patches: PatchInfo[];
  tick: number;
  stats: WorldStats | null;
  selected: VillagerDetail | AncestorDetail | null;
  paused: boolean;
  speed: Speed;
  selectedId: number | null;
  /** The villager under the pointer, whose name is shown. */
  hoveredId: number | null;
  following: boolean;
  tool: Tool;
  /** The drop preview moved with the keyboard (arrow keys); null when the pointer leads. */
  placementCell: number | null;
  toast: { id: number; text: string } | null;
  promptDismissed: boolean;
  /** A shared run being watched (its interventions replay; the player's are off), or null when playing. */
  watching: { seed: string; version: number } | null;
  /** The challenge game that just ended here, compared with the best for its world. */
  lastResult: Recorded | null;
  /** Personal bests per world, most recently played first. */
  bests: RunResult[];
  challenge: ChallengeState | null;
  interventions: LoggedCommand[];
  view: View;
  experiment: ExperimentState | null;
  /** Which branch the single view shows (phones, or when the split view is too slow). */
  experimentSide: 'a' | 'b';
  /** What Compare worlds compares; kept when leaving, so the next comparison starts with it. */
  experimentScenario: ExperimentScenario;
  /** True when the split view measured too slow and fell back to one view. */
  experimentSlow: boolean;
  /** Set when the simulation or the page failed; the app shows a restart screen. */
  fatal: string | null;
  howItLearnsOpen: boolean;
  setHowItLearnsOpen: (open: boolean) => void;
  createVillagerOpen: boolean;
  setCreateVillagerOpen: (open: boolean) => void;
  /** Adds a villager made by the player, then selects and follows it. Resolves with the reason if refused. */
  addVillager: (name: string, traits: Traits, looks: Looks) => Promise<CommandProblem | null>;
  /** Selects and follows a villager (Your villagers). */
  follow: (id: number) => void;

  startExperiment: () => void;
  restartExperiment: () => void;
  /** Switches what is compared, restarting both branches from the same fork. */
  chooseScenario: (scenario: ExperimentScenario) => void;
  leaveExperiment: () => void;
  setExperimentSide: (side: 'a' | 'b') => void;
  /** Replaces the world: a seed and a mode. Also used for Retry (same seed). */
  /** Starts a fresh world; with `replay`, a watched run whose interventions are replayed. */
  startWorld: (seed: string, mode: WorldMode, replay?: LoggedCommand[]) => void;
  setPaused: (paused: boolean) => void;
  togglePaused: () => void;
  setSpeed: (speed: Speed) => void;
  select: (id: number | null) => void;
  setHovered: (id: number | null) => void;
  /** Selects and follows a random living villager: nobody is the protagonist. */
  meetVillager: () => void;
  setFollowing: (following: boolean) => void;
  setTool: (tool: Tool) => void;
  /** Moves the keyboard drop preview by whole cells, starting from the plaza. */
  movePlacement: (di: number, dj: number) => void;
  setPlacementCell: (cell: number | null) => void;
  placeFood: (cell: number) => void;
  setWeather: (weather: Weather) => void;
  /** Uses a rain burst or a thaw, whichever the challenge has. */
  burst: () => void;
  /** Sandbox only: clouds now, a storm a day later. */
  storm: () => void;
  showToast: (text: string) => void;
  dismissPrompt: () => void;
  /** Watches a shared run of a challenge: its seed, with its interventions replayed. */
  watchRun: (run: SharedRun) => void;
}

let toastCounter = 0;

export const useAppStore = create<AppState>()((set, get) => ({
  world: null,
  patches: [],
  tick: 0,
  stats: null,
  selected: null,
  paused: false,
  speed: 1,
  selectedId: null,
  hoveredId: null,
  following: false,
  tool: 'select',
  placementCell: null,
  toast: null,
  promptDismissed: false,
  watching: null,
  lastResult: null,
  bests: [],
  challenge: null,
  interventions: [],
  view: 'world',
  experiment: null,
  experimentSide: 'b',
  experimentScenario: 'drought',
  experimentSlow: false,
  fatal: null,
  howItLearnsOpen: false,
  setHowItLearnsOpen: (howItLearnsOpen) => set({ howItLearnsOpen }),
  createVillagerOpen: false,
  setCreateVillagerOpen: (createVillagerOpen) => set({ createVillagerOpen }),
  addVillager: async (name, traits, looks) => {
    const result = await sendWorldCommand({ type: 'addVillager', name, traits, looks });
    if (!result.ok) return result.problem;
    // The worker sends the new villager before the command's result, so it is already in the list.
    const villagers = get().world?.villagers ?? [];
    const added = villagers[villagers.length - 1];
    if (added?.created) {
      get().select(added.id);
      set({ following: true, createVillagerOpen: false });
    }
    return null;
  },

  startExperiment: () => {
    get().select(null);
    set({ view: 'experiment', experiment: null, tool: 'select', following: false, promptDismissed: true });
    sendCommand({ type: 'startExperiment', scenario: get().experimentScenario });
    if (get().paused) get().setPaused(false);
  },
  restartExperiment: () => {
    sendCommand({ type: 'restartExperiment', scenario: get().experimentScenario });
    if (get().paused) get().setPaused(false);
  },
  chooseScenario: (experimentScenario) => {
    if (experimentScenario === get().experimentScenario) return;
    set({ experimentScenario, experiment: null });
    get().restartExperiment();
  },
  leaveExperiment: () => {
    set({ view: 'world', experiment: null });
    sendCommand({ type: 'stopExperiment' });
  },
  setExperimentSide: (experimentSide) => set({ experimentSide }),

  startWorld: (seed, mode, replay) => {
    // The world itself stays until the new one is ready: unmounting the scene's labels mid-render crashes.
    set({
      selected: null,
      selectedId: null,
      hoveredId: null,
      following: false,
      tool: 'select',
      toast: null,
      challenge: null,
      interventions: [],
      view: 'world',
      experiment: null,
      promptDismissed: mode !== 'sandbox' || get().promptDismissed,
      watching: null,
      lastResult: null,
    });
    sendCommand({ type: 'select', id: null });
    initWorld(seed, mode, replay);
    if (get().paused) get().setPaused(false);
    const url = new URL(window.location.href);
    url.searchParams.set('seed', seed);
    if (mode === 'sandbox') url.searchParams.delete('mode');
    else url.searchParams.set('mode', CHALLENGE_TEXT[mode].mode);
    url.searchParams.delete('run');
    url.searchParams.delete('v');
    window.history.replaceState(null, '', url);
  },
  watchRun: (run) => {
    get().startWorld(run.seed, run.challenge, run.log);
    set({ watching: { seed: run.seed, version: run.version } });
    window.history.replaceState(
      null,
      '',
      shareUrl(
        window.location.origin + window.location.pathname,
        run.challenge,
        run.seed,
        encodeRun(run.log) ?? '',
        run.version,
      ),
    );
  },
  setPaused: (paused) => {
    set({ paused });
    sendCommand({ type: 'setPaused', paused });
  },
  togglePaused: () => get().setPaused(!get().paused),
  setSpeed: (speed) => {
    set({ speed });
    sendCommand({ type: 'setSpeed', speed });
  },
  select: (selectedId) => {
    set({ selectedId, following: selectedId === null ? false : get().following, selected: null });
    sendCommand({ type: 'select', id: selectedId });
  },
  setHovered: (hoveredId) => {
    if (get().hoveredId !== hoveredId) set({ hoveredId });
  },
  meetVillager: () => {
    const { world, selectedId } = get();
    if (!world) return;
    const living = world.villagers.filter((v) => v.id !== selectedId && isAlive(v.id));
    const pick = living[Math.floor(Math.random() * living.length)];
    if (!pick) return;
    get().select(pick.id);
    set({ following: true });
  },
  setFollowing: (following) => set({ following }),
  follow: (id) => {
    get().select(id);
    set({ following: true });
  },
  setTool: (tool) => set({ tool, placementCell: null }),
  movePlacement: (di, dj) => {
    const { world, placementCell } = get();
    if (!world) return;
    const from = placementCell ?? world.terrain.plaza;
    const i = cellI(from) + di;
    const j = cellJ(from) + dj;
    if (inBounds(i, j)) set({ placementCell: cellIndex(i, j) });
  },
  setPlacementCell: (placementCell) => set({ placementCell }),
  placeFood: (cell) => {
    void sendWorldCommand({ type: 'placeFood', cell }).then((result) => {
      if (!result.ok) get().showToast(COMMAND_MESSAGES[result.problem]);
      // In the challenge every drop counts: don't leave the tool armed for an accidental second one.
      else if (get().challenge) set({ tool: 'select' });
    });
  },
  setWeather: (weather) => {
    void sendWorldCommand({ type: 'setWeather', weather });
  },
  burst: () => {
    const { challenge } = get();
    if (!challenge) return;
    void sendWorldCommand(CHALLENGE_TEXT[challenge.kind].burst.command).then((result) => {
      if (!result.ok) get().showToast(COMMAND_MESSAGES[result.problem]);
    });
  },
  storm: () => {
    void sendWorldCommand({ type: 'storm' }).then((result) => {
      if (!result.ok) get().showToast(COMMAND_MESSAGES[result.problem]);
    });
  },
  showToast: (text) => set({ toast: { id: ++toastCounter, text } }),
  dismissPrompt: () => set({ promptDismissed: true }),
}));

/** Whether a villager lives, by the latest snapshot. For events: it doesn't make anything render again. */
export const isAlive = (id: number): boolean =>
  (frames.curr?.[id * SNAPSHOT_STRIDE + 2] ?? 0) % CARRY_CODE_STEP !== ACTIVITY_CODES.dead;

export const selectDay = (s: AppState): number => Math.floor(s.tick / TICKS_PER_DAY) + 1;

/** Why food can't be dropped on this cell right now, or null if it can. Shared by pointer and keyboard. */
export function placementProblemAt(cell: number): PlacementProblem | null {
  const { world, patches } = useAppStore.getState();
  if (!world) return 'outOfBounds';
  const portions = frames.portions;
  const food = patches.filter((p) => (portions?.[p.id] ?? 0) >= 0).map((p) => p.cell);
  return placementProblem(world.terrain.cells, food, frames.reachable ?? new Uint8Array(0), cell);
}
