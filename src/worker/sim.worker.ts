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
  babyHeldBy,
  bodyState,
  deathOf,
  everyDeath,
  gravesNow,
  forkScenario,
  sampleBranch,
  createWorld,
  isOver,
  homeOf,
  homePart,
  villageIn,
  foundingsOf,
  feederOf,
  isInside,
  storedGrain,
  validActions,
  legacyOf,
  placeOf,
  personOf,
  sense,
  valueParts,
  lessTolls,
  walkTolls,
  standing,
  step,
  worldStats,
  everyone,
  headcount,
  IDEAS,
  treeOf,
  waysOf,
  type Idea,
  type IdeaTree,
  lifeOf,
  lifeOfAncestor,
  pupilsOf,
  villagerById,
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
  type Start,
  type AncestorDetail,
  type Ground,
  type LifeDetail,
  type VillagerDetail,
  type Why,
  type WorkerMessage,
} from './protocol';
import { deleteVillage, listVillages, openVillage, renameVillage, saveVillage } from '../storage/saves';
import { latest, modeOf, newVillage, openProblem, type SavedVillage } from '../storage/villages';

/** Never run more than this much simulated catch-up after a stall. */
const MAX_CATCH_UP_MS = 250;

let world: World | null = null;
/** Finds out why two villages live differently, while somebody wants to know. */
let asking: Worker | null = null;
/** What is saved about the world's village. Null while it isn't saved: a shared run, or a village that another tab has taken over. */
let village: SavedVillage | null = null;
/** Whether the village has been saved at least once. */
let kept = false;
let paused = false;
let speed: Speed = 1;
let selectedId: number | null = null;
let pendingTicks = 0;
let lastTime = performance.now();
let lastSentTick = -1;
/** How many villages the page has been told the founders of. */
let foundingsSent = 0;
let lastSavedTick = -1;
let lastSaveTime = performance.now();
let startToken = 0;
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
  if (v.task.kind === 'held') return 'held';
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
      v.task.kind === 'dig' ||
      v.task.kind === 'mend' ||
      v.task.kind === 'pickHerbs' ||
      v.task.kind === 'bury') &&
    v.task.untilTick != null
  )
    return 'working';
  return 'standing';
}

function patchInfo(w: World, id: number): PatchInfo {
  const p = w.patches[id];
  if (!p) throw new Error(`No patch ${id}`);
  return { id: p.id, kind: p.kind, cell: p.cell, capacity: p.capacity };
}

/** What is on record about someone besides its life, and who still goes by what it found out. */
function onRecord(w: World, id: number): Pick<LifeDetail, 'id' | 'death' | 'deeds' | 'telling' | 'taught' | 'firsts'> {
  const death = deathOf(w, id);
  const graves = gravesNow(w);
  const inGrave = death?.grave ? (graves[death.grave.village]!.get(death.grave.plot)?.id ?? null) : null;
  return {
    id,
    death: death ? { ...death, state: bodyState(w, death, graves), inGrave } : null,
    deeds: {
      cottages: w.villages.flatMap((v) => v.plots).filter((p) => p.built && p.builders.some((b) => b.id === id)).length,
      burials: everyDeath(w).filter((d) => d.grave?.by === id).length,
      herb: w.herbs.found?.by === id ? w.herbs.heals : null,
    },
    telling: legacyOf(w, id),
    taught: pupilsOf(w, id),
    firsts: w.chronicle.entries.filter((e) => e.kind === 'discovery').filter((e) => e.by === id),
  };
}

function detailOf(w: World, id: number): VillagerDetail | AncestorDetail | null {
  const v = villagerById(w, id);
  if (v) return structuredClone(villagerDetail(w, v));
  const ancestor = w.ancestors.find((a) => a.id === id);
  return ancestor ? { ...lifeOfAncestor(w, ancestor), ...onRecord(w, id), alive: false, buried: true } : null;
}

