/**
 * Headless comparison of learning villagers against random-choice villagers
 * (docs/BRIEF.md, milestone 2). Writes docs/reports/learning-comparison.md, and
 * src/generated/learningSummary.ts with the headline numbers for the How it
 * learns panel, so the interface never shows numbers typed by hand.
 *
 *   npm run compare            # 20 seeds
 *   npm run compare -- 40      # more seeds
 *
 * Every run is deterministic: the same engine version and seeds give the same
 * report. Every seed is listed, including those that go against the pattern.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  BUILDING_HORIZON_DAYS,
  ENGINE_VERSION,
  FACTS_OF_LIFE,
  FIELD_CAPACITY,
  FIELD_GRAIN_PER_DAY,
  FIRE_RADIUS,
  FIRE_WOOD_CAPACITY,
  FIRE_WOOD_PER_DAY,
  GRANARY_CAPACITY,
  GRANARY_WOOD,
  HIDDEN_UNITS,
  HIGH_HUNGER,
  ILLNESS_FELT_COST,
  isSerious,
  SATED_HUNGER,
  LEARNING_RATE,
  NETWORK_LEARNING_RATE,
  NETWORK_SOCIAL_LEARNING_RATE,
  SENSES,
  RANDOM_TRY_CHANCE,
  FAILED_TRIP_PENALTY,
  SEARCH_TICKS,
  SOCIAL_LEARNING_RATE,
  SOCIAL_NOTICE_RADIUS,
  TICKS_PER_DAY,
  INSTINCT_ENERGY,
  INSTINCT_HUNGER,
  LONG_HORIZON_DAYS,
  PLACES,
  SHELTER_UTILITY,
  SEASON_DAYS,
  SERIOUS_ILLNESS,
  SERIOUS_ILLNESS_WORSENS_PER_DAY,
  SEASON_RULES,
  SEASONS,
  YEAR_DAYS,
  firstDayOf,
  WORK_UTILITY,
  placeOf,
  step,
  survivors,
  GENERATED_TRAIT_MAX,
  GENERATED_TRAIT_MIN,
  TRAIT_KEYS,
  ACTIVITIES,
  JOBS,
  JOB_WORK,
  TALENT_MAX,
  TALENT_MIN,
  SKILL_BONUS,
  SKILL_RATE,
  HARDY_SICKNESS_CHANCE,
  HERB_CURE,
  HERB_DOSES,
  FIREWOOD_LOAD,
  WOOD_LOAD,
  HERBS,
  ILLNESS_HEALTH_PER_DAY,
  ILLNESS_PER_CHILL,
  ILLNESS_PER_PORTION,
  ILLNESS_RECOVERY_PER_DAY,
  ILLNESS_REST_RECOVERY_PER_DAY,
  ILLNESS_WARMTH,
  factsOn,
  LISTEN_TO_EXPERIENCE,
  TALK_INTERVAL_TICKS,
  TOLD_WEIGHT,
  TOPICS,
  type Topic,
  type Villager,
  type Job,
  applyCommand,
  createWorld,
  everyDeath,
  type ActivityPolicy,
  type ChoicePolicy,
  DEATH_CAUSES,
  type DeathCause,
  type HungerBand,
  type LearningUpdate,
  type Learner,
  type Place,
  type Traits,
  type World,
  type WorldOptions,
} from '../src/sim';
import {
  CONTROLLED_CAPACITY,
  LONG_DRY_WEATHER,
  followTrips,
  hardyColour,
  removeNourishing,
  runDays,
  setUpEqualAccess,
} from '../src/sim/experiments';
import { perSeed } from './per-seed';

const SEED_COUNT = Number(process.argv[2] ?? 20) || 20;
/** Simulated runs per seed: sections 1–3 take 7, section 4 adds 5, section 6 adds 3, section 7 adds 6, section 8 adds 3, section 9 adds 8 and 3 a year long (section 10 reuses them), section 11 adds 2, section 13 adds 1, section 14 adds 2, section 15 adds 5, section 17 adds 5, section 18 adds 5. */
const RUNS_PER_SEED = 65;
const SEEDS = Array.from({ length: SEED_COUNT }, (_, i) => `compare-${i + 1}`);
const CONTROLLED_DAYS = 30;
const EARLY_LAST_DAY = 10;
const LATE_FIRST_DAY = 21;
const DROUGHT_LEARN_DAYS = 20;
const DROUGHT_TEST_DAYS = 15;
const OUT = resolve('docs/reports/learning-comparison.md');
const SUMMARY_OUT = resolve('src/generated/learningSummary.ts');

// ── Statistics ──────────────────────────────────────────────────────────────

function mean(xs: number[]): number {
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}
function sd(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) * (x - m), 0) / (xs.length - 1));
}
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const num = (x: number, digits = 2) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(digits);
const meanSd = (xs: number[], f: (x: number) => string) => `${f(mean(xs))} ± ${f(sd(xs)).replace(/^\+/, '')}`;

const day = (tick: number) => Math.floor(tick / TICKS_PER_DAY) + 1;
/** The Long Dry's weather comes in the season and on the land of the challenge, any other in a new village of the sandbox. */
const playedIn = (longDry: boolean): WorldOptions => (longDry ? { startSeason: 'summer', land: 'part' } : {});

/** Alive, and not born during the run: the reports ask how the people a world began with fare. */
const counts = (v: Villager) => v.alive && !v.parents;
const alive = survivors;
/** Everyone in a new world, to look back on after a run: the buried leave World.villagers. */
const settlers = (w: World): readonly Villager[] => [...w.villagers];

// ── 1. Controlled test: equal access to both foods ─────────────────────────

interface Window {
  harmful: number;
  total: number;
}
interface ControlledRun {
  early: Window;
  late: Window;
}

function controlled(seed: string, policy: ChoicePolicy, options: WorldOptions = {}): ControlledRun {
  const world = createWorld(seed, { policy, building: false, ...options });
  setUpEqualAccess(world);
  const hardy = hardyColour(world);
  const run: ControlledRun = { early: { harmful: 0, total: 0 }, late: { harmful: 0, total: 0 } };
  runDays(world, CONTROLLED_DAYS, (c) => {
    if (!c.valid.includes('amber') || !c.valid.includes('violet')) return;
    const d = day(c.tick);
    const w = d <= EARLY_LAST_DAY ? run.early : d >= LATE_FIRST_DAY ? run.late : null;
    if (!w) return;
    w.total += 1;
    if (c.action === hardy) w.harmful += 1;
  });
  return run;
}

// ── 2. Village survival, default world, no interventions ───────────────────

/** Learning runs as played, per weather and seed: each villager's traits and whether it survived (section 5). */
type TraitOutcome = { traits: Traits; alive: boolean };
const traitOutcomes: Record<'normal' | 'longDry', TraitOutcome[][]> = { normal: [], longDry: [] };

function survival(
  seed: string,
  policy: ChoicePolicy,
  longDry: boolean,
  socialLearning = true,
  learner: Learner = 'network',
): number {
  const world = createWorld(seed, { policy, socialLearning, learner, ...playedIn(longDry) });
  const people = settlers(world);
  runDays(world, 30, undefined, longDry ? LONG_DRY_WEATHER : {});
  if (policy === 'learning' && socialLearning && learner === 'network')
    traitOutcomes[longDry ? 'longDry' : 'normal'].push(people.map((v) => ({ traits: v.traits, alive: v.alive })));
  return alive(world);
}

// ── 3. Controlled drought test: nourishing bushes bare ─────────────────────

interface DroughtRun {
  alive: number;
  /** Per band and action ('hardy' | 'gone' | 'explore'): the values villagers had for it when choosing during the test. */
  values: Record<string, number[]>;
  /** Choices made while only the hardy berry was left, by band and action. Gone: a bush of the other berry, which bears no more. */
  choices: Record<string, number>;
  /** The same by days since the other berry was gone (DROUGHT_WINDOWS), all choices and those for a gone bush. */
  windows: { gone: number; total: number }[];
}

const DROUGHT_WINDOWS = [
  [1, 5],
  [6, 10],
  [11, DROUGHT_TEST_DAYS],
] as const;

function droughtTest(seed: string, options: WorldOptions = {}): DroughtRun {
  const world = createWorld(seed, { building: false, ...options });
  setUpEqualAccess(world);
  const hardy = hardyColour(world);
  runDays(world, DROUGHT_LEARN_DAYS);
  removeNourishing(world);
  const nourishing = hardy === 'amber' ? 'violet' : 'amber';
  const choices: Record<string, number> = {};
  const values: Record<string, number[]> = {};
  const windows = DROUGHT_WINDOWS.map(() => ({ gone: 0, total: 0 }));
  runDays(world, DROUGHT_TEST_DAYS, (c) => {
    if (c.valid.length < 2) return; // forced search: no choice
    const key = `${c.band}/${c.action === hardy ? 'hardy' : c.action === nourishing ? 'gone' : c.action}`;
    choices[key] = (choices[key] ?? 0) + 1;
    (values[`${c.band}/hardy`] ??= []).push(c.values[hardy]);
    if (c.valid.includes(nourishing)) (values[`${c.band}/gone`] ??= []).push(c.values[nourishing]);
    (values[`${c.band}/explore`] ??= []).push(c.values.explore);
    const d = day(c.tick) - DROUGHT_LEARN_DAYS;
    const w = windows[DROUGHT_WINDOWS.findIndex(([a, b]) => d >= a && d <= b)];
    if (!w) return;
    w.total += 1;
    if (c.action === nourishing) w.gone += 1;
  });
  return { alive: alive(world), values, choices, windows };
}

// ── 4. What learning from neighbours adds: the game vs the same without it ──

/** Day windows for learning speed. */
const SPEED_WINDOWS = [
  [1, 5],
  [6, 10],
  [11, 20],
  [21, 30],
] as const;

/** Harmful-choice counts per window in the controlled test, with or without social learning, or without telling each other. */
function learningSpeed(seed: string, socialLearning: boolean, talk = true): Window[] {
  const world = createWorld(seed, { policy: 'learning', socialLearning, talk, building: false });
  setUpEqualAccess(world);
  const hardy = hardyColour(world);
  const windows = SPEED_WINDOWS.map(() => ({ harmful: 0, total: 0 }));
  let seen = 0;
  const people = settlers(world);
  runDays(world, CONTROLLED_DAYS, (c) => {
    if (!c.valid.includes('amber') || !c.valid.includes('violet')) return;
    const d = day(c.tick);
    const w = windows[SPEED_WINDOWS.findIndex(([a, b]) => d >= a && d <= b)];
    if (!w) return;
    w.total += 1;
    if (c.action === hardy) w.harmful += 1;
  });
  for (const v of people) seen += v.learning.seen.low[hardy] + v.learning.seen.high[hardy];
  if (talk) socialSeen.set(`${seed}/${socialLearning}`, seen);
  return windows;
}
const socialSeen = new Map<string, number>();

// ── 7. What the granary adds ───────────────────────────────────────────────

/** A drought the player starts later in the sandbox: normal weather for 15 days, then drought to the end. */
const LATE_DROUGHT_DAY = 16;
const GRANARY_WEATHERS = {
  normal: { label: 'Normal weather', schedule: {}, droughtDay: null },
  longDry: { label: "The Long Dry's weather (drought days 6–24)", schedule: LONG_DRY_WEATHER, droughtDay: 6 },
  lateDrought: {
    label: `Drought from day ${LATE_DROUGHT_DAY}`,
    schedule: {
      [LATE_DROUGHT_DAY]: (w: World) => applyCommand(w, { type: 'setWeather', weather: 'drought' }),
    } as Record<number, (w: World) => void>,
    droughtDay: LATE_DROUGHT_DAY,
  },
} as const;
type GranaryWeather = keyof typeof GRANARY_WEATHERS;
interface GranaryRun {
  alive: number;
  builtDay: number | null;
  stored: number;
  eaten: number;
  /** Grain in the granary when the drought began. */
  atDrought: number | null;
}

function granaryRun(seed: string, key: GranaryWeather, building: boolean): GranaryRun {
  const { schedule, droughtDay } = GRANARY_WEATHERS[key];
  const world = createWorld(seed, { building, ...playedIn(key === 'longDry') });
  let atDrought: number | null = null;
  const withNote: Record<number, (w: World) => void> = { ...schedule };
  if (droughtDay !== null) {
    const start = withNote[droughtDay];
    withNote[droughtDay] = (w) => {
      atDrought = w.patches[w.villages[0]!.granary.patchId]?.portions ?? 0;
      start?.(w);
    };
  }
  runDays(world, 30, undefined, withNote);
  return {
    alive: alive(world),
    builtDay:
      world.villages[0]!.granary.builtTick === null ? null : world.villages[0]!.granary.builtTick / TICKS_PER_DAY,
    stored: world.villages[0]!.granary.stored,
    eaten: world.villages[0]!.granary.eaten,
    atDrought,
  };
}

