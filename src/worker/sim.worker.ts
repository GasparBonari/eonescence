/**
 * Runs the simulation off the main thread. Wall-clock time is used here only to
 * decide how many fixed ticks to run; the engine itself never sees it.
 */
import {
  ACTIVITY_CODES,
  BODY_CODES,
  CARRY_CODES,
  CARRY_CODE_STEP,
  SICK_CODE,
  EXPERIMENT_TICKS,
  FORAGE_ACTIONS,
  HERBS,
  TICKS_PER_DAY,
  TICKS_PER_SECOND,
  applyCommand,
  applyScheduled,
  bodyState,
  deathOf,
  forkScenario,
  sampleBranch,
  createWorld,
  isOver,
  homeOf,
  isInside,
  knownColours,
  legacyOf,
  placeOf,
  networkValues,
  sense,
  valueParts,
  step,
  worldStats,
  mainWork,
  type Activity,
  type ForageAction,
  type ValueParts,
  type BranchSample,
  type Villager,
  type World,
  type ExperimentScenario,
  type LoggedCommand,
} from '../sim';
import {
  type BranchFrame,
  SNAPSHOT_INTERVAL_MS,
  SNAPSHOT_STRIDE,
  type Command,
  type PatchInfo,
  type Speed,
  type VillagerDetail,
  type VillagerInfo,
  type WorkerMessage,
  type WorldMode,
} from './protocol';
import { loadWorld, saveWorld } from '../storage/saves';

/** Never run more than this much simulated catch-up after a stall. */
const MAX_CATCH_UP_MS = 250;

let world: World | null = null;
let paused = false;
let speed: Speed = 1;
let selectedId: number | null = null;
let pendingTicks = 0;
let lastTime = performance.now();
let lastSentTick = -1;
let lastSavedTick = -1;
let lastSaveTime = performance.now();
let initToken = 0;
/** A shared run being watched: its interventions, and the index of the next one due. */
let replay: { log: LoggedCommand[]; next: number } | null = null;
let saveFailedNoticeSent = false;

/** While an experiment runs, the main world waits untouched and these two branches advance instead. */
let experiment: {
  scenario: ExperimentScenario;
  source: World;
  a: World;
  b: World;
  ticksRun: number;
  history: { a: BranchSample; b: BranchSample }[];
  lastSentTicks: number;
} | null = null;

/** Autosave this often (wall-clock), and also on pause and when a challenge ends. */
const AUTOSAVE_INTERVAL_MS = 10_000;

function post(message: WorkerMessage, transfer: Transferable[] = []): void {
  self.postMessage(message, { transfer });
}

function activityOf(w: World, v: Villager): Activity {
  if (!v.alive) return 'dead';
  if (isInside(w, v)) return 'inside';
  if (v.pathIndex < v.path.length) return 'walking';
  if (v.task.kind === 'eat') return 'eating';
  if (v.task.kind === 'rest' && v.task.resting) return 'resting';
  // Sitting by the campfire.
  if (v.task.kind === 'shelter' && v.task.inside) return 'resting';
  if (
    (v.task.kind === 'chop' ||
      v.task.kind === 'gather' ||
      v.task.kind === 'lightFire' ||
      v.task.kind === 'harvest' ||
      v.task.kind === 'mend' ||
      v.task.kind === 'pickHerbs' ||
      v.task.kind === 'bury') &&
    v.task.untilTick != null
  )
    return 'working';
  return 'standing';
}

function villagerInfo({ id, name, clothing, hair, traits, created, elder }: Villager): VillagerInfo {
  return { id, name, clothing, hair, traits: { ...traits }, created, elder };
}

function patchInfo(w: World, id: number): PatchInfo {
  const p = w.patches[id];
  if (!p) throw new Error(`No patch ${id}`);
  return { id: p.id, kind: p.kind, cell: p.cell, capacity: p.capacity };
}

function detailOf(w: World, v: Villager): VillagerDetail {
  const { tries, seen, seenFailed, heard, lastDecision, pending, updates, lastSeen, lastBush, lastPortion, eaten } =
    v.learning;
  const senses = sense(w, v);
  const home = homeOf(w, v);
  const death = deathOf(w, v.id);
  const values = networkValues(v.learning, senses);
  const parts = Object.fromEntries(FORAGE_ACTIONS.map((a) => [a, valueParts(v.learning, senses, a)])) as Record<
    ForageAction,
    ValueParts
  >;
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
    warmth: v.warmth,
    sick: v.sick,
    home: home ? { kind: home.kind, condition: home.condition } : null,
    place: placeOf(w, v),
    skills: v.skills,
    timeSpent: v.timeSpent,
    mainWork: mainWork(v),
    news: { told: v.mind.newsTold, helped: v.mind.helped },
    mind: {
      current: v.mind.current,
      lastChoice: v.mind.lastChoice,
      beliefs: v.mind.beliefs,
      left: v.mind.left,
      choices: v.mind.choices,
      instincts: v.mind.instincts,
    },
    memory: v.memory,
    events: v.events,
    diary: v.diary,
    death: death ? { ...death, state: bodyState(w, death) } : null,
    deeds: {
      cottages: w.plots.filter((p) => p.built && p.builders.some((b) => b.id === v.id)).length,
      burials: w.deaths.filter((d) => d.grave?.by === v.id).length,
      herb: w.herbs.found?.by === v.id ? w.herbs.heals : null,
    },
    telling: { times: v.mind.factsTold, ...legacyOf(w, v.id) },
    carrying: v.carrying,
    carryCount: v.carryCount,
    herbs: v.herbs,
    known: knownColours(w, v),
    learning: {
      now: { senses, values, parts },
      tries,
      seen,
      seenFailed,
      heard,
      lastDecision,
      pending: pending !== null,
      updates,
      lastSeen,
      lastBush,
      lastPortion,
      eaten,
    },
  });
}

