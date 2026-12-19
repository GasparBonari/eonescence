import { create } from 'zustand';
import {
  COMMAND_MESSAGES,
  TICKS_PER_DAY,
  type BranchSample,
  type ChallengeState,
  type LoggedCommand,
  type Weather,
  type WorldStats,
} from '../sim';
import type { PatchInfo, Speed, StaticWorld, VillagerDetail, WorldMode } from '../worker/protocol';
import { initWorld, sendCommand, sendWorldCommand } from './simBridge';

export type Tool = 'select' | 'addFood';
export type View = 'world' | 'experiment';

/** The running experiment, as last reported by the worker. */
export interface ExperimentState {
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
  selected: VillagerDetail | null;
  paused: boolean;
  speed: Speed;
  selectedId: number | null;
  following: boolean;
  tool: Tool;
  toast: { id: number; text: string } | null;
  promptDismissed: boolean;
  challenge: ChallengeState | null;
  interventions: LoggedCommand[];
  view: View;
  experiment: ExperimentState | null;
  /** Which branch the single view shows (phones, or when the split view is too slow). */
  experimentSide: 'a' | 'b';
  /** True when the split view measured too slow and fell back to one view. */
  experimentSlow: boolean;

  startExperiment: () => void;
  restartExperiment: () => void;
  leaveExperiment: () => void;
  setExperimentSide: (side: 'a' | 'b') => void;
  /** Replaces the world: a seed and a mode. Also used for Retry (same seed). */
  startWorld: (seed: string, mode: WorldMode) => void;
  setPaused: (paused: boolean) => void;
  togglePaused: () => void;
  setSpeed: (speed: Speed) => void;
  select: (id: number | null) => void;
  setFollowing: (following: boolean) => void;
  setTool: (tool: Tool) => void;
  placeFood: (cell: number) => void;
  setWeather: (weather: Weather) => void;
  rainBurst: () => void;
  showToast: (text: string) => void;
  dismissPrompt: () => void;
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
  following: false,
  tool: 'select',
  toast: null,
  promptDismissed: false,
  challenge: null,
  interventions: [],
  view: 'world',
  experiment: null,
  experimentSide: 'b',
  experimentSlow: false,

  startExperiment: () => {
    get().select(null);
    set({ view: 'experiment', experiment: null, tool: 'select', following: false, promptDismissed: true });
    sendCommand({ type: 'startExperiment' });
    if (get().paused) get().setPaused(false);
  },
  restartExperiment: () => {
    sendCommand({ type: 'restartExperiment' });
    if (get().paused) get().setPaused(false);
  },
  leaveExperiment: () => {
    set({ view: 'world', experiment: null });
    sendCommand({ type: 'stopExperiment' });
  },
  setExperimentSide: (experimentSide) => set({ experimentSide }),

  startWorld: (seed, mode) => {
    // The world itself stays until the new one is ready: unmounting the scene's labels mid-render crashes.
    set({
      selected: null,
      selectedId: null,
      following: false,
      tool: 'select',
      toast: null,
      challenge: null,
      interventions: [],
      view: 'world',
      experiment: null,
      promptDismissed: mode === 'challenge' || get().promptDismissed,
    });
    sendCommand({ type: 'select', id: null });
    initWorld(seed, mode);
    if (get().paused) get().setPaused(false);
    const url = new URL(window.location.href);
    url.searchParams.set('seed', seed);
    if (mode === 'challenge') url.searchParams.set('mode', 'challenge');
    else url.searchParams.delete('mode');
    window.history.replaceState(null, '', url);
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
  setFollowing: (following) => set({ following }),
  setTool: (tool) => set({ tool }),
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
  rainBurst: () => {
    void sendWorldCommand({ type: 'rainBurst' }).then((result) => {
      if (!result.ok) get().showToast(COMMAND_MESSAGES[result.problem]);
    });
  },
  showToast: (text) => set({ toast: { id: ++toastCounter, text } }),
  dismissPrompt: () => set({ promptDismissed: true }),
}));

export const selectDay = (s: AppState): number => Math.floor(s.tick / TICKS_PER_DAY) + 1;