// Section 8: what to do, learned from facts and a plan, against random activities and fixed rules.
const POLICIES: ActivityPolicy[] = ['learning', 'random', 'rules'];
interface ActivityRun {
  alive: number;
  deaths: Record<DeathCause, number>;
  cottages: number;
  firstCottageDay: number | null;
  granaryDay: number | null;
  /** Living villagers' ticks during storms: outside, and all. */
  stormOutside: number;
  stormTicks: number;
  storms: number;
  /** Learned storm harm per day by place, averaged over living villagers who learned it (learning runs). */
  stormHarm: Partial<Record<Place, number>>;
}
function activityRun(seed: string, policy: ActivityPolicy): ActivityRun {
  const world = createWorld(seed, { activityPolicy: policy });
  let stormOutside = 0;
  let stormTicks = 0;
  let firstCottage: number | null = null;
  while (world.tick < CONTROLLED_DAYS * TICKS_PER_DAY) {
    step(world);
    if (firstCottage === null && world.villages[0]!.plots.some((p) => p.built))
      firstCottage = world.tick / TICKS_PER_DAY;
    if (world.sky.kind !== 'storm') continue;
    for (const v of world.villagers) {
      if (!counts(v)) continue;
      stormTicks += 1;
      if (placeOf(world, v) === 'outside') stormOutside += 1;
    }
  }
  const deaths: Record<DeathCause, number> = { starvation: 0, sickness: 0, cold: 0, 'old age': 0 };
  for (const d of everyDeath(world)) deaths[d.cause] += 1;
  const stormHarm: Partial<Record<Place, number>> = {};
  for (const place of PLACES) {
    const learned = world.villagers.filter((v) => v.alive && v.mind.beliefs.harm.storm[place].count > 0);
    if (learned.length) stormHarm[place] = mean(learned.map((v) => v.mind.beliefs.harm.storm[place].mean));
  }
  return {
    alive: alive(world),
    deaths,
    cottages: world.villages[0]!.plots.filter((p) => p.built).length,
    firstCottageDay: firstCottage,
    granaryDay:
      world.villages[0]!.granary.builtTick === null ? null : world.villages[0]!.granary.builtTick / TICKS_PER_DAY,
    stormOutside,
    stormTicks,
    storms: world.sky.storms,
    stormHarm,
  };
}
// Section 9: open work and hidden talents.
const JOB_UNITS: Record<Job, string> = {
  building: 'loads of wood and firewood',
  farming: 'loads of grain',
  healing: 'doses that helped',
  foraging: 'scouting trips',
};
/** For one villager and job: its talent, how often it did the job (loads, doses that helped, scouting trips), and what it believes a trip of its own brings (null: it hasn't found out). */
type JobRecord = [talent: number, done: number, belief: number | null];
type TalentWork = Record<Job, JobRecord[]>;
function talentWork(people: readonly Villager[]): TalentWork {
  return Object.fromEntries(
    JOBS.map((job) => [
      job,
      people.map((v): JobRecord => {
        const own = v.mind.beliefs.brings[job];
        const done = job === 'foraging' ? own.count : v.skills[job].loads;
        if (job !== 'building') return [v.talents[job], done, own.count > 0 ? own.mean : null];
        // Logs and pieces of firewood, each as a share of a usual load.
        const fire = v.mind.beliefs.firewood.brings;
        const trips = own.count + fire.count;
        const loads = (own.count * own.mean) / WOOD_LOAD + (fire.count * fire.mean) / FIREWOOD_LOAD;
        return [v.talents[job], done, trips > 0 ? loads / trips : null];
      }),
    ]),
  ) as TalentWork;
}
/** Main work: at least this many days of such work in the second half of a year, and at least half of it one kind. */
const MAIN_WORK_DAYS = 5;
/** Of the living: how many have a main work, for how many it is what they have most talent for, and how many are among the most talented third for it. */
interface MainWork {
  people: number;
  main: number;
  best: number;
  upper: number;
}
function mainWork(world: World, before: readonly Villager['timeSpent'][]): MainWork {
  const m: MainWork = { people: 0, main: 0, best: 0, upper: 0 };
  for (const v of world.villagers) {
    if (!counts(v)) continue;
    m.people += 1;
    const time = JOBS.map((job) => JOB_WORK[job].reduce((n, a) => n + v.timeSpent[a] - (before[v.id]?.[a] ?? 0), 0));
    const total = time.reduce((a, b) => a + b, 0);
    const most = Math.max(...time);
    if (total < MAIN_WORK_DAYS * TICKS_PER_DAY || most * 2 < total) continue;
    const talent = v.talents[JOBS[time.indexOf(most)]!];
    m.main += 1;
    if (talent === Math.max(...JOBS.map((j) => v.talents[j]))) m.best += 1;
    if (talent >= TALENT_MAX - (TALENT_MAX - TALENT_MIN) / 3) m.upper += 1;
  }
  return m;
}
interface RoleRun {
  alive: number;
  cottages: number;
  granary: boolean;
  stored: number;
  /** Villager-ticks: alive, ill, and ill while its activity was resting; illnesses begun, and those from the cold. */
  lived: number;
  ill: number;
  illResting: number;
  illnesses: number;
  fromCold: number;
  doses: number;
  deaths: number;
  /** Share of life spent on each job. */
  time: Record<Job, number>;
  work: TalentWork;
}
function roleRun(seed: string, options: WorldOptions): RoleRun {
  const world = createWorld(seed, options);
  const people = settlers(world);
  const t = { lived: 0, ill: 0, illResting: 0, illnesses: 0, fromCold: 0 };
  const wasIll = new Set<number>();
  while (world.tick < CONTROLLED_DAYS * TICKS_PER_DAY) {
    step(world);
    for (const v of world.villagers) {
      if (!counts(v)) continue;
      t.lived += 1;
      if (!v.sick) {
        wasIll.delete(v.id);
        continue;
      }
      t.ill += 1;
      if (v.mind.current === 'rest') t.illResting += 1;
      if (wasIll.has(v.id)) continue;
      wasIll.add(v.id);
      t.illnesses += 1;
      if (v.sick.cause === 'cold') t.fromCold += 1;
    }
  }
  const lived = people.reduce((n, v) => n + ACTIVITIES.reduce((m, a) => m + v.timeSpent[a], 0), 0);
  const time = Object.fromEntries(
    JOBS.map((job) => [
      job,
      people.reduce((n, v) => n + JOB_WORK[job].reduce((m, a) => m + v.timeSpent[a], 0), 0) / lived,
    ]),
  ) as Record<Job, number>;
  return {
    alive: alive(world),
    cottages: world.villages[0]!.plots.filter((p) => p.built).length,
    granary: world.villages[0]!.granary.built,
    stored: world.villages[0]!.granary.stored,
    ...t,
    doses: dosesOf(world),
    deaths: everyDeath(world).filter((d) => d.cause === 'sickness').length,
    time,
    work: talentWork(people),
  };
}
const ROLE_VARIANTS = [
  ['played', 'Open work, hidden talents (as played)', {}],
  ['unlearned', 'They never learn what their own work brings', { results: false }],
  ['alone', 'Nobody counts on others for the work it leaves', { leaving: false }],
  ['told', 'They know their talents from the start', { told: ['talents'] }],
  ['same', 'Everyone is as good as the next at everything', { sameTalents: true }],
  ['divided', 'Work divided by traits, as until engine 29', { dividedWork: true }],
  ['silent', 'Nobody passes on news of food', { news: false }],
  ['untreated', 'Nobody treats the sick', { healing: false }],
  ['unpractised', 'No skill from practice', { skills: false }],
] as const;
type RoleVariant = (typeof ROLE_VARIANTS)[number][0];
// Sections 11 to 16: a year of seasons, against a year that stays in the middle of summer, one without a campfire, one where villagers are told the facts of life, and one where they tell each other nothing.
type FactTopic = Exclude<Topic, 'berries'>;
const FACT_TOPICS = TOPICS.filter((t): t is FactTopic => t !== 'berries');
const KNOWING_DAYS = [10, 30, 60] as const;
/** Knows anything of a topic; of herbs, which one heals. */
const knowsOf = (world: World, v: Villager, t: FactTopic) =>
  t === 'herbs' ? knowsHerb(world, v) : factsOn(v.mind.beliefs, t).some((f) => f.count > 0);
const knowsHerb = (world: World, v: Villager) => v.mind.beliefs.herbRelief[world.herbs.heals].count > 0;
const dosesOf = (world: World) => HERBS.reduce((n, h) => n + world.herbs.doses[h], 0);
interface YearRun {
  /** At the end of each season. */
  alive: number[];
  grain: number[];
  deaths: Record<DeathCause, number>[];
  /** Over the year: cottages built, firewood brought, days of bad weather and how many of them the fire burned. */
  cottages: number;
  firewood: number;
  badDays: number;
  litDays: number;
  /** Times the fire was lit. */
  lit: number;
  /** Doses of herbs given, and days from death to grave for everyone buried. */
  doses: number;
  waits: number[];
  /** Share of the living who knew anything about each topic, on each of KNOWING_DAYS. */
  knowing: Record<FactTopic, number>[];
  work: TalentWork;
  main: MainWork;
  /** Work left to others over the year: how often, and how often others had done it within LONG_HORIZON_DAYS. */
  left: Record<Job, { times: number; done: number }>;
  /** At the end: people going by something found out by someone who has died, and times anyone told anyone anything. */
  outlived: number;
  told: number;
}
function yearRun(seed: string, { endlessSummer = false, ...options }: WorldOptions & { endlessSummer?: boolean } = {}) {
  const world = createWorld(seed, options);
  const run: YearRun = {
    alive: [],
    grain: [],
    deaths: [],
    cottages: 0,
    firewood: 0,
    badDays: 0,
    litDays: 0,
    lit: 0,
    doses: 0,
    waits: [],
    knowing: [],
    work: {} as TalentWork,
    main: { people: 0, main: 0, best: 0, upper: 0 },
    left: {} as YearRun['left'],
    outlived: 0,
    told: 0,
  };
  const people = settlers(world);
  let midYear: Villager['timeSpent'][] = [];
  while (run.alive.length < SEASONS.length) {
    const start = world.tick;
    if (run.alive.length === SEASONS.length / 2) midYear = people.map((v) => ({ ...v.timeSpent }));
    while (world.tick < start + SEASON_DAYS * TICKS_PER_DAY) {
      if (endlessSummer)
        (world as { firstYearDay: number }).firstYearDay =
          firstDayOf('summer') + SEASON_DAYS / 2 + YEAR_DAYS - world.tick / TICKS_PER_DAY;
      const burned = world.villages[0]!.campfire.burning;
      step(world);
      if (world.villages[0]!.campfire.burning && !burned) run.lit += 1;
      if (KNOWING_DAYS.some((d) => world.tick === d * TICKS_PER_DAY)) {
        const living = world.villagers.filter(counts);
        const share = (t: FactTopic) => living.filter((v) => knowsOf(world, v, t)).length / living.length;
        run.knowing.push(Object.fromEntries(FACT_TOPICS.map((t) => [t, share(t)])) as Record<FactTopic, number>);
      }
      if (world.sky.kind !== 'cold' && world.sky.kind !== 'storm') continue;
      run.badDays += 1 / TICKS_PER_DAY;
      if (world.villages[0]!.campfire.burning) run.litDays += 1 / TICKS_PER_DAY;
    }
    const deaths: Record<DeathCause, number> = { starvation: 0, sickness: 0, cold: 0, 'old age': 0 };
    for (const d of everyDeath(world)) if (d.tick >= start) deaths[d.cause] += 1;
    run.alive.push(alive(world));
    run.grain.push(world.patches[world.villages[0]!.granary.patchId]?.portions ?? 0);
    run.deaths.push(deaths);
  }
  run.cottages = world.villages[0]!.plots.filter((p) => p.built).length;
  run.firewood = world.villages[0]!.campfire.brought;
  run.doses = dosesOf(world);
  run.waits = everyDeath(world).flatMap((d) => (d.grave ? [(d.grave.tick - d.tick) / TICKS_PER_DAY] : []));
  const foundOutByTheDead = (v: Villager) =>
    FACT_TOPICS.some((t) => factsOn(v.mind.beliefs, t).some((f) => f.told && !people[f.told.from]?.alive));
  run.outlived = world.villagers.filter((v) => counts(v) && foundOutByTheDead(v)).length;
  run.told = people.reduce((n, v) => n + v.mind.factsTold, 0);
  run.work = talentWork(people);
  run.main = mainWork(world, midYear);
  const sumLeft = (job: Job, key: 'times' | 'done') => people.reduce((n, v) => n + v.mind.left[job][key], 0);
  run.left = Object.fromEntries(
    JOBS.map((job) => [job, { times: sumLeft(job, 'times'), done: sumLeft(job, 'done') }]),
  ) as YearRun['left'];
  return run;
}
// Section 15: weighing hunger against illness, portion by portion, against eating until sated.
interface WeighingRun {
  alive: number;
  deaths: Record<DeathCause, number>;
  /** Times someone's illness became serious. */
  serious: number;
  /** Meals of the harmful berry and portions eaten in them, by how hungry the villager was when it chose to go. */
  meals: Record<HungerBand, { meals: number; portions: number }>;
}
function weighingRun(seed: string, longDry: boolean, weighing: boolean): WeighingRun {
  const world = createWorld(seed, { weighing, ...playedIn(longDry) });
  const hardy = hardyColour(world);
  const run: WeighingRun = {
    alive: 0,
    deaths: { starvation: 0, sickness: 0, cold: 0, 'old age': 0 },
    serious: 0,
    meals: { low: { meals: 0, portions: 0 }, high: { meals: 0, portions: 0 } },
  };
  const wasSerious = new Set<number>();
  const counted = new Map<number, LearningUpdate>();
  for (let t = 0; t < 30 * TICKS_PER_DAY; t++) {
    if (longDry && t % TICKS_PER_DAY === 0) LONG_DRY_WEATHER[day(t)]?.(world);
    step(world);
    for (const v of world.villagers) {
      if (v.alive && isSerious(v)) {
        if (!wasSerious.has(v.id)) run.serious += 1;
        wasSerious.add(v.id);
      } else wasSerious.delete(v.id);
      const u = v.learning.updates.at(-1);
      if (!u || counted.get(v.id) === u) continue;
      counted.set(v.id, u);
      if (u.action !== hardy || u.portions === 0) continue;
      run.meals[u.band].meals += 1;
      run.meals[u.band].portions += u.portions;
    }
  }
  run.alive = alive(world);
  for (const d of everyDeath(world)) run.deaths[d.cause] += 1;
  return run;
}

// Section 16: finding out which herb heals, against being told and against nobody telling anybody anything.
const HERB_VARIANTS = [
  ['played', 'Finding out (as played)', {}],
  ['told', 'Told which herb heals', { told: ['herbs'] }],
  ['quiet', 'Finding out, nobody tells anybody', { talk: false }],
] as const;
type HerbVariant = (typeof HERB_VARIANTS)[number][0];
const HERB_DAYS = [5, 10, 20, 30] as const;
interface HerbRun {
  alive: number;
  sickness: number;
  /** Doses given, those that did nothing, and those given before the first that helped. */
  doses: number;
  useless: number;
  before: number;
  /** Days until the first dose, and until the first that helped (null: never). */
  first: number | null;
  found: number | null;
  /** Share of the living who knew which herb heals, on each of HERB_DAYS. */
  know: number[];
}
function herbRun(seed: string, longDry: boolean, options: WorldOptions): HerbRun {
  const world = createWorld(seed, { ...options, ...playedIn(longDry) });
  const run: HerbRun = { alive: 0, sickness: 0, doses: 0, useless: 0, before: 0, first: null, found: null, know: [] };
  for (let t = 0; t < 30 * TICKS_PER_DAY; t++) {
    if (longDry && t % TICKS_PER_DAY === 0) LONG_DRY_WEATHER[day(t)]?.(world);
    step(world);
    if (run.first === null && dosesOf(world) > 0) run.first = world.tick / TICKS_PER_DAY;
    if (!world.herbs.found) run.before = dosesOf(world);
    if (HERB_DAYS.some((d) => world.tick === d * TICKS_PER_DAY)) {
      const living = world.villagers.filter(counts);
      run.know.push(living.filter((v) => knowsHerb(world, v)).length / Math.max(1, living.length));
    }
  }
  run.alive = alive(world);
  run.sickness = everyDeath(world).filter((d) => d.cause === 'sickness').length;
  run.doses = dosesOf(world);
  run.useless = run.doses - world.herbs.doses[world.herbs.heals];
  run.found = world.herbs.found && world.herbs.found.tick / TICKS_PER_DAY;
  return run;
}
const herbRunsOf = (seed: string, longDry: boolean) =>
  Object.fromEntries(HERB_VARIANTS.map(([k, , o]) => [k, herbRun(seed, longDry, o)])) as Record<HerbVariant, HerbRun>;