function villagerDetail(w: World, v: Villager): VillagerDetail {
  const life = lifeOf(w, v);
  const senses = sense(w, v);
  const tolls = walkTolls(w, v, senses);
  const home = homeOf(w, v);
  const { lastDecision, pending, updates, lastBush, lastPortion } = v.learning;
  const parts = Object.fromEntries(FORAGE_ACTIONS.map((a) => [a, valueParts(v.learning, senses, a)])) as Record<
    ForageAction,
    ValueParts
  >;
  return {
    ...life,
    ...onRecord(w, v.id),
    alive: v.alive,
    buried: false,
    x: v.x,
    z: v.z,
    hunger: v.hunger,
    energy: v.energy,
    health: v.health,
    task: v.task,
    route: v.path.slice(v.pathIndex),
    warmth: v.warmth,
    company: v.company,
    companion: v.companion,
    shuns: v.shuns,
    sick: v.sick,
    home: home ? { kind: home.kind, condition: home.condition } : null,
    partner: v.partner,
    holds: babyHeldBy(w, v)?.id ?? null,
    raisedBy: v.raisedBy,
    fedBy: feederOf(w, v)?.id ?? null,
    place: placeOf(w, v),
    mind: {
      current: v.mind.current,
      lastChoice: v.mind.lastChoice,
      beliefs: v.mind.beliefs,
      left: v.mind.left,
      choices: v.mind.choices,
      instincts: v.mind.instincts,
      move: v.mind.move,
    },
    lives: {
      part: homePart(w, v),
      villages: Array.from({ length: w.terrain.wilds.length + 1 }, (_, p) => w.villages[villageIn(w, p)]?.name ?? null),
    },
    memory: v.memory,
    carrying: v.carrying,
    carryCount: v.carryCount,
    herbs: v.herbs,
    options: validActions(w, v),
    grain: storedGrain(w, v),
    learning: {
      ...life.learning,
      now: { values: lessTolls(life.learning.now.values, tolls), senses, parts, tolls },
      lastDecision,
      pending: pending !== null,
      updates,
      lastBush,
      lastPortion,
    },
  };
}

/** Everyone's place by id. The buried are where their graves are, and those nobody buried where they lay. */
function packPositions(w: World): Float32Array {
  const positions = new Float32Array(headcount(w) * SNAPSHOT_STRIDE);
  for (const v of w.villagers) {
    const o = v.id * SNAPSHOT_STRIDE;
    positions[o] = v.x;
    positions[o + 1] = v.z;
    positions[o + 2] =
      ACTIVITY_CODES[activityOf(w, v)] +
      (v.carrying ? CARRY_CODE_STEP * (CARRY_CODES[v.carrying] + (v.herbs[0] ? HERBS.indexOf(v.herbs[0]) : 0)) : 0) +
      (v.alive && v.sick ? SICK_CODE : 0);
    positions[o + 3] = v.task.kind === 'held' ? v.task.by : v.alive ? (v.companion ?? -1) : -1;
  }
  const graves = gravesNow(w);
  for (const d of everyDeath(w)) {
    const o = d.id * SNAPSHOT_STRIDE;
    const grave = d.gone ?? (d.grave && w.villages[d.grave.village]!.places.graveyard.graves[d.grave.plot]);
    if (grave) {
      positions[o] = grave.x;
      positions[o + 1] = grave.z;
    }
    positions[o + 2] = ACTIVITY_CODES.dead + CARRY_CODE_STEP * BODY_CODES[bodyState(w, d, graves)];
    positions[o + 3] = -1;
  }
  return positions;
}

function packPortions(w: World): Float32Array {
  const portions = new Float32Array(w.patches.length);
  for (const p of w.patches) portions[p.id] = p.active ? p.portions : -1;
  return portions;
}

/** The land the page last got of each world. */
const sentGround = new WeakMap<World, Omit<Ground, 'villages'>>();

/** The land, if the page hasn't got it as it is now. */
function newGround(w: World): Ground | null {
  const { cells, regions } = w.terrain;
  const patches = w.patches.map((p) => patchInfo(w, p.id));
  const sent = sentGround.get(w);
  const same = (a: Uint8Array, b: Uint8Array) => a.every((x, k) => x === b[k]);
  const samePatches =
    patches.length === sent?.patches.length && patches.every((p, k) => p.capacity === sent.patches[k]!.capacity);
  if (sent && samePatches && same(cells, sent.cells) && same(regions, sent.regions)) return null;
  const ground = { cells: cells.slice(), regions: regions.slice(), patches };
  sentGround.set(w, ground);
  return { ...ground, villages: w.villages.map((v) => v.places) };
}

