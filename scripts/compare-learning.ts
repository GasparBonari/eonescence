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
  ENGINE_VERSION,
  HIGH_HUNGER,
  LEARNING_RATE,
  RANDOM_TRY_CHANCE,
  SEARCH_TICKS,
  TICKS_PER_DAY,
  createWorld,
  type ChoicePolicy,
  type World,
} from '../src/sim';
import {
  CONTROLLED_CAPACITY,
  LONG_DRY_WEATHER,
  hardyColour,
  removeNourishing,
  runDays,
  setUpEqualAccess,
} from '../src/sim/experiments';

const SEED_COUNT = Number(process.argv[3] ?? process.argv[2] ?? 20) || 20;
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
const alive = (w: World) => w.villagers.filter((v) => v.alive).length;

// ── 1. Controlled test: equal access to both foods ─────────────────────────

interface Window {
  harmful: number;
  total: number;
}
interface ControlledRun {
  early: Window;
  late: Window;
}

function controlled(seed: string, policy: ChoicePolicy): ControlledRun {
  const world = createWorld(seed, { policy });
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

function survival(seed: string, policy: ChoicePolicy, longDry: boolean): number {
  const world = createWorld(seed, { policy });
  runDays(world, 30, undefined, longDry ? LONG_DRY_WEATHER : {});
  return alive(world);
}

// ── 3. Controlled drought test: nourishing food removed ────────────────────

interface DroughtRun {
  alive: number;
  /** Per band and action ('hardy' | 'explore'): values of villagers who tried it, after the test. */
  values: Record<string, number[]>;
  /** Choices made while only the hardy berry was left, by band and action. */
  choices: Record<string, number>;
}

function droughtTest(seed: string): DroughtRun {
  const world = createWorld(seed, { policy: 'learning' });
  setUpEqualAccess(world);
  const hardy = hardyColour(world);
  runDays(world, DROUGHT_LEARN_DAYS);
  removeNourishing(world);
  const choices: Record<string, number> = {};
  runDays(world, DROUGHT_TEST_DAYS, (c) => {
    if (c.valid.length < 2) return; // forced search: no choice
    const key = `${c.band}/${c.action === hardy ? 'hardy' : c.action === 'explore' ? 'explore' : 'nourishing'}`;
    choices[key] = (choices[key] ?? 0) + 1;
  });
  const values: Record<string, number[]> = {};
  for (const v of world.villagers) {
    if (!v.alive) continue;
    for (const band of ['low', 'high'] as const) {
      for (const [label, action] of [
        ['hardy', hardy],
        ['explore', 'explore'],
      ] as const) {
        if (v.learning.tries[band][action] === 0) continue;
        (values[`${band}/${label}`] ??= []).push(v.learning.values[band][action]);
      }
    }
  }
  return { alive: alive(world), values, choices };
}

// ── Run ─────────────────────────────────────────────────────────────────────

const started = Date.now();
const controlledRuns = SEEDS.map((seed) => ({
  seed,
  learning: controlled(seed, 'learning'),
  random: controlled(seed, 'random'),
}));
const survivalRuns = SEEDS.map((seed) => ({
  seed,
  normal: { learning: survival(seed, 'learning', false), random: survival(seed, 'random', false) },
  longDry: { learning: survival(seed, 'learning', true), random: survival(seed, 'random', true) },
}));
const droughtRuns = SEEDS.map((seed) => ({ seed, ...droughtTest(seed) }));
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
  `Settings: learning rate ${LEARNING_RATE}, random tries ${pct(RANDOM_TRY_CHANCE)}, high hunger band from ${HIGH_HUNGER}, a search gives up after ${SEARCH_TICKS / TICKS_PER_DAY} day. Learning and random villagers follow identical needs rules; only the choice of what to forage for differs. "±" is the standard deviation across seeds.`,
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
  `Learning villagers with equal access learn for ${DROUGHT_LEARN_DAYS} days, then every nourishing patch is removed for ${DROUGHT_TEST_DAYS} days, leaving the hardy berry (plentiful) and exploring, which can find nothing new. Values are those of surviving villagers who had tried that action in that hunger band at least once; untried values (still 0) are left out.`,
);
out();
const allValues = (key: string) => droughtRuns.flatMap((r) => r.values[key] ?? []);
const allChoices = (key: string) => droughtRuns.reduce((s, r) => s + (r.choices[key] ?? 0), 0);
out('| Hunger band | Value: hardy berry | Value: explore | Choices while only hardy was left: hardy / explore |');
out('|---|---|---|---|');
for (const band of ['low', 'high'] as const) {
  const h = allValues(`${band}/hardy`);
  const e = allValues(`${band}/explore`);
  const ch = allChoices(`${band}/hardy`);
  const ce = allChoices(`${band}/explore`);
  out(
    `| ${band === 'low' ? `Low (below ${HIGH_HUNGER})` : `High (${HIGH_HUNGER}+)`} | ${h.length ? `${num(mean(h))} ± ${sd(h).toFixed(2)} (n = ${h.length})` : 'no data'} | ${e.length ? `${num(mean(e))} ± ${sd(e).toFixed(2)} (n = ${e.length})` : 'no data'} | ${ch} / ${ce} (${pct(ch / Math.max(1, ch + ce))} hardy) |`,
  );
}
const droughtAlive = droughtRuns.map((r) => r.alive);
out();
out(
  `Survivors at the end of the drought test: ${meanSd(droughtAlive, (x) => x.toFixed(1))} of 50 (lowest ${Math.min(...droughtAlive)}).`,
);
out();
out(`_${SEEDS.length * 7} simulated runs in ${seconds} s._`);
out();

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(
  OUT,
  lines.join('\n').replace(/_\d+ simulated runs in \d+ s\._/, `_${SEEDS.length * 7} simulated runs._`),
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
const hardyShare = (band: 'low' | 'high') => {
  const ch = allChoices(`${band}/hardy`);
  return round(ch / Math.max(1, ch + allChoices(`${band}/explore`)), 3);
};
const summary = {
  engineVersion: ENGINE_VERSION,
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
  drought: { hardyShareLow: hardyShare('low'), hardyShareHigh: hardyShare('high'), highHunger: HIGH_HUNGER },
};
mkdirSync(dirname(SUMMARY_OUT), { recursive: true });
writeFileSync(
  SUMMARY_OUT,
  `// Generated by \`npm run compare\` (scripts/compare-learning.ts). Do not edit by hand.\nexport const LEARNING_SUMMARY = ${JSON.stringify(summary, null, 2)} as const;\n`,
);
console.log(lines.join('\n'));
console.log(`\nWrote ${OUT} in ${seconds} s`);
