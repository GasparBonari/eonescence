/**
 * Runs the simulation off the main thread. Wall-clock time is used here only to
 * decide how many fixed ticks to run; the engine itself never sees it.
 */
import {
  ACTIVITY_CODES,
  TICKS_PER_SECOND,
  applyCommand,
  createWorld,
  knownColours,
  step,
  worldStats,
  type Activity,
  type Villager,
  type World,
} from '../sim';
import {
  SNAPSHOT_INTERVAL_MS,
  SNAPSHOT_STRIDE,
  type Command,
  type PatchInfo,
  type Speed,
  type VillagerDetail,
  type WorkerMessage,
} from './protocol';

/** Never run more than this much simulated catch-up after a stall. */
const MAX_CATCH_UP_MS = 250;

let world: World | null = null;
let paused = false;
let speed: Speed = 1;
let selectedId: number | null = null;
let pendingTicks = 0;
let lastTime = performance.now();
let lastSentTick = -1;

function post(message: WorkerMessage, transfer: Transferable[] = []): void {
  self.postMessage(message, { transfer });
}

function activityOf(v: Villager): Activity {
  if (!v.alive) return 'dead';
  if (v.pathIndex < v.path.length) return 'walking';
  if (v.task.kind === 'eat') return 'eating';
  if (v.task.kind === 'rest' && v.task.resting) return 'resting';
  return 'standing';
}

function patchInfo(w: World, id: number): PatchInfo {
  const p = w.patches[id];
  if (!p) throw new Error(`No patch ${id}`);
  return { id: p.id, kind: p.kind, cell: p.cell, capacity: p.capacity };
}

function detailOf(w: World, v: Villager): VillagerDetail {
  const { values, tries, lastDecision, pending, updates, eaten } = v.learning;
  return structuredClone({
    id: v.id,
    alive: v.alive,
    x: v.x,
    z: v.z,
    hunger: v.hunger,
    energy: v.energy,
    health: v.health,
    task: v.task,
    route: v.path.slice(v.pathIndex),
    scores: v.scores,
    memory: v.memory,
    events: v.events,
    known: knownColours(w, v),
    learning: { values, tries, lastDecision, pending: pending !== null, updates, eaten },
  });
}

function sendSnapshot(w: World): void {
  const positions = new Float32Array(w.villagers.length * SNAPSHOT_STRIDE);
  for (const v of w.villagers) {
    const o = v.id * SNAPSHOT_STRIDE;
    positions[o] = v.x;
    positions[o + 1] = v.z;
    positions[o + 2] = ACTIVITY_CODES[activityOf(v)];
  }
  const portions = new Float32Array(w.patches.length);
  for (const p of w.patches) portions[p.id] = p.active ? p.portions : -1;
  const selected = selectedId === null ? null : w.villagers[selectedId];
  post(
    {
      type: 'snapshot',
      tick: w.tick,
      positions,
      portions,
      droughtLevel: w.droughtLevel,
      stats: worldStats(w),
      selected: selected ? detailOf(w, selected) : null,
    },
    [positions.buffer, portions.buffer],
  );
  lastSentTick = w.tick;
}

self.onmessage = (event: MessageEvent<Command>) => {
  const command = event.data;
  switch (command.type) {
    case 'init':
      world = createWorld(command.seed);
      pendingTicks = 0;
      post({
        type: 'ready',
        world: {
          seed: world.seed,
          terrain: world.terrain,
          villagers: world.villagers.map(({ id, name, clothing, hair }) => ({ id, name, clothing, hair })),
          patches: world.patches.map((p) => patchInfo(world as World, p.id)),
        },
      });
      sendSnapshot(world);
      break;
    case 'setPaused':
      paused = command.paused;
      pendingTicks = 0;
      break;
    case 'setSpeed':
      speed = command.speed;
      break;
    case 'select':
      selectedId = command.id;
      if (world) sendSnapshot(world);
      break;
    case 'world': {
      if (!world) break;
      const before = world.patches.length;
      const result = applyCommand(world, command.command);
      for (let id = before; id < world.patches.length; id++) post({ type: 'patchAdded', patch: patchInfo(world, id) });
      post({ type: 'commandResult', requestId: command.requestId, result });
      sendSnapshot(world);
      break;
    }
  }
};

setInterval(() => {
  const now = performance.now();
  const elapsed = Math.min(now - lastTime, MAX_CATCH_UP_MS);
  lastTime = now;
  if (!world || paused) return;

  pendingTicks += (elapsed / 1000) * TICKS_PER_SECOND * speed;
  while (pendingTicks >= 1) {
    step(world);
    pendingTicks -= 1;
  }
  if (world.tick !== lastSentTick) sendSnapshot(world);
}, SNAPSHOT_INTERVAL_MS);
