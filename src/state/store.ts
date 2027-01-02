import { create } from 'zustand';
import {
  ACTIVITY_CODES,
  CARRY_CODE_STEP,
  COMMAND_MESSAGES,
  cellAt,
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
  type Chronicle,
  type SeasonFigures,
  type CommandProblem,
  type Founding,
  type Idea,
  type IdeaTree,
  type LoggedCommand,
  type Looks,
  type Traits,
  type VillageWays,
  type Weather,
  type WorldStats,
} from '../sim';
import {
  SNAPSHOT_STRIDE,
  type Speed,
  type Start,
  type Ground,
  type StaticWorld,
  type AncestorDetail,
  type VillagerDetail,
  type Why,
} from '../worker/protocol';
import type { Recorded } from '../storage/results';
import type { SavedVillage } from '../storage/villages';
import { CHALLENGE_TEXT } from '../ui/challenges';
import { encodeRun, shareUrl, type RunResult, type SharedRun } from '../ui/runs';
import { frames, sendCommand, sendWorldCommand } from './simBridge';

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

/** What the scene draws the land and the villages from. */
export type ShownGround = Pick<Ground, 'cells' | 'villages' | 'patches'>;

/** A village, by its number, any cell of the land, or up to where the whole valley is in view. */
export type Destination = number | { cell: number } | 'valley';

/** UI state only. Per-frame positions live in simBridge's `frames`, outside React. */
interface AppState {
  world: StaticWorld | null;
  /** The land's cells and the villages' places as they are now: another array whenever any of them has changed. */
  ground: ShownGround | null;
  /** The same for the two branches of the running experiment, or null until they have been sent. */
  branchGround: { a: ShownGround; b: ShownGround } | null;
  /** What is saved about the world's village. Null for a shared run, which isn't saved. */
  village: SavedVillage | null;
  /** What is different since the village was saved, if the rules changed, until the player has read it. */
  rulesChanged: string[];
  /** Another tab opened the village, so it is no longer saved here. */
  takenOver: boolean;
  /** The saved villages as last listed, or null if storage isn't available, and the id of the one being played and saved here. */
  villages: SavedVillage[] | null;
  openVillage: string | null;
  /** Wall-clock time they were listed. */
  villagesListedAt: number;
  savedVillagesOpen: boolean;
  setSavedVillagesOpen: (open: boolean) => void;
  /** The village's chronicle as last asked for, and how the village stood then. */
  chronicle: { log: Chronicle; now: SeasonFigures } | null;
  /** Who had each idea from whom, as last asked for. */
  ideas: Record<Idea, IdeaTree> | null;
  /** How the people of each village live, as last asked for. */
  ways: VillageWays[] | null;
  /** The last test of why two of them live differently, still running or done. */
  why: Why | null;
  chronicleOpen: boolean;
  setChronicleOpen: (open: boolean) => void;
  /** Opens it at its beginning, where the end of a village stands, whatever was shown in it before. */
  readEnding: () => void;
  endingsRead: number;
  /** Who founded each village, by its number. Null if nobody's diary tells. */
  foundings: (Founding | null)[];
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
  /** The village on the card, by its number: the one the camera is on, or was on last. */
  shownVillage: number;
  /** Where the camera is flying. Null once it is there or the player moves it. */
  flight: Destination | null;
  /** The camera is so far off that villages are names. */
  zoomedOut: boolean;
  /** The land each village lives from is on the map. */
  landShown: boolean;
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
  /** Shows a village, or a spot or the whole valley, for which it closes the panel. */
  flyTo: (to: Destination) => void;

