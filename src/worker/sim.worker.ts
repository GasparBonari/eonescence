/**
 * Runs the simulation off the main thread. Wall-clock time is used here only to
 * decide how many fixed ticks to run; the engine itself never sees it.
 */
import { TICKS_PER_SECOND, createWorld, isMoving, step, type World } from '../sim';
import { SNAPSHOT_INTERVAL_MS, SNAPSHOT_STRIDE, type Command, type Speed, type WorkerMessage } from './protocol';

/** Never run more than this much simulated catch-up after a stall (e.g. a background tab). */
const MAX_CATCH_UP_MS = 250;

let world: World | null = null;
let paused = false;
let speed: Speed = 1;
let pendingTicks = 0;
let lastTime = performance.now();
let lastSentTick = -1;

function post(message: WorkerMessage, transfer: Transferable[] = []): void {
  self.postMessage(message, { transfer });
}

function sendSnapshot(w: World): void {
  const positions = new Float32Array(w.villagers.length * SNAPSHOT_STRIDE);
  for (const v of w.villagers) {
    const o = v.id * SNAPSHOT_STRIDE;
    positions[o] = v.x;
    positions[o + 1] = v.z;
    positions[o + 2] = isMoving(v) ? 1 : 0;
  }
  post({ type: 'snapshot', tick: w.tick, positions }, [positions.buffer]);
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
        seed: world.seed,
        villagers: world.villagers.map(({ id, name, clothing }) => ({ id, name, clothing })),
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
