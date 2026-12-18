import { create } from 'zustand';
import { TICKS_PER_DAY } from '../sim/constants';
import type { Speed, VillagerInfo } from '../worker/protocol';
import { sendCommand } from './simBridge';

/** UI state only. Per-frame positions live in simBridge's `frames`, outside React. */
interface AppState {
  seed: string | null;
  villagers: VillagerInfo[];
  tick: number;
  paused: boolean;
  speed: Speed;
  selectedId: number | null;
  setPaused: (paused: boolean) => void;
  togglePaused: () => void;
  setSpeed: (speed: Speed) => void;
  select: (id: number | null) => void;
}

export const useAppStore = create<AppState>()((set, get) => ({
  seed: null,
  villagers: [],
  tick: 0,
  paused: false,
  speed: 1,
  selectedId: null,
  setPaused: (paused) => {
    set({ paused });
    sendCommand({ type: 'setPaused', paused });
  },
  togglePaused: () => get().setPaused(!get().paused),
  setSpeed: (speed) => {
    set({ speed });
    sendCommand({ type: 'setSpeed', speed });
  },
  select: (selectedId) => set({ selectedId }),
}));

export const selectDay = (s: AppState): number => Math.floor(s.tick / TICKS_PER_DAY) + 1;
