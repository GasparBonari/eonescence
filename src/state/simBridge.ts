import {
  ENGINE_VERSION,
  reachableFrom,
  type ChallengeState,
  type CommandResult,
  type Sky,
  type WorldCommand,
  type WorldStats,
} from '../sim';
import { loadBests, recordResult } from '../storage/results';
import { CHALLENGE_TEXT } from '../ui/challenges';
import { dayOf } from '../ui/describe';
import { encodeRun, type RunResult } from '../ui/runs';
import type { BranchFrame, Command, Ground, Start, WorkerMessage, WorldMode } from '../worker/protocol';
import { useAppStore } from './store';

/**
 * Records a game of a challenge as a result the moment it ends while being
 * played here: not a watched shared run, and not a save that was already over.
 */
function noteChallengeEnd(before: ChallengeState | null, message: Extract<WorkerMessage, { type: 'snapshot' }>): void {
  const after = message.challenge;
  if (before?.status !== 'playing' || !after || after.status === 'playing') return;
  const { watching, world } = useAppStore.getState();
  const run = encodeRun(message.interventions);
  if (watching || !world || run === null) return;
  const result: RunResult = {
    challenge: after.kind,
    seed: world.seed,
    won: after.status === 'won',
    alive: message.stats.survivors,
    endDay: dayOf((after.endTick ?? 1) - 1),
    run,
    version: ENGINE_VERSION,
    at: Date.now(),
  };
  void recordResult(result).then(async (recorded) =>
    useAppStore.setState({ lastResult: recorded, bests: await loadBests() }),
  );
}

/** Latest per-frame data for one world, read every frame by the renderer. */
export interface FrameData {
  prev: Float32Array | null;
  curr: Float32Array | null;
  receivedAt: number;
  /** The world's tick in `curr`. */
  tick: number;
  portions: Float32Array | null;
  droughtLevel: number;
  /**
   * The granary's logs and whether it stands, the campfire, ripe grain per field, each
   * tent's state, each plot's logs and cottage, the graves filled and by whom, the sky and the day of the year.
   */
  works: {
    wood: number;
    built: boolean;
    fire: { wood: number; burning: boolean };
    fields: number[];
    tents: { active: boolean; condition: number }[];
    plots: { wood: number; built: boolean }[];
    graves: WorldStats['graves'];
    sky: Sky;
    yearDay: number;
    winter: boolean;
    /** How far a thaw shows on the land, 0–1. */
    thaw: number;
  } | null;
}

function emptyFrames(): FrameData {
  return { prev: null, curr: null, receivedAt: 0, tick: 0, portions: null, droughtLevel: 0, works: null };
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

function receive(target: FrameData, { tick, positions, portions, droughtLevel, stats }: BranchFrame): void {
  target.prev = target.curr;
  target.curr = positions;
  target.receivedAt = performance.now();
  target.tick = tick;
  target.portions = portions;
  target.droughtLevel = droughtLevel;
  target.works = {
    wood: stats.granary.wood,
    built: stats.granary.built,
    fire: stats.campfire,
    fields: stats.fields,
    tents: stats.tents,
    plots: stats.plots,
    graves: stats.graves,
    sky: stats.sky.kind,
    yearDay: stats.yearDay,
    winter: stats.season === 'winter',
    thaw: stats.thaw,
  };
}

/** The land changed. The land itself stays the same object, so only what is drawn from its cells is drawn again. */
function changeGround({ cells, regions }: Ground): void {
  const terrain = useAppStore.getState().world?.terrain;
  if (!terrain) return;
  terrain.cells.set(cells);
  terrain.regions.set(regions);
  frames.reachable = reachableFrom(terrain, terrain.plaza);
  useAppStore.setState({ cells });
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
      frames.reachable = reachableFrom(message.world.terrain, message.world.terrain.plaza);
      frames.prev = frames.curr = null;
      useAppStore.setState({
        world: message.world,
        cells: message.world.terrain.cells,
        branchCells: null,
        patches: message.world.patches,
        village: message.village,
        // The list may be shown again before a new one arrives.
        openVillage: message.village?.id ?? null,
        rulesChanged: message.changes,
        takenOver: false,
        tick: 0,
        challenge: null,
        interventions: [],
        chronicle: null,
      });
      if (!useAppStore.getState().watching) showInAddress(message.world);
      break;
    case 'villages':
      useAppStore.setState((s) => ({
        villages: message.villages,
        openVillage: message.open,
        villagesListedAt: Date.now(),
        // It may have a new name.
        village: message.villages?.find((v) => v.id === s.village?.id) ?? s.village,
      }));
      break;
    case 'snapshot':
      receive(frames, message);
      if (message.ground) changeGround(message.ground);
      noteChallengeEnd(useAppStore.getState().challenge, message);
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
      receive(experimentFrames.a, message.a);
      receive(experimentFrames.b, message.b);
      if (message.a.ground || message.b.ground)
        useAppStore.setState(({ cells, branchCells }) => ({
          branchCells: {
            a: message.a.ground?.cells ?? branchCells?.a ?? cells,
            b: message.b.ground?.cells ?? branchCells?.b ?? cells,
          },
        }));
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
    case 'chronicle':
      useAppStore.setState({ chronicle: { log: message.chronicle, tick: message.tick } });
      break;
    case 'takenOver':
      useAppStore.setState({ takenOver: true, openVillage: null });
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

/** Puts the world in the address, which opens it again here, and the same one from its first day in another browser. */
function showInAddress({ seed, mode }: { seed: string; mode: WorldMode }): void {
  const url = new URL(window.location.href);
  url.searchParams.set('seed', seed);
  if (mode === 'sandbox') url.searchParams.delete('mode');
  else url.searchParams.set('mode', CHALLENGE_TEXT[mode].mode);
  url.searchParams.delete('run');
  url.searchParams.delete('v');
  window.history.replaceState(null, '', url);
}

/** Starts the simulation worker with a world. Returns a function that stops it. */
export function startSimulation(start: Start): () => void {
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
  w.postMessage({ type: 'start', start } satisfies Command);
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