// Section 17: learning which bush to walk to, against always the nearest one and an empty one again after a day.
/** Trips to a bush that ended, and how: the chance expected in fifths, how many trips, and how many ended with food. */
type TripsByChance = { trips: number; expected: number; ate: number }[];
interface BushRun {
  alive: number;
  starved: number;
  /** By berry: the harmful one, and the good one. */
  trips: Record<'good' | 'harmful', TripsByChance>;
}
const CHANCE_BANDS = 5;
function bushRun(seed: string, longDry: boolean, options: WorldOptions = {}): BushRun {
  const world = createWorld(seed, { ...options, ...playedIn(longDry) });
  const hardy = hardyColour(world);
  const bands = () => Array.from({ length: CHANCE_BANDS }, () => ({ trips: 0, expected: 0, ate: 0 }));
  const run: BushRun = { alive: 0, starved: 0, trips: { good: bands(), harmful: bands() } };
  followTrips(
    world,
    30 * TICKS_PER_DAY,
    (b) => {
      const row =
        run.trips[b.food === hardy ? 'harmful' : 'good'][
          Math.min(CHANCE_BANDS - 1, Math.floor(b.chance * CHANCE_BANDS))
        ]!;
      row.trips += 1;
      row.expected += b.chance;
      if (b.ate) row.ate += 1;
    },
    longDry ? LONG_DRY_WEATHER : {},
  );
  run.alive = alive(world);
  run.starved = everyDeath(world).filter((d) => d.cause === 'starvation').length;
  return run;
}

// ── Run ─────────────────────────────────────────────────────────────────────

/** Every simulated run of one seed. */
function runSeed(seed: string) {
  const survivalRuns = {
    seed,
    normal: { learning: survival(seed, 'learning', false), random: survival(seed, 'random', false) },
    longDry: { learning: survival(seed, 'learning', true), random: survival(seed, 'random', true) },
  };
  const droughtRuns = { seed, ...droughtTest(seed) };
  const granary = (key: GranaryWeather) => ({
    without: granaryRun(seed, key, false),
    with: granaryRun(seed, key, true),
  });
  const bushRuns = { normal: bushRun(seed, false), longDry: bushRun(seed, true) };
  return {
    controlledRuns: { seed, learning: controlled(seed, 'learning'), random: controlled(seed, 'random') },
    survivalRuns,
    droughtRuns,
    tableRuns: {
      seed,
      controlled: controlled(seed, 'learning', { learner: 'table' }),
      normal: survival(seed, 'learning', false, true, 'table'),
      longDry: survival(seed, 'learning', true, true, 'table'),
    },
    socialRuns: {
      seed,
      speed: { alone: learningSpeed(seed, false), social: learningSpeed(seed, true) },
      normal: { alone: survival(seed, 'learning', false, false), social: survivalRuns.normal.learning },
      longDry: { alone: survival(seed, 'learning', true, false), social: survivalRuns.longDry.learning },
      drought: { alone: droughtTest(seed, { socialLearning: false }), social: droughtRuns },
    },
    granaryRuns: { seed, normal: granary('normal'), longDry: granary('longDry'), lateDrought: granary('lateDrought') },
    roleRuns: {
      seed,
      ...(Object.fromEntries(ROLE_VARIANTS.map(([k, , o]) => [k, roleRun(seed, o)])) as Record<RoleVariant, RoleRun>),
    },
    yearRuns: {
      seed,
      seasons: yearRun(seed),
      summer: yearRun(seed, { endlessSummer: true }),
      noFire: yearRun(seed, { fire: false }),
      told: yearRun(seed, { told: FACTS_OF_LIFE }),
      quiet: yearRun(seed, { talk: false }),
      unweighed: yearRun(seed, { weighing: false }),
      nearest: yearRun(seed, { judging: false }),
      byItself: yearRun(seed, { aftermath: false }),
      toldHerbs: yearRun(seed, { told: ['herbs'] }),
      unlearned: yearRun(seed, { results: false }),
      alone: yearRun(seed, { leaving: false }),
      toldTalents: yearRun(seed, { told: ['talents'] }),
      divided: yearRun(seed, { dividedWork: true }),
    },
    weighingRuns: {
      seed,
      normal: { with: weighingRun(seed, false, true), without: weighingRun(seed, false, false) },
      longDry: { with: weighingRun(seed, true, true), without: weighingRun(seed, true, false) },
    },
    herbRuns: { seed, normal: herbRunsOf(seed, false), longDry: herbRunsOf(seed, true) },
    bushRuns: {
      seed,
      normal: { with: bushRuns.normal, without: bushRun(seed, false, { judging: false }) },
      longDry: { with: bushRuns.longDry, without: bushRun(seed, true, { judging: false }) },
    },
    aftermathRuns: {
      seed,
      controlled: controlled(seed, 'learning', { aftermath: false }),
      drought: droughtTest(seed, { aftermath: false }),
      normal: bushRun(seed, false, { aftermath: false }),
      longDry: bushRun(seed, true, { aftermath: false }),
    },
    quietRuns: learningSpeed(seed, true, false),
    activityRuns: {
      seed,
      ...(Object.fromEntries(POLICIES.map((p) => [p, activityRun(seed, p)])) as Record<ActivityPolicy, ActivityRun>),
    },
    traitOutcomes: { normal: traitOutcomes.normal[0]!, longDry: traitOutcomes.longDry[0]! },
    mealsSeen: socialSeen.get(`${seed}/true`) ?? 0,
  };
}

const started = Date.now();
const runs = await perSeed(SEEDS, runSeed);
const controlledRuns = runs.map((r) => r.controlledRuns);
const survivalRuns = runs.map((r) => r.survivalRuns);
const droughtRuns = runs.map((r) => r.droughtRuns);
const tableRuns = runs.map((r) => r.tableRuns);
const socialRuns = runs.map((r) => r.socialRuns);
const granaryRuns = runs.map((r) => r.granaryRuns);
const roleRuns = runs.map((r) => r.roleRuns);
const yearRuns = runs.map((r) => r.yearRuns);
const quietRuns = runs.map((r) => r.quietRuns);
const weighingRuns = runs.map((r) => r.weighingRuns);
const herbRuns = runs.map((r) => r.herbRuns);
const bushRuns = runs.map((r) => r.bushRuns);
const aftermathRuns = runs.map((r) => r.aftermathRuns);
const activityRuns = runs.map((r) => r.activityRuns);
const seconds = ((Date.now() - started) / 1000).toFixed(0);

// ── Report ──────────────────────────────────────────────────────────────────

const rate = (w: Window) => (w.total ? w.harmful / w.total : NaN);
const lines: string[] = [];
const out = (s = '') => lines.push(s);

out('# Learning comparison');
out();
out(
  `Generated by \`npm run compare\` (engine version ${ENGINE_VERSION}, ${SEEDS.length} seeds \`${SEEDS[0]}\` … \`${SEEDS.at(-1)}\`). Deterministic: rerunning gives the same numbers. Do not edit by hand.`,
);
out();
out(
  `Settings: each villager learns with its own neural network (${SENSES.length} senses, ${HIDDEN_UNITS} hidden ReLU units, one value per option), one gradient step per lesson at rate ${NETWORK_LEARNING_RATE} for its own meals and ${NETWORK_SOCIAL_LEARNING_RATE} for neighbours' meals, times its intelligence; random tries ${pct(RANDOM_TRY_CHANCE)}; a search gives up after ${SEARCH_TICKS / TICKS_PER_DAY} day. "Less hungry" and "very hungry" split choices at hunger ${HIGH_HUNGER} for reporting. Learning and random villagers follow identical needs rules; only the choice of what to forage for differs. "±" is the standard deviation across seeds. Sections 1, 3 and 4 run with building off, so only berries are on offer. Section 6 compares the network with the value table it replaced; section 7 measures what the granary adds.`,
);

// 1
const learnEarly = controlledRuns.map((r) => rate(r.learning.early));
const learnLate = controlledRuns.map((r) => rate(r.learning.late));
const randEarly = controlledRuns.map((r) => rate(r.random.early));
const randLate = controlledRuns.map((r) => rate(r.random.late));
const pooled = (pick: (r: (typeof controlledRuns)[number]) => Window) => {
  const ws = controlledRuns.map(pick);
  const h = ws.reduce((s, w) => s + w.harmful, 0);
  const t = ws.reduce((s, w) => s + w.total, 0);
  return { rate: h / t, total: t };
};
const lateDiff = controlledRuns.map((_, i) => (learnLate[i] ?? 0) - (randLate[i] ?? 0));
const againstBaseline = controlledRuns.filter((_, i) => (learnLate[i] ?? 0) >= (randLate[i] ?? 0));
const notFalling = controlledRuns.filter((_, i) => (learnLate[i] ?? 0) >= (learnEarly[i] ?? 0));

out();
out('## 1. Harmful choices with equal access to both foods');
out();
out(
  `Every berry patch holds ${CONTROLLED_CAPACITY} portions and every villager knows the four nearest sites of each colour, so both foods stay available. ${CONTROLLED_DAYS} days, normal weather. A harmful choice is choosing the hardy berry. Only choices where both colours were valid count. Early = days 1–${EARLY_LAST_DAY}, late = days ${LATE_FIRST_DAY}–${CONTROLLED_DAYS}.`,
);
out();
out('| | Early harmful rate | Late harmful rate | Choices counted (early / late) |');
out('|---|---|---|---|');
for (const [label, early, late, pe, pl] of [
  ['Learning', learnEarly, learnLate, pooled((r) => r.learning.early), pooled((r) => r.learning.late)],
  ['Random choice', randEarly, randLate, pooled((r) => r.random.early), pooled((r) => r.random.late)],
] as const) {
  out(
    `| ${label} | ${meanSd([...early], pct)} (pooled ${pct(pe.rate)}) | ${meanSd([...late], pct)} (pooled ${pct(pl.rate)}) | ${pe.total} / ${pl.total} |`,
  );
}
out();
out(
  `Late rate, learning minus random, per seed: ${meanSd(lateDiff, (x) => num(x * 100, 1))} percentage points. Learning was lower on ${SEEDS.length - againstBaseline.length} of ${SEEDS.length} seeds; its own rate fell from early to late on ${SEEDS.length - notFalling.length} of ${SEEDS.length}.`,
);
out();
out(
  againstBaseline.length || notFalling.length
    ? `**Seeds against the pattern:** ${[...new Set([...againstBaseline, ...notFalling].map((r) => `\`${r.seed}\``))].join(', ')}.`
    : '**Seeds against the pattern:** none.',
);
out();
out('<details><summary>Every seed</summary>');
out();
out('| Seed | Learning early | Learning late | Random early | Random late |');
out('|---|---|---|---|---|');
for (const r of controlledRuns) {
  const cell = (w: Window) => `${pct(rate(w))} (${w.harmful}/${w.total})`;
  out(
    `| ${r.seed} | ${cell(r.learning.early)} | ${cell(r.learning.late)} | ${cell(r.random.early)} | ${cell(r.random.late)} |`,
  );
}
out();
out('</details>');

// 2
out();
out('## 2. Survival in the village');
out();
out(
  'The default world for each seed (normal food, villagers knowing only sites near home), 50 villagers, 30 days, no player interventions. "The Long Dry weather" is drought from day 6 through day 24 with no food drops or rain bursts.',
);
out();
out(
  '| Weather | Learning survivors | Random survivors | Learning minus random | Seeds learning did better / same / worse |',
);
out('|---|---|---|---|---|');
for (const [label, key] of [
  ['Normal', 'normal'],
  ['The Long Dry weather', 'longDry'],
] as const) {
  const l = survivalRuns.map((r) => r[key].learning);
  const rnd = survivalRuns.map((r) => r[key].random);
  const d = l.map((x, i) => x - (rnd[i] ?? 0));
  out(
    `| ${label} | ${meanSd(l, (x) => x.toFixed(1))} | ${meanSd(rnd, (x) => x.toFixed(1))} | ${meanSd(d, (x) => num(x, 1))} | ${d.filter((x) => x > 0).length} / ${d.filter((x) => x === 0).length} / ${d.filter((x) => x < 0).length} |`,
  );
}
out();
out('<details><summary>Every seed</summary>');
out();
out('| Seed | Normal: learning | Normal: random | Long Dry: learning | Long Dry: random |');
out('|---|---|---|---|---|');
for (const r of survivalRuns)
  out(`| ${r.seed} | ${r.normal.learning} | ${r.normal.random} | ${r.longDry.learning} | ${r.longDry.random} |`);
out();
out('</details>');

// 3
out();
out('## 3. Drought test: only the hardy berry left');
out();
out(
  `Learning villagers with equal access learn for ${DROUGHT_LEARN_DAYS} days, then every bush of the nourishing berry stands bare for ${DROUGHT_TEST_DAYS} days, leaving the hardy berry (plentiful) and exploring, which can find nothing new. Nobody tells villagers that those bushes stay bare: they can walk there and see for themselves. (Until engine version 32 this test took the bushes away, and villagers knew at once.) Values are the ones villagers' networks gave each option at the moment of every choice during the test (n = choices).`,
);
out();
const allValues = (key: string) => droughtRuns.flatMap((r) => r.values[key] ?? []);
/** The share of all choices in the drought test, in a hunger band, that were for this. */
const droughtShareOf = (runs: DroughtRun[], action: 'hardy' | 'gone' | 'explore', band: 'low' | 'high') => {
  const inBand = (r: DroughtRun) => Object.entries(r.choices).filter(([key]) => key.startsWith(`${band}/`));
  const total = runs.reduce((t, r) => t + inBand(r).reduce((s, [, n]) => s + n, 0), 0);
  return runs.reduce((t, r) => t + (r.choices[`${band}/${action}`] ?? 0), 0) / Math.max(1, total);
};
/** By days since the other berry was gone: the share of all choices for one of its bushes. */
const goneShares = (runs: DroughtRun[]) =>
  DROUGHT_WINDOWS.map(([from, to], i) => {
    const total = runs.reduce((t, r) => t + (r.windows[i]?.total ?? 0), 0);
    return { from, to, gone: runs.reduce((t, r) => t + (r.windows[i]?.gone ?? 0), 0) / Math.max(1, total) };
  });