function sendSnapshot(w: World): void {
  // shortcut: reads every life there has ever been, 0.2 s after six years; once there are thousands, read only the living when a village is founded.
  if (w.villages.length !== foundingsSent) {
    foundingsSent = w.villages.length;
    post({ type: 'foundings', foundings: foundingsOf(w) });
  }
  const positions = packPositions(w);
  const portions = packPortions(w);
  post(
    {
      type: 'snapshot',
      tick: w.tick,
      positions,
      portions,
      droughtLevel: w.droughtLevel,
      stats: worldStats(w),
      ground: newGround(w),
      selected: selectedId === null ? null : detailOf(w, selectedId),
      challenge: w.challenge ? { ...w.challenge } : null,
      interventions: w.challenge ? structuredClone(w.commandLog) : [],
    },
    [positions.buffer, portions.buffer],
  );
  lastSentTick = w.tick;
}

const NOTICES = {
  older: 'Your saved village came from an older version of Eonescence, so a new one has started.',
  newer: 'Your saved village came from a newer version of Eonescence, so a new one has started. It is still kept.',
  notOpened: "That village couldn't be opened.",
  startedNew: "Your saved village couldn't be opened, so a new one has started. It is still kept.",
  unavailable: "Saving isn't available in this browser, so progress won't survive a reload.",
  whyFailed: 'The test of why the villages differ broke off.',
  saveFailed: "Couldn't save progress in this browser, so it won't survive a reload.",
};

const notice = (text: keyof typeof NOTICES) => post({ type: 'notice', text: NOTICES[text] });

/** Starts a world: a saved village, or a fresh one. */
async function start(from: Start): Promise<void> {
  const token = ++startToken;
  const leaving = world;
  world = null;
  asking?.terminate();
  if (leaving) await autosave(leaving);

  let villages: SavedVillage[] = [];
  if (from.kind !== 'watch') {
    try {
      villages = await listVillages();
    } catch {
      if (!saveFailedNoticeSent) notice('unavailable');
      saveFailedNoticeSent = true;
    }
  }
  let id = from.kind === 'saved' ? from.id : null;
  if (from.kind === 'latest') {
    const last = latest(villages, from.mode, from.seed);
    const problem = last && openProblem(last);
    if (problem) notice(problem);
    else id = last?.id ?? null;
  }
  const opened = id === null ? null : await openVillage(id, Date.now()).catch(() => null);
  if (token !== startToken) return; // another start arrived meanwhile
  if (id !== null && !opened) notice(from.kind === 'saved' ? 'notOpened' : 'startedNew');
  let w = opened?.world;
  if (!w) {
    if (from.kind === 'saved') {
      if (!leaving) throw new Error(NOTICES.notOpened);
      world = leaving;
      sendReady(leaving);
      return;
    }
    const seed = from.kind === 'latest' ? from.fresh : from.seed;
    w = createWorld(seed, from.mode === 'sandbox' ? { villages: 2 } : { challenge: from.mode });
  }
  world = w;
  village = opened?.village ?? (from.kind === 'watch' ? null : newVillage(w, villages, Date.now()));
  kept = opened !== null;
  replay = from.kind === 'watch' ? { log: from.replay, next: 0 } : null;
  pendingTicks = 0;
  lastSavedTick = opened ? w.tick : -1;
  sendReady(w, opened?.changes);
}

function sendReady(w: World, changes: string[] = []): void {
  lastSentTick = -1;
  foundingsSent = 0;
  post({
    type: 'ready',
    village,
    stats: worldStats(w),
    changes,
    world: {
      seed: w.seed,
      mode: modeOf(w),
      firstYearDay: w.firstYearDay,
      terrain: w.terrain,
      villages: w.villages.map((v) => v.places),
      opensOn: Math.max(
        0,
        w.villages.findIndex((v) => v.empty === null),
      ),
      villagers: everyone(w).map(personOf),
      patches: w.patches.map((p) => patchInfo(w, p.id)),
    },
  });
  // The page has it now.
  newGround(w);
  sendSnapshot(w);
}