function packPositions(w: World): Float32Array {
  const positions = new Float32Array(w.villagers.length * SNAPSHOT_STRIDE);
  for (const v of w.villagers) {
    const o = v.id * SNAPSHOT_STRIDE;
    positions[o] = v.x;
    positions[o + 1] = v.z;
    positions[o + 2] =
      ACTIVITY_CODES[activityOf(w, v)] +
      (v.carrying ? CARRY_CODE_STEP * (CARRY_CODES[v.carrying] + (v.herbs[0] ? HERBS.indexOf(v.herbs[0]) : 0)) : 0) +
      (v.alive && v.sick ? SICK_CODE : 0);
  }
  for (const d of w.deaths) positions[d.id * SNAPSHOT_STRIDE + 2]! += CARRY_CODE_STEP * BODY_CODES[bodyState(w, d)];
  return positions;
}

function packPortions(w: World): Float32Array {
  const portions = new Float32Array(w.patches.length);
  for (const p of w.patches) portions[p.id] = p.active ? p.portions : -1;
  return portions;
}

function sendSnapshot(w: World): void {
  const positions = packPositions(w);
  const portions = packPortions(w);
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
      challenge: w.challenge ? { ...w.challenge } : null,
      interventions: w.challenge ? structuredClone(w.commandLog) : [],
    },
    [positions.buffer, portions.buffer],
  );
  lastSentTick = w.tick;
}

const NOTICES = {
  incompatible: 'Your saved village came from an older version of Eonescence, so a new one has started.',
  unavailable: "Saving isn't available in this browser, so progress won't survive a reload.",
  saveFailed: "Couldn't save progress in this browser, so it won't survive a reload.",
};

/** Starts a world, restoring the autosave when asked and it matches. */
async function init(seed: string, mode: WorldMode, resume: boolean, log?: LoggedCommand[]): Promise<void> {
  const token = ++initToken;
  world = null;
  replay = log ? { log, next: 0 } : null;
  // A shared run never resumes or overwrites the player's own save.
  if (replay) resume = false;
  let next: World | null = null;
  if (resume) {
    const saved = await loadWorld();
    if (token !== initToken) return; // a newer init arrived meanwhile
    if (saved.kind === 'loaded' && saved.world.seed === seed && (saved.world.challenge?.kind ?? 'sandbox') === mode) {
      next = saved.world;
    } else if (saved.kind === 'incompatible') {
      post({ type: 'notice', text: NOTICES.incompatible });
    } else if (saved.kind === 'unavailable') {
      post({ type: 'notice', text: NOTICES.unavailable });
      saveFailedNoticeSent = true;
    }
  }
  const resumed = next !== null;
  const w = next ?? createWorld(seed, mode === 'sandbox' ? {} : { challenge: mode });
  world = w;
  pendingTicks = 0;
  lastSentTick = -1;
  lastSavedTick = resumed ? w.tick : -1;
  post({
    type: 'ready',
    resumed,
    world: {
      seed: w.seed,
      mode: w.challenge?.kind ?? 'sandbox',
      terrain: w.terrain,
      villagers: w.villagers.map(villagerInfo),
      patches: w.patches.map((p) => patchInfo(w, p.id)),
    },
  });
  sendSnapshot(w);
}

/** Runs a change and tells the page about any food patches or villagers it added. */
function announcingAdditions<T>(w: World, change: () => T): T {
  const patches = w.patches.length;
  const villagers = w.villagers.length;
  const result = change();
  for (let id = patches; id < w.patches.length; id++) post({ type: 'patchAdded', patch: patchInfo(w, id) });
  for (let id = villagers; id < w.villagers.length; id++) {
    const v = w.villagers[id];
    if (v) post({ type: 'villagerAdded', villager: villagerInfo(v) });
  }
  return result;
}