const droughtWindows = goneShares(droughtRuns);
out(
  '| Hunger band | Value: hardy berry | Value: a bush that bears no more | Value: explore | Choices | Hardy / a bush that bears no more / explore |',
);
out('|---|---|---|---|---|---|');
for (const band of ['low', 'high'] as const) {
  const value = (action: string) => {
    const x = allValues(`${band}/${action}`);
    return x.length ? `${num(mean(x))} ± ${sd(x).toFixed(2)} (n = ${x.length})` : 'no data';
  };
  const shares = (['hardy', 'gone', 'explore'] as const).map((a) => pct(droughtShareOf(droughtRuns, a, band)));
  out(
    `| ${band === 'low' ? `Low (below ${HIGH_HUNGER})` : `High (${HIGH_HUNGER}+)`} | ${value('hardy')} | ${value('gone')} | ${value('explore')} | ${allValues(`${band}/explore`).length} | ${shares.join(' / ')} |`,
  );
}
out();
out(
  `They find out: ${droughtWindows.map((w) => `${pct(w.gone)} of all choices were for a bush that bears no more on days ${w.from}–${w.to}`).join(', ')}.`,
);
const droughtAlive = droughtRuns.map((r) => r.alive);
out();
out(
  `Survivors at the end of the drought test: ${meanSd(droughtAlive, (x) => x.toFixed(1))} of 50 (lowest ${Math.min(...droughtAlive)}).`,
);
out();
// 4
out('## 4. What learning from neighbours adds');
out();
out(
  `Part of how villagers learn, in the sandbox and The Long Dry. When a villager eats berries, awake villagers within ${SOCIAL_NOTICE_RADIUS} cells train their own network on the eater's situation and measured reward for that berry, at rate ${NETWORK_SOCIAL_LEARNING_RATE} (own meals: ${NETWORK_LEARNING_RATE}). Good meals and illness are both noticed. They also tell each other what a berry is worth (section 14). "With neighbours" is the game as played and the learning column of sections 1–3; "without" switches both off for this comparison only. Same seeds and rules otherwise.`,
);
out();
out('### Learning speed: harmful choices with equal access to both foods');
out();
out('| Days | Without neighbours | With neighbours (as played) | Choices counted (without / with) |');
out('|---|---|---|---|');
const windowRate = (side: 'alone' | 'social', k: number) => {
  const ws = socialRuns.map((r) => r.speed[side][k]!);
  const h = ws.reduce((t, w) => t + w.harmful, 0);
  const n = ws.reduce((t, w) => t + w.total, 0);
  return { pooled: h / n, n, perSeed: ws.map(rate) };
};
SPEED_WINDOWS.forEach(([a, b], k) => {
  const alone = windowRate('alone', k);
  const social = windowRate('social', k);
  out(
    `| ${a}–${b} | ${pct(alone.pooled)} (${meanSd(alone.perSeed, pct)}) | ${pct(social.pooled)} (${meanSd(social.perSeed, pct)}) | ${alone.n} / ${social.n} |`,
  );
});
const firstAlone = socialRuns.map((r) => rate(r.speed.alone[0]!));
const firstSocial = socialRuns.map((r) => rate(r.speed.social[0]!));
const firstDiff = firstSocial.map((x, i) => x - (firstAlone[i] ?? 0));
const socialSlower = socialRuns.filter((_, i) => (firstDiff[i] ?? 0) >= 0);
out();
out(
  `Pooled rates, with the per-seed mean ± standard deviation in brackets. Days 1–5, with neighbours minus without, per seed: ${meanSd(firstDiff, (x) => num(x * 100, 1))} percentage points; lower with neighbours on ${SEEDS.length - socialSlower.length} of ${SEEDS.length} seeds. Hardy-berry meals seen per run (times a villager saw a neighbour eat the hardy berry): ${meanSd(
    runs.map((r) => r.mealsSeen),
    (x) => x.toFixed(0),
  )}.`,
);
out();
out(
  `**Seeds against the pattern:** ${socialSlower.length ? socialSlower.map((r) => `\`${r.seed}\``).join(', ') + ' (days 1–5 not lower with neighbours)' : 'none'}.`,
);
out();
out('### Survival and the drought test');
out();
out(
  '| Measure | Without neighbours | With neighbours (as played) | With minus without | Seeds better / same / worse with neighbours |',
);
out('|---|---|---|---|---|');
for (const [label, key] of [
  ['Survivors, normal weather, 30 days', 'normal'],
  ["Survivors, The Long Dry's weather, 30 days", 'longDry'],
] as const) {
  const a = socialRuns.map((r) => r[key].alone);
  const b = socialRuns.map((r) => r[key].social);
  const d = b.map((x, i) => x - (a[i] ?? 0));
  out(
    `| ${label} | ${meanSd(a, (x) => x.toFixed(1))} | ${meanSd(b, (x) => x.toFixed(1))} | ${meanSd(d, (x) => num(x, 1))} | ${d.filter((x) => x > 0).length} / ${d.filter((x) => x === 0).length} / ${d.filter((x) => x < 0).length} |`,
  );
}
const hardyShareOf = (runs: DroughtRun[], band: 'low' | 'high') => droughtShareOf(runs, 'hardy', band);
const droughtAloneRuns = socialRuns.map((r) => r.drought.alone);
const droughtSocialRuns = socialRuns.map((r) => r.drought.social);
for (const band of ['low', 'high'] as const) {
  out(
    `| Drought test: hardy berry chosen, hunger ${band === 'low' ? `below ${HIGH_HUNGER}` : `${HIGH_HUNGER}+`} | ${pct(hardyShareOf(droughtAloneRuns, band))} | ${pct(hardyShareOf(droughtSocialRuns, band))} | ${num((hardyShareOf(droughtSocialRuns, band) - hardyShareOf(droughtAloneRuns, band)) * 100, 1)} points | – |`,
  );
}
{
  const a = droughtAloneRuns.map((r) => r.alive);
  const b = droughtSocialRuns.map((r) => r.alive);
  const d = b.map((x, i) => x - (a[i] ?? 0));
  out(
    `| Drought test: survivors | ${meanSd(a, (x) => x.toFixed(1))} | ${meanSd(b, (x) => x.toFixed(1))} | ${meanSd(d, (x) => num(x, 1))} | ${d.filter((x) => x > 0).length} / ${d.filter((x) => x === 0).length} / ${d.filter((x) => x < 0).length} |`,
  );
}
out();
out('<details><summary>Every seed</summary>');
out();
out(
  '| Seed | Harmful days 1–5: without neighbours | with | Normal survivors: without | with | Long Dry survivors: without | with |',
);
out('|---|---|---|---|---|---|---|');
for (const r of socialRuns) {
  const w = (x: Window) => `${pct(rate(x))} (${x.harmful}/${x.total})`;
  out(
    `| ${r.seed} | ${w(r.speed.alone[0]!)} | ${w(r.speed.social[0]!)} | ${r.normal.alone} | ${r.normal.social} | ${r.longDry.alone} | ${r.longDry.social} |`,
  );
}
out();
out('</details>');
out();
// ── 5. Traits ───────────────────────────────────────────────────────────────

const third = (GENERATED_TRAIT_MAX - GENERATED_TRAIT_MIN) / 3;
const lowTop = GENERATED_TRAIT_MIN + third;
const highFrom = GENERATED_TRAIT_MAX - third;
const f2 = (x: number) => x.toFixed(2);
const share = (xs: TraitOutcome[]) => xs.filter((x) => x.alive).length / Math.max(1, xs.length);
const traitRows = (key: 'normal' | 'longDry') =>
  TRAIT_KEYS.map((trait) => {
    const low = (xs: TraitOutcome[]) => xs.filter((x) => x.traits[trait] < lowTop);
    const high = (xs: TraitOutcome[]) => xs.filter((x) => x.traits[trait] >= highFrom);
    const mid = (xs: TraitOutcome[]) => xs.filter((x) => x.traits[trait] >= lowTop && x.traits[trait] < highFrom);
    const all = runs.flatMap((r) => r.traitOutcomes[key]);
    const bySeed = runs.map(({ traitOutcomes: { [key]: xs } }) => share(high(xs)) - share(low(xs)));
    return {
      trait,
      low: { share: share(low(all)), n: low(all).length },
      mid: { share: share(mid(all)), n: mid(all).length },
      high: { share: share(high(all)), n: high(all).length },
      better: bySeed.filter((x) => x > 0).length,
      same: bySeed.filter((x) => x === 0).length,
      worse: bySeed.filter((x) => x < 0).length,
    };
  });
const traitTable = { normal: traitRows('normal'), longDry: traitRows('longDry') };

out('## 5. How traits change survival');
out();
out(
  `Every generated villager has each trait drawn evenly between ${GENERATED_TRAIT_MIN} and ${GENERATED_TRAIT_MAX} (1 is the norm). Curiosity scales how far a search goes, stamina divides the energy cost of walking and standing, sociability scales how far away a neighbour's meal is noticed, restfulness scales how strongly tiredness pulls a villager to rest, strength sets how fast it cuts and reaps and how much it carries, and intelligence scales how fast its food network learns and how much what it sees counts. Villagers from the learning runs of section 2 (the game as played), pooled across seeds and split into thirds of each trait: low below ${f2(lowTop)}, high from ${f2(highFrom)}. Traits are drawn independently, so each comparison mixes the others evenly.`,
);
for (const [key, title] of [
  ['normal', 'Normal weather'],
  ['longDry', "The Long Dry's weather"],
] as const) {
  out();
  out(`### ${title}`);
  out();
  out(
    '| Trait | Survived: low third | middle | high third | High minus low | Seeds where high did better / same / worse |',
  );
  out('|---|---|---|---|---|---|');
  for (const r of traitTable[key]) {
    const cell = (x: { share: number; n: number }) => `${pct(x.share)} (n = ${x.n})`;
    out(
      `| ${r.trait} | ${cell(r.low)} | ${cell(r.mid)} | ${cell(r.high)} | ${num((r.high.share - r.low.share) * 100, 1)} points | ${r.better} / ${r.same} / ${r.worse} |`,
    );
  }
}
out();
out(
  'A third holds about 17 villagers per seed, so a few points either way is within chance; the per-seed count shows how consistent a difference is.',
);
out();
// ── 6. The network against the value table it replaced ─────────────────────

const tableLate = tableRuns.map((r) => rate(r.controlled.late));
const tablePooled = (pick: (r: (typeof tableRuns)[number]) => Window) => {
  const ws = tableRuns.map(pick);
  return ws.reduce((t, w) => t + w.harmful, 0) / ws.reduce((t, w) => t + w.total, 0);
};
const versusTable = (key: 'normal' | 'longDry') => {
  const net = survivalRuns.map((r) => r[key].learning);
  const table = tableRuns.map((r) => r[key]);
  const d = net.map((x, i) => x - (table[i] ?? 0));
  return { net, table, d };
};
out('## 6. The network against the value table it replaced');
out();
out(
  `Until engine version 11 each villager learned a table of six values: one per option for hunger below ${HIGH_HUNGER} and ${HIGH_HUNGER}+, updated by value ← value + ${LEARNING_RATE} × (reward − value), ${SOCIAL_LEARNING_RATE} for neighbours' meals. Same seeds, rules, rewards and random tries; only the learner differs. "Network" is the game as played (sections 1–2).`,
);
out();
out(
  '| Measure | Value table | Network (as played) | Network minus table | Seeds better / same / worse with the network |',
);
out('|---|---|---|---|---|');
{
  const netLate = learnLate;
  const d = netLate.map((x, i) => x - (tableLate[i] ?? 0));
  out(
    `| Harmful choices, equal access, days ${LATE_FIRST_DAY}–${CONTROLLED_DAYS} | ${pct(tablePooled((r) => r.controlled.late))} | ${pct(pooled((r) => r.learning.late).rate)} | ${meanSd(d, (x) => num(x * 100, 1))} points | ${d.filter((x) => x < 0).length} / ${d.filter((x) => x === 0).length} / ${d.filter((x) => x > 0).length} |`,
  );
  out(
    `| Harmful choices, equal access, days 1–${EARLY_LAST_DAY} | ${pct(tablePooled((r) => r.controlled.early))} | ${pct(pooled((r) => r.learning.early).rate)} | – | – |`,
  );
}
for (const [label, key] of [
  ['Survivors, normal weather', 'normal'],
  ["Survivors, The Long Dry's weather", 'longDry'],
] as const) {
  const { net, table, d } = versusTable(key);
  out(
    `| ${label} | ${meanSd(table, (x) => x.toFixed(1))} | ${meanSd(net, (x) => x.toFixed(1))} | ${meanSd(d, (x) => num(x, 1))} | ${d.filter((x) => x > 0).length} / ${d.filter((x) => x === 0).length} / ${d.filter((x) => x < 0).length} |`,
  );
}
out();
out('<details><summary>Every seed</summary>');
out();
out('| Seed | Late harmful: table | network | Normal: table | network | Long Dry: table | network |');
out('|---|---|---|---|---|---|---|');
tableRuns.forEach((r, i) => {
  const s = survivalRuns[i]!;
  out(
    `| ${r.seed} | ${pct(rate(r.controlled.late))} | ${pct(learnLate[i] ?? NaN)} | ${r.normal} | ${s.normal.learning} | ${r.longDry} | ${s.longDry.learning} |`,
  );
});
out();
out('</details>');
out();
// 7
const granaryCompare = (key: GranaryWeather) => {
  const without = granaryRuns.map((r) => r[key].without.alive);
  const withIt = granaryRuns.map((r) => r[key].with.alive);
  const d = withIt.map((x, i) => x - (without[i] ?? 0));
  const runs = granaryRuns.map((r) => r[key].with);
  const built = runs.flatMap((r) => (r.builtDay === null ? [] : [r.builtDay]));
  const atDrought = runs.flatMap((r) => (r.atDrought === null ? [] : [r.atDrought]));
  return { without, withIt, d, runs, built, atDrought };
};
out('## 7. What the granary adds');
out();
out(
  `The same game with villagers building nothing (no wood cut, no granary, no cottages, no grain harvested) against the game as played. ${GRANARY_WOOD} logs build the granary; it holds ${GRANARY_CAPACITY} grain; the fields ripen ${FIELD_GRAIN_PER_DAY} grain a day each up to ${FIELD_CAPACITY}, none in a drought; anyone may eat there, and each weighs whether to. 30 days, no interventions. "Drought from day ${LATE_DROUGHT_DAY}" is a drought started later in the sandbox and never ended.`,
);
out();
out(
  '| Weather | Survivors without building | Survivors with the granary | Difference | Seeds better / same / worse | Built on day | Grain held when the drought began | Grain stored / eaten (per run) |',
);
out('|---|---|---|---|---|---|---|---|');
for (const key of Object.keys(GRANARY_WEATHERS) as GranaryWeather[]) {
  const g = granaryCompare(key);
  out(
    `| ${GRANARY_WEATHERS[key].label} | ${meanSd(g.without, (x) => x.toFixed(1))} | ${meanSd(g.withIt, (x) => x.toFixed(1))} | ${meanSd(g.d, (x) => num(x, 1))} | ${g.d.filter((x) => x > 0).length} / ${g.d.filter((x) => x === 0).length} / ${g.d.filter((x) => x < 0).length} | ${g.built.length ? `${mean(g.built).toFixed(1)} (${g.built.length} of ${SEEDS.length} built)` : 'never'} | ${g.atDrought.length ? mean(g.atDrought).toFixed(1) : '–'} | ${mean(g.runs.map((r) => r.stored)).toFixed(0)} / ${mean(g.runs.map((r) => r.eaten)).toFixed(0)} |`,
  );
}
out();
out('<details><summary>Every seed</summary>');
out();
out('| Seed | Normal: without | with | Long Dry: without | with | Late drought: without | with |');
out('|---|---|---|---|---|---|---|');
for (const r of granaryRuns)
  out(
    `| ${r.seed} | ${r.normal.without.alive} | ${r.normal.with.alive} | ${r.longDry.without.alive} | ${r.longDry.with.alive} | ${r.lateDrought.without.alive} | ${r.lateDrought.with.alive} |`,
  );
