import type { Command, WorkerMessage } from '../worker/protocol';
import { useAppStore } from './store';

/**
 * The latest two snapshots, read every frame by the renderer to interpolate
 * motion. Kept outside React state so 60 FPS rendering causes no re-renders.
 */
export const frames: { prev: Float32Array | null; curr: Float32Array | null; receivedAt: number } = {
  prev: null,
  curr: null,
  receivedAt: 0,
};

let worker: Worker | null = null;

export function sendCommand(command: Command): void {
  worker?.postMessage(command);
}

function handleMessage(message: WorkerMessage): void {
  switch (message.type) {
    case 'ready':
      useAppStore.setState({ seed: message.seed, villagers: message.villagers, tick: 0 });
      break;
    case 'snapshot':
      frames.prev = frames.curr;
      frames.curr = message.positions;
      frames.receivedAt = performance.now();
      useAppStore.setState({ tick: message.tick });
      break;
  }
}

/** Starts the simulation worker for a seed. Returns a function that stops it. */
export function startSimulation(seed: string): () => void {
  const w = new Worker(new URL('../worker/sim.worker.ts', import.meta.url), { type: 'module' });
  worker = w;
  w.onmessage = (event: MessageEvent<WorkerMessage>) => handleMessage(event.data);
  w.postMessage({ type: 'init', seed } satisfies Command);
  const { paused, speed } = useAppStore.getState();
  w.postMessage({ type: 'setPaused', paused } satisfies Command);
  w.postMessage({ type: 'setSpeed', speed } satisfies Command);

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
    frames.prev = frames.curr = null;
  };
}