  startExperiment: () => void;
  restartExperiment: () => void;
  /** Switches what is compared, restarting both branches from the same fork. */
  chooseScenario: (scenario: ExperimentScenario) => void;
  leaveExperiment: () => void;
  setExperimentSide: (side: 'a' | 'b') => void;
  /** Replaces the world with a fresh one or a saved one. The village that was open stays saved. */
  startWorld: (start: Start) => void;
  setPaused: (paused: boolean) => void;
  togglePaused: () => void;
  setSpeed: (speed: Speed) => void;
  select: (id: number | null) => void;
  setHovered: (id: number | null) => void;
  /** Selects and follows a random living villager: nobody is the protagonist. One of the dead if nobody is left. */
  meetVillager: () => void;
  setFollowing: (following: boolean) => void;
  setTool: (tool: Tool) => void;
  /** Moves the keyboard drop preview by whole cells, starting from the plaza of the village on the card. */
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
  village: null,
  rulesChanged: [],
  takenOver: false,
  villages: [],
  openVillage: null,
  villagesListedAt: 0,
  savedVillagesOpen: false,
  setSavedVillagesOpen: (savedVillagesOpen) => {
    if (savedVillagesOpen) sendCommand({ type: 'listVillages' });
    set({ savedVillagesOpen });
  },
  chronicle: null,
  ideas: null,
  ways: null,
  why: null,
  chronicleOpen: false,
  setChronicleOpen: (chronicleOpen) => set({ chronicleOpen }),
  readEnding: () => set((s) => ({ chronicleOpen: true, endingsRead: s.endingsRead + 1 })),
  endingsRead: 0,
  ground: null,
  branchGround: null,
  foundings: [],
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
  shownVillage: 0,
  flight: null,
  zoomedOut: false,
  landShown: false,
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
    set({
      view: 'experiment',
      experiment: null,
      branchGround: null,
      tool: 'select',
      following: false,
      promptDismissed: true,
      // Both halves show the same village: names would be out of place.
      flight: get().zoomedOut ? get().shownVillage : null,
    });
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

  startWorld: (start) => {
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
      promptDismissed: start.kind !== 'new' || start.mode !== 'sandbox' || get().promptDismissed,
      watching: null,
      savedVillagesOpen: false,
      lastResult: null,
    });
    sendCommand({ type: 'select', id: null });
    sendCommand({ type: 'start', start });
    if (get().paused) get().setPaused(false);
  },
  watchRun: (run) => {
    get().startWorld({ kind: 'watch', seed: run.seed, mode: run.challenge, replay: run.log });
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
    const others = world.villagers.filter((v) => v.id !== selectedId);
    const living = others.filter((v) => isAlive(v.id));
    // Once nobody is left, the dead can still be looked up.
    const from = living.length > 0 ? living : others;
    const pick = from[Math.floor(Math.random() * from.length)];
    if (!pick) return;
    get().select(pick.id);
    set({ following: living.length > 0 });
  },
  setFollowing: (following) => set({ following }),
  follow: (id) => {
    const { zoomedOut, world, select } = get();
    select(id);
    // From so far off that villages are names nobody can be seen: down to them first.
    const [x, z] = [frames.curr?.[id * SNAPSHOT_STRIDE], frames.curr?.[id * SNAPSHOT_STRIDE + 1]];
    const down = zoomedOut && world && x !== undefined && z !== undefined;
    set({ following: true, flight: down ? { cell: cellAt(world.terrain, x, z) } : null });
  },
  flyTo: (flight) => {
    if (typeof flight !== 'number') get().select(null);
    // The prompt would cover some of the names on phones.
    set({
      flight,
      following: false,
      promptDismissed: true,
      ...(typeof flight === 'number' && { shownVillage: flight }),
    });
  },
  setTool: (tool) => set({ tool, placementCell: null }),
  movePlacement: (di, dj) => {
    const { world, ground, shownVillage, placementCell } = get();
    if (!world || !ground) return;
    const from = placementCell ?? (ground.villages[shownVillage] ?? ground.villages[0]!).plaza;
    const i = cellI(world.terrain, from) + di;
    const j = cellJ(world.terrain, from) + dj;
    if (inBounds(world.terrain, i, j)) set({ placementCell: cellIndex(world.terrain, i, j) });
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
  const { world, ground } = useAppStore.getState();
  if (!world || !ground) return 'outOfBounds';
  const portions = frames.portions;
  const food = ground.patches.filter((p) => (portions?.[p.id] ?? 0) >= 0).map((p) => p.cell);
  return placementProblem(world.terrain, food, frames.reachable ?? new Uint8Array(0), cell);
}