out();
out('</details>');
out();
out('## 8. What to do: learned facts and a plan');
out();
out(
  `Every activity (eat, rest, get out of the weather, wander, go and see someone, build a cottage or the granary, harvest, scout, heal the sick, gather firewood, light the campfire, mend the tent, bury the dead) as the game plays it, against two headless baselines on the same seeds: **random** picks uniformly among the possible activities whenever it is free, and **rules** uses fixed utility scores (food = hunger, rest from tiredness, ${SHELTER_UTILITY} for getting out of any bad weather, ${WORK_UTILITY} for work in a fixed order). Learners start knowing nothing about food, weather or work: they learn what things cost from what happens to them and to neighbours they see, and plan with those facts a day ahead, trying something new or at random only when an activity is done (mid-trip they weigh only what is left of it) (${LONG_HORIZON_DAYS} days for mending and grain, ${BUILDING_HORIZON_DAYS} for a cottage). Instincts (hunger ${INSTINCT_HUNGER}+, energy ${INSTINCT_ENERGY} or less) apply to all three. 30 days, normal weather with cold spells and storms, no interventions. The food choice is learned in all three.`,
);
out();
out(
  '| Activities | Survivors | Starved | Sickness | Cold | Cottages built | First cottage (day) | Granary built (day) | Outside during storms |',
);
out('|---|---|---|---|---|---|---|---|---|');
for (const policy of POLICIES) {
  const runs = activityRuns.map((r) => r[policy]);
  const total = (k: DeathCause) => runs.reduce((a, r) => a + r.deaths[k], 0);
  const first = runs.flatMap((r) => (r.firstCottageDay === null ? [] : [r.firstCottageDay]));
  const granary = runs.flatMap((r) => (r.granaryDay === null ? [] : [r.granaryDay]));
  const outside =
    runs.reduce((a, r) => a + r.stormOutside, 0) /
    Math.max(
      1,
      runs.reduce((a, r) => a + r.stormTicks, 0),
    );
  const label = policy === 'learning' ? 'Learned (as played)' : policy === 'random' ? 'Random' : 'Fixed rules';
  out(
    `| ${label} | ${meanSd(
      runs.map((r) => r.alive),
      (x) => x.toFixed(1),
    )} | ${total('starvation')} | ${total('sickness')} | ${total('cold')} | ${mean(runs.map((r) => r.cottages)).toFixed(1)} | ${first.length ? `${mean(first).toFixed(1)} (${first.length} of ${SEEDS.length})` : 'never'} | ${granary.length ? `${mean(granary).toFixed(1)} (${granary.length} of ${SEEDS.length})` : 'never'} | ${pct(outside)} |`,
  );
}
const versus = (other: ActivityPolicy) => activityRuns.map((r) => r.learning.alive - r[other].alive);
for (const other of ['random', 'rules'] as const) {
  const d = versus(other);
  out();
  out(
    `Learned minus ${other === 'random' ? 'random' : 'fixed rules'}, survivors per seed: ${meanSd(d, (x) => num(x, 1))}; learned did better on ${d.filter((x) => x > 0).length}, the same on ${d.filter((x) => x === 0).length}, worse on ${d.filter((x) => x < 0).length} of ${SEEDS.length}.`,
  );
}
out();
const harmRow = PLACES.map((place) => {
  const xs = activityRuns.flatMap((r) =>
    r.learning.stormHarm[place] === undefined ? [] : [r.learning.stormHarm[place]],
  );
  return xs.length ? `${mean(xs).toFixed(1)} (${xs.length} seeds)` : 'not learned';
});
out(
  'What learners believed a day of storm costs, at day 30 (health per day, mean over living villagers who had learned it):',
);
out();
out('| Outside | Whole tent | Torn tent | Cottage |');
out('|---|---|---|---|');
out(`| ${harmRow.join(' | ')} |`);
out();
out('<details><summary>Every seed</summary>');
out();
out('| Seed | Storms | Learned: survivors / cottages | Random | Rules |');
out('|---|---|---|---|---|');
for (const r of activityRuns)
  out(
    `| ${r.seed} | ${r.learning.storms} | ${r.learning.alive} / ${r.learning.cottages} | ${r.random.alive} / ${r.random.cottages} | ${r.rules.alive} / ${r.rules.cottages} |`,
  );
out();
out('</details>');
out();
out('## 9. Work and talents');
out();
out(
  `Anyone may bring wood for buildings and the campfire, harvest, treat the sick or scout for food, and everyone passes on fresher news of the bushes neighbours know. Each villager has a hidden talent for each of these jobs, from ${TALENT_MIN} to ${TALENT_MAX} times the usual result: how fast it cuts, gathers or reaps and how much it carries, how much a dose of its herbs takes away, how far off it spots food on a scouting trip. The seed draws them, apart from the traits. Nobody is told: a villager expects of a first trip what it has seen neighbours bring, or else what its strength lets it carry, and from then on what its own trips brought. It also learns how soon others do work it left, and counts for a job only what its own work adds to that. When to do what is its own plan. A load delivered closes ${pct(SKILL_RATE)} of the way left to a full skill, times intelligence, and a full skill makes it ${1 + SKILL_BONUS} times as good. The other rows each change one thing for this comparison only. Normal weather, no interventions.`,
);
out();
out(
  '| 30 days | Survivors | As played minus this, per seed | Seeds as played did better / same / worse | Cottages built | Granary built | Grain stored |',
);
out('|---|---|---|---|---|---|---|');
const against = (d: number[]) =>
  `${meanSd(d, (x) => num(x, 1))} | ${d.filter((x) => x > 0).length} / ${d.filter((x) => x === 0).length} / ${d.filter((x) => x < 0).length}`;
for (const [key, label] of ROLE_VARIANTS) {
  const runs = roleRuns.map((r) => r[key]);
  const d = roleRuns.map((r) => r.played.alive - r[key].alive);
  out(
    `| ${label} | ${meanSd(
      runs.map((r) => r.alive),
      (x) => x.toFixed(1),
    )} | ${key === 'played' ? '– | –' : against(d)} | ${mean(runs.map((r) => r.cottages)).toFixed(1)} | ${runs.filter((r) => r.granary).length} of ${SEEDS.length} | ${mean(runs.map((r) => r.stored)).toFixed(0)} |`,
  );
}
/** Alive at the end of a year. */
const yearAlive = (key: 'seasons' | 'unlearned' | 'alone' | 'toldTalents' | 'divided') =>
  yearRuns.map((r) => r[key].alive.at(-1) ?? 0);
const WORK_YEARS = [
  ['seasons', 'Open work, hidden talents (as played)'],
  ['unlearned', 'They never learn what their own work brings'],
  ['alone', 'Nobody counts on others for the work it leaves'],
  ['toldTalents', 'They know their talents from the start'],
  ['divided', 'Work divided by traits, as until engine 29'],
] as const;
out();
out(
  '| A year | Survivors | As played minus this, per seed | Seeds as played did better / same / worse | Cottages built |',
);
out('|---|---|---|---|---|');
for (const [key, label] of WORK_YEARS)
  out(
    `| ${label} | ${meanSd(yearAlive(key), (x) => x.toFixed(1))} | ${key === 'seasons' ? '– | –' : against(yearAlive(key).map((x, i) => yearAlive('seasons')[i]! - x))} | ${mean(yearRuns.map((r) => r[key].cottages)).toFixed(1)} |`,
  );
/** How much of a job the third with the most talent for it did (a third would be chance), and how closely what villagers believe of their own trips follows their talent. */
function byTalent(runs: TalentWork[], job: Job): { done: number; best: number; knowing: number; follows: number } {
  const all = runs.flatMap((w) => w[job]);
  const done = all.reduce((n, [, d]) => n + d, 0);
  const third = [...all].sort((a, b) => b[0] - a[0]).slice(0, Math.round(all.length / 3));
  const known = all.flatMap(([talent, , belief]) => (belief === null ? [] : [[talent, belief] as const]));
  const [mt, mb] = [mean(known.map((k) => k[0])), mean(known.map((k) => k[1]))];
  const cov = mean(known.map(([a, b]) => (a - mt) * (b - mb)));
  const sdOf = (i: 0 | 1, m: number) => Math.sqrt(mean(known.map((k) => (k[i] - m) * (k[i] - m))));
  return {
    done: done / runs.length,
    best: third.reduce((n, [, d]) => n + d, 0) / done,
    knowing: known.length / all.length,
    follows: cov / (sdOf(0, mt) * sdOf(1, mb)),
  };
}
out();
out(
  'Who does the work, as played (pooled). "By the most talented third" is the share done by the third of all villagers with the most talent for it: a third would be chance. "Follows" is the correlation between a villager\'s talent and what it believes a trip of its own brings; 1 would be perfect.',
);
out();
out(
  '| Job | Time spent on it, 30 days | Done per world, 30 days / a year | By the most talented third, 30 days / a year | The same, if they know their talents | Have found out what theirs brings | Follows, 30 days / a year |',
);
out('|---|---|---|---|---|---|---|');
for (const job of JOBS) {
  const [month, year] = [
    byTalent(
      roleRuns.map((r) => r.played.work),
      job,
    ),
    byTalent(
      yearRuns.map((r) => r.seasons.work),
      job,
    ),
  ];
  const [monthTold, yearTold] = [
    byTalent(
      roleRuns.map((r) => r.told.work),
      job,
    ),
    byTalent(
      yearRuns.map((r) => r.toldTalents.work),
      job,
    ),
  ];
  out(
    `| ${job} | ${pct(mean(roleRuns.map((r) => r.played.time[job])))} | ${month.done.toFixed(0)} / ${year.done.toFixed(0)} ${JOB_UNITS[job]} | ${pct(month.best)} / ${pct(year.best)} | ${pct(monthTold.best)} / ${pct(yearTold.best)} | ${pct(month.knowing)} / ${pct(year.knowing)} | ${month.follows.toFixed(2)} / ${year.follows.toFixed(2)} |`,
  );
}
out();
const MAIN_YEARS = [
  ['seasons', 'As played'],
  ['unlearned', 'They never learn what their own work brings'],
  ['toldTalents', 'They know their talents from the start'],
] as const;
const mainShare = (key: (typeof MAIN_YEARS)[number][0], part: 'main' | 'best' | 'upper') => {
  const sum = (p: keyof MainWork) => yearRuns.reduce((n, r) => n + r[key].main[p], 0);
  return part === 'main' ? sum('main') / sum('people') : sum(part) / sum('main');
};
out(
  `Whether villagers end up in work that suits them. Main work is what someone alive at the end of the year spent at least half of its working time on in the second half, if it worked at least ${MAIN_WORK_DAYS} days. By chance it would be what they have most talent for in a quarter of them, and a third would be among the most talented third for it.`,
);
out();
out(
  '| A year | Have a main work | It is what they have most talent for | They are among the most talented third for it |',
);
out('|---|---|---|---|');
for (const [key, label] of MAIN_YEARS)
  out(
    `| ${label} | ${pct(mainShare(key, 'main'))} | ${pct(mainShare(key, 'best'))} | ${pct(mainShare(key, 'upper'))} |`,
  );
out();
out(
  `What became of work villagers left to others over the year. It counts as done once nothing of it is left to do within ${LONG_HORIZON_DAYS} days: the ill neighbour treated, the building finished, the fields bare or the granary full, or a neighbour's news of food its scouting had found. With this, ${mean(yearRuns.map((r) => r.seasons.doses)).toFixed(0)} doses of herbs were given a world; where nobody counts on others, ${mean(yearRuns.map((r) => r.alone.doses)).toFixed(0)}.`,
);
out();
out('| Job | Left to others, per villager | Others did it |');
out('|---|---|---|');
for (const job of JOBS) {
  const sum = (key: 'times' | 'done') => yearRuns.reduce((n, r) => n + r.seasons.left[job][key], 0);
  const people = yearRuns.reduce((n, r) => n + r.seasons.work[job].length, 0);
  out(`| ${job} | ${(sum('times') / people).toFixed(1)} times | ${pct(sum('done') / sum('times'))} |`);
}
out();
out('## 10. Sickness');
out();
out(
  `A portion of the hardy berry makes a villager ill ${pct(HARDY_SICKNESS_CHANCE)} of the time (${ILLNESS_PER_PORTION} points of 100), and so does cooling below warmth ${ILLNESS_WARMTH} (${ILLNESS_PER_CHILL} points). At 100 points an illness costs ${ILLNESS_HEALTH_PER_DAY} health a day, less in proportion below, and no health comes back until it is over. A mild one falls ${ILLNESS_RECOVERY_PER_DAY} points a day, ${ILLNESS_REST_RECOVERY_PER_DAY} while resting. From ${SERIOUS_ILLNESS} points it is serious: it doesn't fall, stays as it is while resting and rises ${SERIOUS_ILLNESS_WORSENS_PER_DAY} a day otherwise. A dose of the herb that heals takes about ${HERB_CURE} points away at once, more or less by the talent and practice of whoever gives it; the others do nothing (section 16). The same runs as section 9: as played, against a village where nobody treats the sick.`,
);
out();
out(
  '| Village | Survivors | Died of sickness (all seeds) | Illnesses per run | From the cold | Share of life spent ill | Resting while ill | Doses of herbs per run |',
);
out('|---|---|---|---|---|---|---|---|');
for (const [key, label] of [
  ['played', 'The sick are treated (as played)'],
  ['untreated', 'Nobody treats them'],
] as const) {
  const runs = roleRuns.map((r) => r[key]);
  const sum = (f: (r: RoleRun) => number) => runs.reduce((n, r) => n + f(r), 0);
  out(
    `| ${label} | ${meanSd(
      runs.map((r) => r.alive),
      (x) => x.toFixed(1),
    )} | ${sum((r) => r.deaths)} | ${mean(runs.map((r) => r.illnesses)).toFixed(0)} | ${pct(sum((r) => r.fromCold) / sum((r) => r.illnesses))} | ${pct(sum((r) => r.ill) / sum((r) => r.lived))} | ${pct(sum((r) => r.illResting) / sum((r) => r.ill))} | ${mean(runs.map((r) => r.doses)).toFixed(0)} |`,
  );
}
const healed = roleRuns.map((r) => r.played.alive - r.untreated.alive);
out();
out(
  `Survivors with the sick treated minus without, per seed: ${meanSd(healed, (x) => num(x, 1))}; better on ${healed.filter((x) => x > 0).length}, the same on ${healed.filter((x) => x === 0).length}, worse on ${healed.filter((x) => x < 0).length} of ${SEEDS.length}.`,
);
out();
out('## 11. A year of seasons');
out();
out(
  `Seasons last ${SEASON_DAYS} days, starting in spring; villagers are not told which it is or what comes next. Food grows at a share of summer's rate (${SEASONS.map((s) => `${s}: berries ${pct(SEASON_RULES[s].berries)}, grain ${pct(SEASON_RULES[s].grain)}`).join('; ')}); in winter cold spells last ${SEASON_RULES.winter.coldDays.join('–')} days instead of one, and on clear days anyone outside cools to warmth ${SEASON_RULES.winter.clearWarmth} and warms up only at home or by the fire. ${YEAR_DAYS} days as played, against the same worlds kept in the middle of summer. Children born during the year don't count, here or in the other sections, so the numbers can only fall. The other sections run ${CONTROLLED_DAYS} days: in spring, or in summer where the weather is The Long Dry's.`,
);
out();
out(
  '| End of | Alive, with seasons | Alive, always summer | Died that season: starvation / sickness / cold / old age (per run) | Always summer | Grain in the granary |',
);
out('|---|---|---|---|---|---|');
SEASONS.forEach((season, i) => {
  const at = (key: 'seasons' | 'summer') =>
    meanSd(
      yearRuns.map((r) => r[key].alive[i] ?? 0),
      (x) => x.toFixed(1),
    );
  const died = (key: 'seasons' | 'summer') =>
    DEATH_CAUSES.map((c) => mean(yearRuns.map((r) => r[key].deaths[i]?.[c] ?? 0)).toFixed(1)).join(' / ');
  out(
    `| ${season} (day ${(i + 1) * SEASON_DAYS}) | ${at('seasons')} | ${at('summer')} | ${died('seasons')} | ${died('summer')} | ${mean(yearRuns.map((r) => r.seasons.grain[i] ?? 0)).toFixed(1)} |`,
  );
});
out();
out('<details><summary>Every seed: alive at the end of each season</summary>');
out();
out(`| Seed | With seasons (${SEASONS.join(' / ')}) | Always summer |`);
out('|---|---|---|');
for (const r of yearRuns) out(`| ${r.seed} | ${r.seasons.alive.join(' / ')} | ${r.summer.alive.join(' / ')} |`);
out();
out('</details>');
out();
out('## 12. The campfire');
out();
out(
  `One fire beside the plaza, fed from a pile of up to ${FIRE_WOOD_CAPACITY} pieces of firewood that anyone can fetch. It never lights itself (until engine version 34 it did, in cold spells and storms and while anyone near it was chilled): once a villager has lit it, it burns for a day, ${FIRE_WOOD_PER_DAY} pieces, and keeps everyone within ${FIRE_RADIUS} cells warm, in the open or in a tent. Villagers learn what a piece of wood and lighting the fire are worth from what bad weather cost with the fire burning and without it. The same year of seasons as section 11, against the same worlds without a campfire.`,
);
out();
out('| End of | Alive, with the campfire | Alive, without | Difference, per seed | Seeds better / same / worse |');
out('|---|---|---|---|---|');
const fireDiffs = (i: number) => yearRuns.map((r) => (r.seasons.alive[i] ?? 0) - (r.noFire.alive[i] ?? 0));
SEASONS.forEach((season, i) => {
  const d = fireDiffs(i);
  const n = (f: (x: number) => boolean) => d.filter(f).length;
  const at = (key: 'seasons' | 'noFire') =>
    meanSd(
      yearRuns.map((r) => r[key].alive[i] ?? 0),
      (x) => x.toFixed(1),
    );
  out(
    `| ${season} (day ${(i + 1) * SEASON_DAYS}) | ${at('seasons')} | ${at('noFire')} | ${mean(d) >= 0 ? '+' : '−'}${Math.abs(mean(d)).toFixed(1)} ± ${sd(d).toFixed(1)} | ${n((x) => x > 0)} / ${n((x) => x === 0)} / ${n((x) => x < 0)} |`,
  );
});
out();
const fireMean = (key: 'seasons' | 'noFire', f: (r: YearRun) => number) =>
  mean(yearRuns.map((r) => f(r[key]))).toFixed(1);
