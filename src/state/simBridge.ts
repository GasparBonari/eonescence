import { reachableFrom, type CommandResult, type WorldCommand } from '../sim';
import type { Command, WorkerMessage, WorldMode } from '../worker/protocol';
import { useAppStore } from './store';

/** Latest per-frame data for one world, read every frame by the renderer. */
export interface FrameData {
  prev: Float32Array | null;
  curr: Float32Array | null;
  receivedAt: number;
  portions: Float32Array | null;
  droughtLevel: number;
}

function emptyFrames(): FrameData {
  return { prev: null, curr: null, receivedAt: 0, portions: null, droughtLevel: 0 };
}

/**
 * The main world's latest data. Kept outside React state so 60 FPS rendering
 * causes no re-renders.
 */
export const frames: FrameData & {
  /** Walkable cells reachable from the plaza, for placement previews. */
  reachable: Uint8Array | null;
} = { ...emptyFrames(), reachable: null };

/** The two experiment branches' latest data. */
export const experimentFrames: { a: FrameData; b: FrameData } = { a: emptyFrames(), b: emptyFrames() };

function receive(target: FrameData, positions: Float32Array, portions: Float32Array, droughtLevel: number): void {
  target.prev = target.curr;
  target.curr = positions;
  target.receivedAt = performance.now();
  target.portions = portions;
  target.droughtLevel = droughtLevel;
}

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
      frames.prev = frames.curr = null;
      useAppStore.setState({
        world: message.world,
        patches: message.world.patches,
        tick: 0,
        challenge: null,
        interventions: [],
      });
      break;
    case 'snapshot':
      receive(frames, message.positions, message.portions, message.droughtLevel);
      // A challenge that has just ended stops the clock: pause so animations stop too.
      if (message.challenge && message.challenge.status !== 'playing' && !useAppStore.getState().paused) {
        useAppStore.getState().setPaused(true);
      }
      useAppStore.setState((s) => ({
        tick: message.tick,
        stats: message.stats,
        selected: message.selected,
        challenge: message.challenge,
        // Keep the same array while nothing changed, so lists don't re-render ten times a second.
        interventions:
          message.interventions.length === s.interventions.length ? s.interventions : message.interventions,
      }));
      break;
    case 'experimentSnapshot':
      receive(experimentFrames.a, message.a.positions, message.a.portions, message.a.droughtLevel);
      receive(experimentFrames.b, message.b.positions, message.b.portions, message.b.droughtLevel);
      useAppStore.setState({
        experiment: {
          scenario: message.scenario,
          ticksRun: message.ticksRun,
          totalTicks: message.totalTicks,
          forkDay: message.forkDay,
          a: message.a.stats,
          b: message.b.stats,
          history: message.history,
        },
      });
      break;
    case 'fatal':
      useAppStore.setState({ fatal: message.message });
      break;
    case 'notice':
      useAppStore.getState().showToast(message.text);
      break;
    case 'patchAdded':
      useAppStore.setState((s) => ({ patches: [...s.patches, message.patch] }));
      break;
    case 'villagerAdded':
      useAppStore.setState((s) =>
        s.world ? { world: { ...s.world, villagers: [...s.world.villagers, message.villager] } } : {},
      );
      break;
    case 'commandResult':
      pending.get(message.requestId)?.(message.result);
      pending.delete(message.requestId);
      break;
  }
}

/** Replaces the running world with a fresh one. */
export function initWorld(seed: string, mode: WorldMode): void {
  sendCommand({ type: 'init', seed, mode, resume: false });
}

/** Starts the simulation worker with a fresh world. Returns a function that stops it. */
export function startSimulation(seed: string, mode: WorldMode): () => void {
  const w = new Worker(new URL('../worker/sim.worker.ts', import.meta.url), { type: 'module' });
  worker = w;
  w.onmessage = (event: MessageEvent<WorkerMessage>) => handleMessage(event.data);
  // Errors the worker couldn't catch itself, such as failing to load.
  w.onerror = (event) => {
    event.preventDefault();
    useAppStore.setState({ fatal: event.message || 'The simulation stopped unexpectedly.' });
  };
  w.onmessageerror = () => useAppStore.setState({ fatal: 'A message from the simulation could not be read.' });
  const { paused, speed, selectedId } = useAppStore.getState();
  // Resume the autosave if it holds this seed and mode.
  w.postMessage({ type: 'init', seed, mode, resume: true } satisfies Command);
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
