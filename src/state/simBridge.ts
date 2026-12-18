import { reachableFrom, type CommandResult, type WorldCommand } from '../sim';
import type { Command, WorkerMessage } from '../worker/protocol';
import { useAppStore } from './store';

/**
 * Latest simulation data read every frame by the renderer. Kept outside React
 * state so 60 FPS rendering causes no re-renders.
 */
export const frames: {
  prev: Float32Array | null;
  curr: Float32Array | null;
  receivedAt: number;
  portions: Float32Array | null;
  droughtLevel: number;
  /** Walkable cells reachable from the plaza, for placement previews. */
  reachable: Uint8Array | null;
} = {
  prev: null,
  curr: null,
  receivedAt: 0,
  portions: null,
  droughtLevel: 0,
  reachable: null,
};

let worker: Worker | null = null;
let requestCounter = 0;
const pending = new Map<number, (result: CommandResult) => void>();

export function sendCommand(command: Command): void {
  worker?.postMessage(command);
}

/** Sends a world-changing command and resolves with whether it was applied. */
export function sendWorldCommand(command: WorldCommand): Promise<CommandResult> {
  const requestId = ++requestCounter;
  return new Promise((resolve) => {
    pending.set(requestId, resolve);
    sendCommand({ type: 'world', requestId, command });
  });
}

function handleMessage(message: WorkerMessage): void {
  switch (message.type) {
    case 'ready':
      frames.reachable = reachableFrom(message.world.terrain.cells, message.world.terrain.plaza);
      useAppStore.setState({ world: message.world, patches: message.world.patches, tick: 0 });
      break;
    case 'snapshot':
      frames.prev = frames.curr;
      frames.curr = message.positions;
      frames.receivedAt = performance.now();
      frames.portions = message.portions;
      frames.droughtLevel = message.droughtLevel;
      useAppStore.setState({ tick: message.tick, stats: message.stats, selected: message.selected });
      break;
    case 'patchAdded':
      useAppStore.setState((s) => ({ patches: [...s.patches, message.patch] }));
      break;
    case 'commandResult':
      pending.get(message.requestId)?.(message.result);
      pending.delete(message.requestId);
      break;
  }
}

/** Starts the simulation worker for a seed. Returns a function that stops it. */
export function startSimulation(seed: string): () => void {
  const w = new Worker(new URL('../worker/sim.worker.ts', import.meta.url), { type: 'module' });
  worker = w;
  w.onmessage = (event: MessageEvent<WorkerMessage>) => handleMessage(event.data);
  const { paused, speed, selectedId } = useAppStore.getState();
  w.postMessage({ type: 'init', seed } satisfies Command);
  w.postMessage({ type: 'setPaused', paused } satisfies Command);
  w.postMessage({ type: 'setSpeed', speed } satisfies Command);
  w.postMessage({ type: 'select', id: selectedId } satisfies Command);

  // Hidden tabs pause the world; there is no offline progress.
  const onVisibility = () => {
    const paused = document.hidden || useAppStore.getState().paused;
    w.postMessage({ type: 'setPaused', paused } satisfies Command);
  };
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    w.terminate();
    if (worker === w) worker = null;
    frames.prev = frames.curr = frames.portions = null;
    pending.clear();
  };
}