const yearDeaths = (key: 'seasons' | 'noFire') =>
  DEATH_CAUSES.map((c) => fireMean(key, (r) => r.deaths.reduce((t, d) => t + d[c], 0))).join(' / ');
out('| Over the year, per run | With the campfire | Without |');
out('|---|---|---|');
out(`| Died of starvation / sickness / cold / old age | ${yearDeaths('seasons')} | ${yearDeaths('noFire')} |`);
out(`| Cottages built | ${fireMean('seasons', (r) => r.cottages)} | ${fireMean('noFire', (r) => r.cottages)} |`);
out(`| Pieces of firewood brought | ${fireMean('seasons', (r) => r.firewood)} | – |`);
out(`| Times someone lit the fire | ${fireMean('seasons', (r) => r.lit)} | – |`);
out(
  `| Days of cold or storm the fire burned | ${fireMean('seasons', (r) => r.litDays)} of ${fireMean('seasons', (r) => r.badDays)} | – |`,
);
out();
out(`<details><summary>Every seed: alive at the end of each season, with / without the campfire</summary>`);
out();
out(`| Seed | With (${SEASONS.join(' / ')}) | Without |`);
out('|---|---|---|');
for (const r of yearRuns) out(`| ${r.seed} | ${r.seasons.alive.join(' / ')} | ${r.noFire.alive.join(' / ')} |`);
out();
out('</details>');
out();
out('## 13. Finding out the facts of life');
out();
out(
  'Until engine version 25 villagers were simply told some things: at what hunger starving begins and what it costs, how filling grain is, which herb heals and how much (since engine version 29; until then every herb did), how much wood the campfire burns, how long clouds, storms and cold spells last, that running out of energy costs a day, and that a neighbour deserves a grave. Now they find out: by starving or seeing a neighbour starve to death, eating, giving or taking herbs, watching the sky and the fire, and collapsing. Nothing replaces the wish to bury: burying is worth what it spares the village, once they have learned what an unburied body does. An untried meal, portion of grain or dose of herbs is hoped to work. The same worlds over a year, as played and with all of it told, as before (and each villager told its talents as well, section 9):',
);
out();
out('| End of | Alive, finding out (as played) | Alive, told | Difference, per seed | Seeds better / same / worse |');
out('|---|---|---|---|---|');
const toldDiffs = (i: number) => yearRuns.map((r) => (r.seasons.alive[i] ?? 0) - (r.told.alive[i] ?? 0));
SEASONS.forEach((season, i) => {
  const d = toldDiffs(i);
  const n = (f: (x: number) => boolean) => d.filter(f).length;
  const at = (key: 'seasons' | 'told') =>
    meanSd(
      yearRuns.map((r) => r[key].alive[i] ?? 0),
      (x) => x.toFixed(1),
    );
  out(
    `| ${season} (day ${(i + 1) * SEASON_DAYS}) | ${at('seasons')} | ${at('told')} | ${mean(d) >= 0 ? '+' : '−'}${Math.abs(mean(d)).toFixed(1)} ± ${sd(d).toFixed(1)} | ${n((x) => x > 0)} / ${n((x) => x === 0)} / ${n((x) => x < 0)} |`,
  );
});
out();
const toldMean = (key: 'seasons' | 'told', f: (r: YearRun) => number) =>
  mean(yearRuns.map((r) => f(r[key]))).toFixed(1);
const medianWait = (key: 'seasons' | 'told') => {
  const waits = yearRuns.flatMap((r) => r[key].waits).sort((a, b) => a - b);
  return (waits[Math.floor(waits.length / 2)] ?? 0).toFixed(1);
};
const causes = (key: 'seasons' | 'told') =>
  DEATH_CAUSES.map((c) => toldMean(key, (r) => r.deaths.reduce((t, d) => t + d[c], 0))).join(' / ');
out('| Over the year, per run | Finding out | Told |');
out('|---|---|---|');
out(`| Died of starvation / sickness / cold / old age | ${causes('seasons')} | ${causes('told')} |`);
out(`| Doses of herbs given | ${toldMean('seasons', (r) => r.doses)} | ${toldMean('told', (r) => r.doses)} |`);
out(
  `| Buried / median days until the grave | ${toldMean('seasons', (r) => r.waits.length)} / ${medianWait('seasons')} | ${toldMean('told', (r) => r.waits.length)} / ${medianWait('told')} |`,
);
out();
out('<details><summary>Every seed: alive at the end of each season, finding out / told</summary>');
out();
out(`| Seed | Finding out (${SEASONS.join(' / ')}) | Told |`);
out('|---|---|---|');
for (const r of yearRuns) out(`| ${r.seed} | ${r.seasons.alive.join(' / ')} | ${r.told.alive.join(' / ')} |`);
out();
out('</details>');
out();
out('## 14. Telling each other what they learned');
out();
out(
  `${TICKS_PER_DAY / TALK_INTERVAL_TICKS} times a day an awake villager tells whoever is in earshot (${SOCIAL_NOTICE_RADIUS} cells × its sociability) about the topic that is news to the most of them. A fact only heard counts ${TOLD_WEIGHT} of one lived through, times intelligence, and is passed on; of two stories the one with ${LISTEN_TO_EXPERIENCE}× the experience behind it wins. About a berry, the listener's network takes one step toward what the teller's expects, if the teller has learned from ${LISTEN_TO_EXPERIENCE}× as many meals of it. The same worlds as played and with nobody telling anybody anything:`,
);
out();
out(`| Knows something of it | ${KNOWING_DAYS.map((d) => `day ${d}, telling / not`).join(' | ')} |`);
out(`|---|${KNOWING_DAYS.map(() => '---|').join('')}`);
const knowing = (key: 'seasons' | 'quiet', t: FactTopic, i: number) =>
  mean(yearRuns.map((r) => r[key].knowing[i]?.[t] ?? 0));
const TOPIC_LABELS: Record<FactTopic, string> = {
  starving: 'What starving costs',
  collapse: 'What running out of energy costs',
  illness: 'What an illness costs',
  herbs: 'Which herb heals',
  bodies: 'What an unburied body does',
  catching: 'What the company of the ill brings',
  storms: 'What storms do',
  coldSpells: 'What cold spells do',
  campfire: 'How fast the campfire burns',
  grain: 'How filling grain is',
  land: 'What it is like in other parts of the land',
  planting: 'What fields and bushes that people make bring',
};
for (const t of FACT_TOPICS)
  out(
    `| ${TOPIC_LABELS[t]} | ${KNOWING_DAYS.map((_, i) => `${pct(knowing('seasons', t, i))} / ${pct(knowing('quiet', t, i))}`).join(' | ')} |`,
  );
out();
out('Harmful choices with equal access to both foods (the test of section 4):');
out();
out('| Days | Telling (as played) | Not telling | Seeds lower / higher when telling |');
out('|---|---|---|---|');
const quietWindow = (k: number) => {
  const ws = quietRuns.map((w) => w[k]!);
  return ws.reduce((t, w) => t + w.harmful, 0) / ws.reduce((t, w) => t + w.total, 0);
};
SPEED_WINDOWS.forEach(([a, b], k) => {
  const d = socialRuns.map((r, i) => rate(r.speed.social[k]!) - rate(quietRuns[i]![k]!));
  out(
    `| ${a}–${b} | ${pct(windowRate('social', k).pooled)} | ${pct(quietWindow(k))} | ${d.filter((x) => x < 0).length} / ${d.filter((x) => x > 0).length} |`,
  );
});
out();
out(
  '| End of | Alive, telling (as played) | Alive, not telling | Difference, per seed | Seeds better / same / worse |',
);
out('|---|---|---|---|---|');
const talkDiffs = (i: number) => yearRuns.map((r) => (r.seasons.alive[i] ?? 0) - (r.quiet.alive[i] ?? 0));
SEASONS.forEach((season, i) => {
  const d = talkDiffs(i);
  const n = (f: (x: number) => boolean) => d.filter(f).length;
  const at = (key: 'seasons' | 'quiet') =>
    meanSd(
      yearRuns.map((r) => r[key].alive[i] ?? 0),
      (x) => x.toFixed(1),
    );
  out(
    `| ${season} (day ${(i + 1) * SEASON_DAYS}) | ${at('seasons')} | ${at('quiet')} | ${mean(d) >= 0 ? '+' : '−'}${Math.abs(mean(d)).toFixed(1)} ± ${sd(d).toFixed(1)} | ${n((x) => x > 0)} / ${n((x) => x === 0)} / ${n((x) => x < 0)} |`,
  );
});
out();
const quietWaits = yearRuns.flatMap((r) => r.quiet.waits).sort((a, b) => a - b);
out(
  `Over a year ${mean(yearRuns.map((r) => r.seasons.told)).toFixed(0)} times someone told a neighbour something new. At its end ${mean(yearRuns.map((r) => r.seasons.outlived)).toFixed(1)} of the ${mean(yearRuns.map((r) => r.seasons.alive[3] ?? 0)).toFixed(1)} alive still went by something found out by someone who had died since. The dead who were buried waited ${medianWait('seasons')} days for it (median), against ${(quietWaits[Math.floor(quietWaits.length / 2)] ?? 0).toFixed(1)} without telling.`,
);
out();
out('<details><summary>Every seed: alive at the end of each season, telling / not telling</summary>');
out();
out(`| Seed | Telling (${SEASONS.join(' / ')}) | Not telling |`);
out('|---|---|---|');
for (const r of yearRuns) out(`| ${r.seed} | ${r.seasons.alive.join(' / ')} | ${r.quiet.alive.join(' / ')} |`);
out();
out('</details>');
out();
// 15
out('## 15. Weighing hunger against illness');
out();
out(
  `After each portion of a berry, a villager still hungry weighs another by what it has learned: the hunger and starving it spares against the illness it may bring on, at what an illness that bad has been seen to cost. Here against the same game where villagers eat until sated (hunger ${SATED_HUNGER}) and judge a meal by ${ILLNESS_FELT_COST} health a point of illness, whatever they have learned. No interventions.`,
);
out();
type WeighingKey = 'normal' | 'longDry';
const weighingAlive = (key: WeighingKey | 'year', way: 'with' | 'without') =>
  key === 'year'
    ? yearRuns.map((r) => r[way === 'with' ? 'seasons' : 'unweighed'].alive[3] ?? 0)
    : weighingRuns.map((r) => r[key][way].alive);
const weighingDiffs = (key: WeighingKey | 'year') => {
  const without = weighingAlive(key, 'without');
  return weighingAlive(key, 'with').map((x, i) => x - without[i]!);
};
out('| Alive after | Weighing (as played) | Eating until sated | Difference, per seed | Seeds better / same / worse |');
out('|---|---|---|---|---|');
for (const [key, label] of [
  ['normal', '30 days, normal weather'],
  ['longDry', "30 days, The Long Dry's weather"],
  ['year', 'a year, normal weather'],
] as const) {
  const d = weighingDiffs(key);
  const n = (f: (x: number) => boolean) => d.filter(f).length;
  const at = (way: 'with' | 'without') => meanSd(weighingAlive(key, way), (x) => x.toFixed(1));
  out(
    `| ${label} | ${at('with')} | ${at('without')} | ${num(mean(d), 1)} ± ${sd(d).toFixed(1)} | ${n((x) => x > 0)} / ${n((x) => x === 0)} / ${n((x) => x < 0)} |`,
  );
}
out();
const weighingMean = (key: WeighingKey, way: 'with' | 'without', f: (r: WeighingRun) => number) =>
  mean(weighingRuns.map((r) => f(r[key][way])));
const portionsPerMeal = (keys: readonly WeighingKey[], way: 'with' | 'without', band: HungerBand) => {
  const ms = weighingRuns.flatMap((r) => keys.map((key) => r[key][way].meals[band]));
  return ms.reduce((t, m) => t + m.portions, 0) / ms.reduce((t, m) => t + m.meals, 0);
};
out("| Per world, weighing / eating until sated | Normal weather | The Long Dry's weather |");
out('|---|---|---|');
const weighingRow = (label: string, value: (key: WeighingKey, way: 'with' | 'without') => number) =>
  out(
    `| ${label} | ${(['normal', 'longDry'] as const).map((key) => `${value(key, 'with').toFixed(1)} / ${value(key, 'without').toFixed(1)}`).join(' | ')} |`,
  );