/** Saves the world if it changed since the last save. */
async function autosave(w: World): Promise<void> {
  if (replay || w.tick === lastSavedTick) return;
  lastSavedTick = w.tick;
  lastSaveTime = performance.now();
  const ok = await saveWorld(w, Date.now());
  if (!ok && !saveFailedNoticeSent) {
    saveFailedNoticeSent = true;
    post({ type: 'notice', text: NOTICES.saveFailed });
  }
}

// ── Experiments ─────────────────────────────────────────────────────────────

function branchFrame(w: World): BranchFrame {
  return { positions: packPositions(w), portions: packPortions(w), droughtLevel: w.droughtLevel, stats: worldStats(w) };
}

function startExperiment(source: World, scenario: ExperimentScenario): void {
  const { a, b } = forkScenario(source, scenario);
  experiment = {
    scenario,
    source,
    a,
    b,
    ticksRun: 0,
    history: [{ a: sampleBranch(a), b: sampleBranch(b) }],
    lastSentTicks: -1,
  };
  pendingTicks = 0;
  sendExperimentSnapshot();
}

function sendExperimentSnapshot(): void {
  if (!experiment) return;
  const a = branchFrame(experiment.a);
  const b = branchFrame(experiment.b);
  post(
    {
      type: 'experimentSnapshot',
      scenario: experiment.scenario,
      ticksRun: experiment.ticksRun,
      totalTicks: EXPERIMENT_TICKS,
      forkDay: Math.floor(experiment.source.tick / TICKS_PER_DAY) + 1,
      a,
      b,
      history: experiment.history,
    },
    [a.positions.buffer, a.portions.buffer, b.positions.buffer, b.portions.buffer],
  );
  experiment.lastSentTicks = experiment.ticksRun;
}

/** Advances both branches by the same number of ticks, sampling at the end of each day. */
function stepExperiment(ticks: number): void {
  if (!experiment) return;
  for (let i = 0; i < ticks && experiment.ticksRun < EXPERIMENT_TICKS; i++) {
    step(experiment.a);
    step(experiment.b);
    experiment.ticksRun += 1;
    if (experiment.ticksRun % TICKS_PER_DAY === 0) {
      experiment.history.push({ a: sampleBranch(experiment.a), b: sampleBranch(experiment.b) });
    }
  }
}

/** Stops the engine after an error and tells the page, which offers a restart. */
function fail(error: unknown): void {
  world = null;
  experiment = null;
  post({ type: 'fatal', message: error instanceof Error ? error.message : String(error) });
}

self.onmessage = (event: MessageEvent<Command>) => {
  try {
    handle(event.data);
  } catch (error) {
    fail(error);
  }
};

function handle(command: Command): void {
  switch (command.type) {
    case 'init':
      experiment = null;
      init(command.seed, command.mode, command.resume, command.replay).catch(fail);
      break;
    case 'setPaused':
      paused = command.paused;
      pendingTicks = 0;
      if (paused && world) void autosave(world);
      break;
    case 'setSpeed':
      speed = command.speed;
      break;
    case 'select':
      selectedId = command.id;
      if (world) sendSnapshot(world);
      break;
    case 'startExperiment':
      // Fork a copy, so the main world stays exactly as it was.
      if (world) startExperiment(structuredClone(world), command.scenario);
      break;
    case 'restartExperiment':
      if (experiment) startExperiment(experiment.source, command.scenario);
      break;
    case 'stopExperiment':
      experiment = null;
      pendingTicks = 0;
      if (world) sendSnapshot(world);
      break;
    case 'world': {
      if (!world || experiment) break;
      if (replay) {
        post({ type: 'commandResult', requestId: command.requestId, result: { ok: false, problem: 'watchingRun' } });
        break;
      }
      const w = world;
      const result = announcingAdditions(w, () => applyCommand(w, command.command));
      post({ type: 'commandResult', requestId: command.requestId, result });
      sendSnapshot(world);
      break;
    }
  }
}

setInterval(() => {
  try {
    tickLoop();
  } catch (error) {
    fail(error);
  }
}, SNAPSHOT_INTERVAL_MS);

function tickLoop(): void {
  const now = performance.now();
  const elapsed = Math.min(now - lastTime, MAX_CATCH_UP_MS);
  lastTime = now;
  if (!world || paused) return;

  pendingTicks += (elapsed / 1000) * TICKS_PER_SECOND * speed;
  if (experiment) {
    const ticks = Math.floor(pendingTicks);
    pendingTicks -= ticks;
    stepExperiment(ticks);
    if (experiment.ticksRun !== experiment.lastSentTicks) sendExperimentSnapshot();
    return;
  }
  while (pendingTicks >= 1) {
    const w = world;
    if (replay) {
      const r = replay;
      announcingAdditions(w, () => (r.next = applyScheduled(w, r.log, r.next)));
    }
    step(w);
    pendingTicks -= 1;
  }
  if (world.tick !== lastSentTick) sendSnapshot(world);
  if (isOver(world) || now - lastSaveTime >= AUTOSAVE_INTERVAL_MS) void autosave(world);
}