/** Runs a change and tells the page about any villagers it added. */
function announcingAdditions<T>(w: World, change: () => T): T {
  const people = headcount(w);
  const result = change();
  if (headcount(w) > people)
    for (const v of w.villagers.filter(({ id }) => id >= people))
      post({ type: 'villagerAdded', villager: personOf(v) });
  return result;
}

/**
 * Saves the village if it changed since the last save. One that was only just
 * begun isn't kept until its first day is over or the player did something in
 * it, or `asked` to: looking at new worlds would fill the list with them.
 */
async function autosave(w: World, asked = false): Promise<void> {
  const saving = village;
  if (!saving || w.tick === lastSavedTick) return;
  if (!asked && !kept && w.tick < TICKS_PER_DAY && w.commandLog.length === 0) return;
  lastSavedTick = w.tick;
  lastSaveTime = performance.now();
  try {
    const saved = await saveVillage(saving, w, Date.now());
    // Another village may have been opened meanwhile.
    if (village?.id !== saving.id) return;
    village = saved;
    kept = true;
    if (!saved) post({ type: 'takenOver' });
  } catch {
    if (!saveFailedNoticeSent) notice('saveFailed');
    saveFailedNoticeSent = true;
  }
}

/** Sends the list of saved villages, after a change to them if there is one to make. */
async function sendVillages(change?: () => Promise<void>): Promise<void> {
  try {
    if (world) await autosave(world, true);
    await change?.();
    post({ type: 'villages', villages: await listVillages(), open: village?.id ?? null });
  } catch {
    post({ type: 'villages', villages: null, open: null });
  }
}

function askWhy(w: World, villages: [number, number]): void {
  asking?.terminate();
  asking = new Worker(new URL('./why.worker.ts', import.meta.url), { type: 'module' });
  asking.onmessage = ({ data }: MessageEvent<Why>) => post({ type: 'why', why: data });
  asking.onerror = () => {
    post({ type: 'why', why: null });
    notice('whyFailed');
  };
  post({ type: 'why', why: { villages, tick: w.tick, copies: 0, reasons: null } });
  asking.postMessage({ world: w, villages });
}

// ── Experiments ─────────────────────────────────────────────────────────────

function branchFrame(w: World): BranchFrame {
  return {
    tick: w.tick,
    positions: packPositions(w),
    portions: packPortions(w),
    droughtLevel: w.droughtLevel,
    stats: worldStats(w),
    ground: newGround(w),
  };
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
    case 'start':
      experiment = null;
      start(command.start).catch(fail);
      break;
    case 'listVillages':
      void sendVillages();
      break;
    case 'renameVillage':
      void sendVillages(() => renameVillage(command.id, command.name));
      break;
    case 'deleteVillage':
      void sendVillages(() => deleteVillage(command.id));
      break;
    case 'setPaused':
      paused = command.paused;
      pendingTicks = 0;
      if (paused && world) void autosave(world, true);
      break;
    case 'setSpeed':
      speed = command.speed;
      break;
    case 'select':
      selectedId = command.id;
      if (world) sendSnapshot(world);
      break;
    case 'chronicle':
      if (world) post({ type: 'chronicle', chronicle: world.chronicle, now: standing(world) });
      break;
    case 'ideas':
      if (world) {
        const w = world;
        const ideas = Object.fromEntries(IDEAS.map((idea) => [idea, treeOf(w, idea)])) as Record<Idea, IdeaTree>;
        post({ type: 'ideas', ideas });
      }
      break;
    case 'ways':
      if (world) post({ type: 'ways', ways: waysOf(world) });
      break;
    case 'askWhy':
      if (world) askWhy(world, command.villages);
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
    announcingAdditions(w, () => step(w));
    pendingTicks -= 1;
  }
  if (world.tick !== lastSentTick) sendSnapshot(world);
  if (isOver(world) || now - lastSaveTime >= AUTOSAVE_INTERVAL_MS) void autosave(world);
}
