import { create } from 'zustand';
import { PLACEMENT_MESSAGES, TICKS_PER_DAY, type Weather, type WorldStats } from '../sim';
import type { PatchInfo, Speed, StaticWorld, VillagerDetail } from '../worker/protocol';
import { sendCommand, sendWorldCommand } from './simBridge';

export type Tool = 'select' | 'addFood';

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

  setPaused: (paused: boolean) => void;
  togglePaused: () => void;
  setSpeed: (speed: Speed) => void;
  select: (id: number | null) => void;
  setFollowing: (following: boolean) => void;
  setTool: (tool: Tool) => void;
  placeFood: (cell: number) => void;
  setWeather: (weather: Weather) => void;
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
      if (!result.ok) get().showToast(PLACEMENT_MESSAGES[result.problem]);
    });
  },
  setWeather: (weather) => {
    void sendWorldCommand({ type: 'setWeather', weather });
  },
  showToast: (text) => set({ toast: { id: ++toastCounter, text } }),
  dismissPrompt: () => set({ promptDismissed: true }),
}));

export const selectDay = (s: AppState): number => Math.floor(s.tick / TICKS_PER_DAY) + 1;