weighingRow('Illnesses that became serious', (key, way) => weighingMean(key, way, (r) => r.serious));
weighingRow('Died of sickness', (key, way) => weighingMean(key, way, (r) => r.deaths.sickness));
weighingRow('Starved', (key, way) => weighingMean(key, way, (r) => r.deaths.starvation));
weighingRow('Died of cold', (key, way) => weighingMean(key, way, (r) => r.deaths.cold));
weighingRow(`Portions in a meal of the harmful berry, hunger under ${HIGH_HUNGER}`, (key, way) =>
  portionsPerMeal([key], way, 'low'),
);
weighingRow(`Portions in a meal of the harmful berry, hunger ${HIGH_HUNGER} or more`, (key, way) =>
  portionsPerMeal([key], way, 'high'),
);
out();
out('<details><summary>Every seed: alive, weighing / eating until sated</summary>');
out();
out("| Seed | Normal weather | The Long Dry's weather | A year |");
out('|---|---|---|---|');
weighingRuns.forEach((r, i) => {
  const { seasons, unweighed } = yearRuns[i]!;
  out(
    `| ${r.seed} | ${r.normal.with.alive} / ${r.normal.without.alive} | ${r.longDry.with.alive} / ${r.longDry.without.alive} | ${seasons.alive[3]} / ${unweighed.alive[3]} |`,
  );
});
out();
out('</details>');
out();
// 16
out('## 16. Finding the herb that heals');
out();
out(
  `${HERBS.length} herbs grow by the trees and one of them heals, a different one from world to world. A villager that sets out to heal and knows none that helps takes ${HERB_DOSES} doses, at least one of each it knows nothing about, and tries them on the ill. Healer, patient and whoever sees it learn what that herb did, and tell others (section 14). 30 days, no interventions.`,
);
out();
type HerbWeather = 'normal' | 'longDry';
const herbMean = (key: HerbWeather, way: HerbVariant, f: (r: HerbRun) => number) =>
  mean(herbRuns.map((r) => f(r[key][way])));
const herbMedian = (key: HerbWeather, way: HerbVariant, f: (r: HerbRun) => number | null) => {
  const xs = herbRuns.map((r) => f(r[key][way]) ?? Infinity).sort((a, b) => a - b);
  return xs[Math.floor(xs.length / 2)]!;
};
for (const [key, label] of [
  ['normal', 'Normal weather'],
  ['longDry', "The Long Dry's weather"],
] as const) {
  out(
    `| ${label} | Alive | Died of sickness | First dose / first that helped (median day) | Never found | Doses, of them useless | The living who know on day ${HERB_DAYS.join(' / ')} | Against as played, per seed |`,
  );
  out('|---|---|---|---|---|---|---|---|');
  for (const [way, name] of HERB_VARIANTS) {
    const d = herbRuns.map((r) => r[key][way].alive - r[key].played.alive);
    const n = (f: (x: number) => boolean) => d.filter(f).length;
    out(
      `| ${name} | ${meanSd(
        herbRuns.map((r) => r[key][way].alive),
        (x) => x.toFixed(1),
      )} | ${herbMean(key, way, (r) => r.sickness).toFixed(1)} | ${herbMedian(key, way, (r) => r.first).toFixed(1)} / ${herbMedian(key, way, (r) => r.found).toFixed(1)} | ${herbRuns.filter((r) => r[key][way].found === null).length} of ${SEEDS.length} | ${herbMean(key, way, (r) => r.doses).toFixed(1)}, ${herbMean(key, way, (r) => r.useless).toFixed(1)} | ${HERB_DAYS.map((_, i) => pct(herbMean(key, way, (r) => r.know[i]!))).join(' / ')} | ${way === 'played' ? '–' : `${num(mean(d), 1)} ± ${sd(d).toFixed(1)} (better ${n((x) => x > 0)}, worse ${n((x) => x < 0)})`} |`,
    );
  }
  out();
}
const herbYear = yearRuns.map((r) => (r.seasons.alive[3] ?? 0) - (r.toldHerbs.alive[3] ?? 0));
out(
  `After a year ${mean(yearRuns.map((r) => r.seasons.alive[3] ?? 0)).toFixed(1)} are alive, against ${mean(yearRuns.map((r) => r.toldHerbs.alive[3] ?? 0)).toFixed(1)} when told which herb heals (${num(mean(herbYear), 1)} ± ${sd(herbYear).toFixed(1)}; better on ${herbYear.filter((x) => x > 0).length}, worse on ${herbYear.filter((x) => x < 0).length} of ${SEEDS.length}).`,
);
out();
out('<details><summary>Every seed: the herb that heals, day found, and alive finding out / told</summary>');
out();
out("| Seed | Heals | Found, normal weather | Alive | Found, The Long Dry's weather | Alive |");
out('|---|---|---|---|---|---|');
for (const r of herbRuns) {
  const found = (x: HerbRun) => (x.found === null ? 'never' : `day ${x.found.toFixed(1)}`);
  const both = (x: Record<HerbVariant, HerbRun>) => `${x.played.alive} / ${x.told.alive}`;
  out(
    `| ${r.seed} | ${createWorld(r.seed).herbs.heals} | ${found(r.normal.played)} | ${both(r.normal)} | ${found(r.longDry.played)} | ${both(r.longDry)} |`,
  );
}
out();
out('</details>');
out();
// 17
out('## 17. Which bush to walk to');
out();
out(
  `A villager learns how likely a trip to a bush is to end with food, from what it last saw there and how long ago, by its own trips and those it sees neighbours make. It walks to the bush where it expects to eat soonest. Here against the same game where villagers walk to the nearest bush they remember, and to one seen empty again after a day, as until engine version 32. No interventions.`,
);
out();
type BushKey = 'normal' | 'longDry';
const bushAlive = (key: BushKey | 'year', way: 'with' | 'without') =>
  key === 'year'
    ? yearRuns.map((r) => r[way === 'with' ? 'seasons' : 'nearest'].alive[3] ?? 0)
    : bushRuns.map((r) => r[key][way].alive);
const bushDiffs = (key: BushKey | 'year') => {
  const without = bushAlive(key, 'without');
  return bushAlive(key, 'with').map((x, i) => x - without[i]!);
};
out(
  '| Alive after | Learning which bush (as played) | The nearest bush | Difference, per seed | Seeds better / same / worse |',
);
out('|---|---|---|---|---|');
for (const [key, label] of [
  ['normal', '30 days, normal weather'],
  ['longDry', "30 days, The Long Dry's weather"],
  ['year', 'a year, normal weather'],
] as const) {
  const d = bushDiffs(key);
  const n = (f: (x: number) => boolean) => d.filter(f).length;
  const at = (way: 'with' | 'without') => meanSd(bushAlive(key, way), (x) => x.toFixed(1));
  out(
    `| ${label} | ${at('with')} | ${at('without')} | ${num(mean(d), 1)} ± ${sd(d).toFixed(1)} | ${n((x) => x > 0)} / ${n((x) => x === 0)} / ${n((x) => x < 0)} |`,
  );
}
out();
const starvedIn = (key: BushKey, way: 'with' | 'without') => mean(bushRuns.map((r) => r[key][way].starved)).toFixed(1);
out(
  `Starved, a world: ${starvedIn('normal', 'with')} learning against ${starvedIn('normal', 'without')} in normal weather, ${starvedIn('longDry', 'with')} against ${starvedIn('longDry', 'without')} in The Long Dry's.`,
);
out();
const tripsOf = (key: BushKey, berry: 'good' | 'harmful') =>
  Array.from({ length: CHANCE_BANDS }, (_, band) => {
    const rows = bushRuns.map((r) => r[key].with.trips[berry][band]!);
    const sum = (k: 'trips' | 'expected' | 'ate') => rows.reduce((n, r) => n + r[k], 0);
    return { trips: sum('trips'), expected: sum('expected'), ate: sum('ate') };
  });
/** Of all trips to bushes: the chance expected on average, or the share that ended with food. */
const tripShare = (key: BushKey, what: 'expected' | 'ate') => {
  const rows = (['good', 'harmful'] as const).flatMap((berry) => tripsOf(key, berry));
  return rows.reduce((n, r) => n + r[what], 0) / rows.reduce((n, r) => n + r.trips, 0);
};
out(
  'Is what they expect right? Trips to a bush by the chance the villager expected as it set out, and how many ended with food (every trip of the month, the first ones included):',
);
out();
out(
  "| Expected chance | Good berry, normal | Harmful berry, normal | Good berry, The Long Dry's weather | Harmful berry, The Long Dry's weather |",
);
out('|---|---|---|---|---|');
const bushColumns = (['normal', 'longDry'] as const).flatMap((key) =>
  (['good', 'harmful'] as const).map((berry) => tripsOf(key, berry)),
);
for (let band = 0; band < CHANCE_BANDS; band++) {
  const cells = bushColumns.map((rows) => {
    const { trips, ate } = rows[band]!;
    return trips === 0 ? '–' : `${pct(ate / trips)} of ${trips}`;
  });
  out(`| ${(band * 100) / CHANCE_BANDS}–${((band + 1) * 100) / CHANCE_BANDS}% | ${cells.join(' | ')} |`);
}
out(
  `| All trips, expected / ate | ${bushColumns
    .map((rows) => {
      const sum = (k: 'trips' | 'expected' | 'ate') => rows.reduce((n, r) => n + r[k], 0);
      return `${pct(sum('expected') / sum('trips'))} / ${pct(sum('ate') / sum('trips'))}`;
    })
    .join(' | ')} |`,
);
out();
out('<details><summary>Every seed: alive, learning which bush / the nearest</summary>');
out();
out("| Seed | Normal weather | The Long Dry's weather | A year |");
out('|---|---|---|---|');
bushRuns.forEach((r, i) => {
  const { seasons, nearest } = yearRuns[i]!;
  out(
    `| ${r.seed} | ${r.normal.with.alive} / ${r.normal.without.alive} | ${r.longDry.with.alive} / ${r.longDry.without.alive} | ${seasons.alive[3]} / ${nearest.alive[3]} |`,
  );
});
out();
out('</details>');
out();
out('## 18. What a failed trip costs');
out();
out(
  `A trip that ends with nothing leaves a villager hungry, with everything still to do. Since engine version 34 such a trip is judged by what it cost and by what lies ahead: the best the villager expects of what it can do next. Neighbours who see a trip to a bush come to nothing, or a search end either way, learn from it too, as they do from meals. "By itself" is the same engine with both off for this comparison only: a failed trip costs its walk and ${FAILED_TRIP_PENALTY} point, and only whoever made it learns from it.`,
);
out();
const goneWith = goneShares(droughtRuns);
const goneWithout = goneShares(aftermathRuns.map((r) => r.drought));
/** Of all trips to a bush (or to one of these berries): the share that came to nothing, and how many a world. */
const failedTrips = (runs: BushRun[], berries: readonly ('good' | 'harmful')[] = ['good', 'harmful']) => {
  const rows = runs.flatMap((r) => berries.flatMap((b) => r.trips[b]));
  const trips = rows.reduce((n, r) => n + r.trips, 0);
  return { share: 1 - rows.reduce((n, r) => n + r.ate, 0) / trips, trips: trips / runs.length };
};
const failedIn = (key: BushKey) => ({
  with: bushRuns.map((r) => r[key].with),
  without: aftermathRuns.map((r) => r[key]),
});
/** The harmful berry's share of choices with both foods in plenty (section 1), on the last days. */
const harmfulLate = (runs: ControlledRun[]) =>
  runs.reduce((n, r) => n + r.late.harmful, 0) / runs.reduce((n, r) => n + r.late.total, 0);
const harmfulPlenty = {
  with: harmfulLate(controlledRuns.map((r) => r.learning)),
  without: harmfulLate(aftermathRuns.map((r) => r.controlled)),
};
out('| Measure | As played | By itself |');
out('|---|---|---|');
goneWith.forEach(({ from, to, gone }, i) =>
  out(
    `| Only the hardy berry left (section 3): choices for a bush that bears no more, days ${from}–${to} | ${pct(gone)} | ${pct(goneWithout[i]!.gone)} |`,
  ),
);
out(
  `| Both foods in plenty (section 1): choices for the harmful berry, days ${LATE_FIRST_DAY}–${CONTROLLED_DAYS} | ${pct(harmfulPlenty.with)} | ${pct(harmfulPlenty.without)} |`,
);
for (const [label, key] of [
  ['normal weather', 'normal'],
  ["The Long Dry's weather", 'longDry'],
] as const)
  for (const berry of ['good', 'harmful'] as const) {
    const cell = (way: 'with' | 'without') => {
      const { share, trips } = failedTrips(failedIn(key)[way], [berry]);
      return `${pct(share)} of ${trips.toFixed(0)}`;
    };
    out(
      `| Trips a world for the ${berry} berry that came to nothing, 30 days of ${label} | ${cell('with')} | ${cell('without')} |`,
    );
  }
out();
out('Alive of 50:');
out();
out('| Setting | As played | By itself | Difference | Worlds better / same / worse |');
out('|---|---|---|---|---|');
const aftermathAlive = (key: BushKey | 'year' | 'drought', way: 'with' | 'without'): number[] => {
  if (key === 'year') return yearRuns.map((r) => r[way === 'with' ? 'seasons' : 'byItself'].alive[3] ?? 0);
  if (key === 'drought')
    return (way === 'with' ? droughtRuns : aftermathRuns.map((r) => r.drought)).map((r) => r.alive);
  return failedIn(key)[way].map((r) => r.alive);
};
const aftermathDiffs = (key: BushKey | 'year' | 'drought') =>
  aftermathAlive(key, 'with').map((x, i) => x - aftermathAlive(key, 'without')[i]!);
for (const [label, key] of [
  ['Normal weather, 30 days', 'normal'],
  ["The Long Dry's weather, 30 days", 'longDry'],
  ['A year of seasons', 'year'],
  ['Only the hardy berry left (section 3)', 'drought'],
] as const) {
  const d = aftermathDiffs(key);
  const n = (f: (x: number) => boolean) => d.filter(f).length;
  const at = (way: 'with' | 'without') => meanSd(aftermathAlive(key, way), (x) => x.toFixed(1));
  out(
    `| ${label} | ${at('with')} | ${at('without')} | ${num(mean(d), 1)} ± ${sd(d).toFixed(1)} | ${n((x) => x > 0)} / ${n((x) => x === 0)} / ${n((x) => x < 0)} |`,
  );
}
out();
out('<details><summary>Every seed: alive, as played / by itself</summary>');
out();
out("| Seed | Normal weather | The Long Dry's weather | A year | Only the hardy berry left |");
out('|---|---|---|---|---|');
SEEDS.forEach((seed, i) =>
  out(
    `| ${seed} | ${(['normal', 'longDry', 'year', 'drought'] as const).map((key) => `${aftermathAlive(key, 'with')[i]} / ${aftermathAlive(key, 'without')[i]}`).join(' | ')} |`,
  ),
);
out();
out('</details>');
out();
out(`_${SEEDS.length * RUNS_PER_SEED} simulated runs in ${seconds} s._`);
out();

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(
  OUT,
  lines.join('\n').replace(/_\d+ simulated runs in \d+ s\._/, `_${SEEDS.length * RUNS_PER_SEED} simulated runs._`),
);
// Headline numbers for the interface, from the same runs as the report.
const round = (x: number, digits: number) => Number(x.toFixed(digits));
const survivalSummary = (key: 'normal' | 'longDry') => {
  const l = survivalRuns.map((r) => r[key].learning);
  const rnd = survivalRuns.map((r) => r[key].random);
  const d = l.map((x, i) => x - (rnd[i] ?? 0));
  return {
    learning: round(mean(l), 1),
    random: round(mean(rnd), 1),
    differenceSd: round(sd(d), 1),
    better: d.filter((x) => x > 0).length,
    same: d.filter((x) => x === 0).length,
    worse: d.filter((x) => x < 0).length,
  };
};
const activitySummary = Object.fromEntries(
  POLICIES.map((policy) => {
    const runs = activityRuns.map((r) => r[policy]);
    return [
      policy,
      { alive: round(mean(runs.map((r) => r.alive)), 1), cottages: round(mean(runs.map((r) => r.cottages)), 1) },
    ];
  }),
) as Record<ActivityPolicy, { alive: number; cottages: number }>;
const summary = {
  engineVersion: ENGINE_VERSION,
  activities: {
    ...activitySummary,
    betterThanRandom: versus('random').filter((x) => x > 0).length,
    betterThanRules: versus('rules').filter((x) => x > 0).length,
    worseThanRules: versus('rules').filter((x) => x < 0).length,
  },
  work: {
    alive: round(mean(roleRuns.map((r) => r.played.alive)), 1),
    /** Alive after a year: as played, never learning what their own work brings, not counting on others, knowing their talents, and with work divided by traits. */
    year: {
      played: round(mean(yearAlive('seasons')), 1),
      unlearned: round(mean(yearAlive('unlearned')), 1),
      alone: round(mean(yearAlive('alone')), 1),
      told: round(mean(yearAlive('toldTalents')), 1),
      divided: round(mean(yearAlive('divided')), 1),
      betterThanUnlearned: yearAlive('seasons').filter((x, i) => x > yearAlive('unlearned')[i]!).length,
      worseThanUnlearned: yearAlive('seasons').filter((x, i) => x < yearAlive('unlearned')[i]!).length,
      betterThanAlone: yearAlive('seasons').filter((x, i) => x > yearAlive('alone')[i]!).length,
      worseThanAlone: yearAlive('seasons').filter((x, i) => x < yearAlive('alone')[i]!).length,
    },
    /** Doses of herbs given in a year: as played, and where nobody counts on others. */
    doses: {
      played: round(mean(yearRuns.map((r) => r.seasons.doses)), 0),
      alone: round(mean(yearRuns.map((r) => r.alone.doses)), 0),
    },
    /** In the second half of a year: the share of villagers with a main work, and of those the share for whom it is what they have most talent for: as played, never learning, and knowing their talents. */
    main: {
      people: round(mainShare('seasons', 'main'), 3),
      best: round(mainShare('seasons', 'best'), 3),
      unlearned: round(mainShare('unlearned', 'best'), 3),
      told: round(mainShare('toldTalents', 'best'), 3),
    },
    /** After a year: the share of each job done by the third with the most talent for it, and how closely villagers' beliefs follow their talents. */
    jobs: Object.fromEntries(
      JOBS.map((job) => {
        const { best, follows } = byTalent(
          yearRuns.map((r) => r.seasons.work),
          job,
        );
        return [job, { best: round(best, 3), follows: round(follows, 2) }];
      }),
    ) as Record<Job, { best: number; follows: number }>,
  },
  sickness: {
    ill: round(roleRuns.reduce((n, r) => n + r.played.ill, 0) / roleRuns.reduce((n, r) => n + r.played.lived, 0), 3),
    aliveUntreated: round(mean(roleRuns.map((r) => r.untreated.alive)), 1),
    better: healed.filter((x) => x > 0).length,
    worse: healed.filter((x) => x < 0).length,
  },
  campfire: {
    /** Alive after a year, with it and without, and on how many seeds it did better or worse. */
    alive: round(mean(yearRuns.map((r) => r.seasons.alive[3] ?? 0)), 1),
    aliveWithout: round(mean(yearRuns.map((r) => r.noFire.alive[3] ?? 0)), 1),
    better: fireDiffs(3).filter((x) => x > 0).length,
    worse: fireDiffs(3).filter((x) => x < 0).length,
    cottages: round(mean(yearRuns.map((r) => r.seasons.cottages)), 1),
    cottagesWithout: round(mean(yearRuns.map((r) => r.noFire.cottages)), 1),
  },
  facts: {
    /** Alive after the first season and after a year, finding the facts of life out and told them; and on how many seeds finding out did better or worse over the year. */
    alive: [0, 3].map((i) => round(mean(yearRuns.map((r) => r.seasons.alive[i] ?? 0)), 1)),
    told: [0, 3].map((i) => round(mean(yearRuns.map((r) => r.told.alive[i] ?? 0)), 1)),
    better: toldDiffs(3).filter((x) => x > 0).length,
    worse: toldDiffs(3).filter((x) => x < 0).length,
  },
  talk: {
    /** On this day, who knew what starving costs and what herbs do: telling each other, and not. */
    day: KNOWING_DAYS[0],
    know: {
      starving: (['seasons', 'quiet'] as const).map((key) => round(knowing(key, 'starving', 0), 3)),
      herbs: (['seasons', 'quiet'] as const).map((key) => round(knowing(key, 'herbs', 0), 3)),
    },
    harmful: {
      days: SPEED_WINDOWS[0].join('–'),
      talk: round(windowRate('social', 0).pooled, 3),
      quiet: round(quietWindow(0), 3),
    },
    /** Alive after the first season and after a year, telling and not; and on how many seeds telling did better or worse over the year. */
    alive: [0, 3].map((i) => round(mean(yearRuns.map((r) => r.seasons.alive[i] ?? 0)), 1)),
    quiet: [0, 3].map((i) => round(mean(yearRuns.map((r) => r.quiet.alive[i] ?? 0)), 1)),
    better: talkDiffs(3).filter((x) => x > 0).length,
    worse: talkDiffs(3).filter((x) => x < 0).length,
  },
  herbs: {
    kinds: HERBS.length,
    /** In normal weather: median day of the first dose that helped, worlds where none did, and useless doses a world. */
    foundDay: round(
      herbMedian('normal', 'played', (r) => r.found),
      1,
    ),
    never: herbRuns.filter((r) => r.normal.played.found === null).length,
    useless: round(
      herbMean('normal', 'played', (r) => r.useless),
      1,
    ),
    /** Villagers who know which herb heals on this day, telling each other and not. */
    day: HERB_DAYS[1],
    know: (['played', 'quiet'] as const).map((way) =>
      round(
        herbMean('normal', way, (r) => r.know[1]!),
        3,
      ),
    ),
    /** Alive after 30 days and after a year, finding out and told. */
    alive: [
      round(
        herbMean('normal', 'played', (r) => r.alive),
        1,
      ),
      round(mean(yearRuns.map((r) => r.seasons.alive[3] ?? 0)), 1),
    ],
    told: [
      round(
        herbMean('normal', 'told', (r) => r.alive),
        1,
      ),
      round(mean(yearRuns.map((r) => r.toldHerbs.alive[3] ?? 0)), 1),
    ],
  },
  bushes: {
    /** Alive learning which bush to walk to, and always walking to the nearest; and on how many seeds learning did better or worse. */
    ...(Object.fromEntries(
      (['normal', 'longDry', 'year'] as const).map((key) => [
        key,
        {
          with: round(mean(bushAlive(key, 'with')), 1),
          without: round(mean(bushAlive(key, 'without')), 1),
          better: bushDiffs(key).filter((x) => x > 0).length,
          worse: bushDiffs(key).filter((x) => x < 0).length,
        },
      ]),
    ) as Record<BushKey | 'year', { with: number; without: number; better: number; worse: number }>),
    /** Share of trips to a bush on which villagers expected to eat, and did. */
    expected: {
      normal: round(tripShare('normal', 'expected'), 3),
      longDry: round(tripShare('longDry', 'expected'), 3),
    },
    ate: { normal: round(tripShare('normal', 'ate'), 3), longDry: round(tripShare('longDry', 'ate'), 3) },
  },
  aftermath: {
    /** Alive as played, and judging a failed trip by itself; and on how many seeds it did better or worse. */
    ...(Object.fromEntries(
      (['normal', 'longDry', 'year'] as const).map((key) => [
        key,
        {
          with: round(mean(aftermathAlive(key, 'with')), 1),
          without: round(mean(aftermathAlive(key, 'without')), 1),
          better: aftermathDiffs(key).filter((x) => x > 0).length,
          worse: aftermathDiffs(key).filter((x) => x < 0).length,
        },
      ]),
    ) as Record<BushKey | 'year', { with: number; without: number; better: number; worse: number }>),
    /** With only the hardy berry left: the share of choices for a bush that bears no more, over the last days. */
    gone: { with: { last: round(goneWith.at(-1)!.gone, 3) }, without: { last: round(goneWithout.at(-1)!.gone, 3) } },
    /** With both foods in plenty: the share of choices for the harmful berry, on the last days. */
    harmful: { with: round(harmfulPlenty.with, 3), without: round(harmfulPlenty.without, 3) },
    /** Share of trips to a bush that came to nothing. */
    failed: Object.fromEntries(
      (['normal', 'longDry'] as const).map((key) => [
        key,
        {
          with: round(failedTrips(failedIn(key).with).share, 3),
          without: round(failedTrips(failedIn(key).without).share, 3),
        },
      ]),
    ) as Record<BushKey, { with: number; without: number }>,
  },
  weighing: {
    /** Alive with weighing and without, and on how many seeds it did better or worse. */
    ...(Object.fromEntries(
      (['normal', 'longDry', 'year'] as const).map((key) => [
        key,
        {
          with: round(mean(weighingAlive(key, 'with')), 1),
          without: round(mean(weighingAlive(key, 'without')), 1),
          better: weighingDiffs(key).filter((x) => x > 0).length,
          worse: weighingDiffs(key).filter((x) => x < 0).length,
        },
      ]),
    ) as Record<WeighingKey | 'year', { with: number; without: number; better: number; worse: number }>),
    /** Serious illnesses per world in The Long Dry's weather. */
    serious: {
      with: round(
        weighingMean('longDry', 'with', (r) => r.serious),
        1,
      ),
      without: round(
        weighingMean('longDry', 'without', (r) => r.serious),
        1,
      ),
    },
    /** Portions in a meal of the harmful berry, both weathers together: less hungry, and very hungry. */
    portions: Object.fromEntries(
      (['low', 'high'] as const).map((band) => [
        band === 'low' ? 'less' : 'very',
        {
          with: round(portionsPerMeal(['normal', 'longDry'], 'with', band), 1),
          without: round(portionsPerMeal(['normal', 'longDry'], 'without', band), 1),
        },
      ]),
    ) as Record<'less' | 'very', { with: number; without: number }>,
  },
  year: {
    days: YEAR_DAYS,
    /** Alive at the end of spring, summer, autumn and winter. */
    alive: SEASONS.map((_, i) => round(mean(yearRuns.map((r) => r.seasons.alive[i] ?? 0)), 1)),
    alwaysSummer: round(mean(yearRuns.map((r) => r.summer.alive[3] ?? 0)), 1),
  },
  seeds: SEEDS.length,
  days: CONTROLLED_DAYS,
  controlled: {
    earlyDays: `1–${EARLY_LAST_DAY}`,
    lateDays: `${LATE_FIRST_DAY}–${CONTROLLED_DAYS}`,
    learning: {
      early: round(pooled((r) => r.learning.early).rate, 3),
      late: round(pooled((r) => r.learning.late).rate, 3),
      choices: pooled((r) => r.learning.early).total + pooled((r) => r.learning.late).total,
    },
    random: {
      early: round(pooled((r) => r.random.early).rate, 3),
      late: round(pooled((r) => r.random.late).rate, 3),
      choices: pooled((r) => r.random.early).total + pooled((r) => r.random.late).total,
    },
    seedsLearningLower: SEEDS.length - againstBaseline.length,
  },
  survival: { normal: survivalSummary('normal'), longDry: survivalSummary('longDry') },
  granary: (Object.keys(GRANARY_WEATHERS) as GranaryWeather[]).map((weather) => {
    const g = granaryCompare(weather);
    return {
      weather,
      without: round(mean(g.without), 1),
      with: round(mean(g.withIt), 1),
      better: g.d.filter((x) => x > 0).length,
      same: g.d.filter((x) => x === 0).length,
      worse: g.d.filter((x) => x < 0).length,
      builtDay: g.built.length ? round(mean(g.built), 1) : null,
    };
  }),
  drought: {
    hardyShareLow: round(hardyShareOf(droughtRuns, 'low'), 3),
    hardyShareHigh: round(hardyShareOf(droughtRuns, 'high'), 3),
    // The share for a bush that bears no more, over the first days and the last.
    goneFirst: round(droughtWindows[0]?.gone ?? 0, 3),
    goneLast: round(droughtWindows[droughtWindows.length - 1]?.gone ?? 0, 3),
    windowDays: DROUGHT_WINDOWS[0][1],
    highHunger: HIGH_HUNGER,
  },
  table: {
    controlledLate: round(
      tablePooled((r) => r.controlled.late),
      3,
    ),
    survival: (['normal', 'longDry'] as const).map((key) => {
      const { net, table, d } = versusTable(key);
      return {
        weather: key,
        table: round(mean(table), 1),
        network: round(mean(net), 1),
        differenceSd: round(sd(d), 1),
        better: d.filter((x) => x > 0).length,
        same: d.filter((x) => x === 0).length,
        worse: d.filter((x) => x < 0).length,
      };
    }),
  },
  traits: (['normal', 'longDry'] as const).map((weather) => ({
    weather,
    rows: traitTable[weather].map((r) => ({
      trait: r.trait,
      low: round(r.low.share, 3),
      high: round(r.high.share, 3),
      better: r.better,
      worse: r.worse,
    })),
  })),
  social: {
    windows: SPEED_WINDOWS.map(([a, b], k) => ({
      days: `${a}–${b}`,
      alone: round(windowRate('alone', k).pooled, 3),
      social: round(windowRate('social', k).pooled, 3),
    })),
    seedsFasterFirstWindow: SEEDS.length - socialSlower.length,
    survival: (['normal', 'longDry'] as const).map((key) => {
      const d = socialRuns.map((r) => r[key].social - r[key].alone);
      return {
        weather: key,
        alone: round(mean(socialRuns.map((r) => r[key].alone)), 1),
        social: round(mean(socialRuns.map((r) => r[key].social)), 1),
        better: d.filter((x) => x > 0).length,
        same: d.filter((x) => x === 0).length,
        worse: d.filter((x) => x < 0).length,
      };
    }),
    drought: {
      hardyShareLow: round(hardyShareOf(droughtSocialRuns, 'low'), 3),
      hardyShareHigh: round(hardyShareOf(droughtSocialRuns, 'high'), 3),
      hardyShareLowWithout: round(hardyShareOf(droughtAloneRuns, 'low'), 3),
      hardyShareHighWithout: round(hardyShareOf(droughtAloneRuns, 'high'), 3),
      alive: round(mean(droughtSocialRuns.map((r) => r.alive)), 1),
      aliveAlone: round(mean(droughtAloneRuns.map((r) => r.alive)), 1),
    },
  },
};
mkdirSync(dirname(SUMMARY_OUT), { recursive: true });
writeFileSync(
  SUMMARY_OUT,
  `// Generated by \`npm run compare\` (scripts/compare-learning.ts). Do not edit by hand.\nexport const LEARNING_SUMMARY = ${JSON.stringify(summary, null, 2)} as const;\n`,
);
console.log(lines.join('\n'));
console.log(`\nWrote ${OUT} in ${seconds} s`);
