/**
 * Does it do villagers good to know whose company they like? The same villages
 * over a year as played, with what each learned about people mixed up between
 * them, with everyone knowing from the start whom they suit, and with nobody
 * needing company. Writes docs/reports/company.md and
 * src/generated/companySummary.ts, whose numbers How it learns shows.
 *
 *   npm run company           # 96 seeds
 *
 * Deterministic, like the other reports. The seeds are shared out over as many
 * processes as the computer has cores to spare: there are nearly 400 years to live.
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { resolve } from 'node:path';
import {
  createWorld,
  ENGINE_VERSION,
  lonelinessCost,
  step,
  TELLING_DAYS,
  TICKS_PER_DAY,
  VILLAGER_COUNT,
  wellbeing,
  companyOf,
  YEAR_DAYS,
  type Villager,
  type World,
  type WorldOptions,
} from '../src/sim';

const VARIANTS = {
  played: {},
  shuffled: { shuffledTies: true },
  told: { told: ['company'] },
  none: { company: false },
} satisfies Record<string, WorldOptions>;
type Variant = keyof typeof VARIANTS;
const LABELS: Record<Variant, string> = {
  played: 'As played',
  shuffled: 'What they learned mixed up',
  told: 'Everyone knows from the start',
  none: 'Nobody needs company',
};
const KEYS = Object.keys(VARIANTS) as Variant[];
const PROCESSES = Math.max(1, availableParallelism() - 2);
const SEED_COUNT = 96;
const MARK = 'RUN ';
/** A quarter of a day between looks, so that every hour of the day counts alike. */
const LOOK_EVERY = TICKS_PER_DAY / 4;
/** Below this someone is lonely. */
const LONELY = 25;

interface Run {
  seed: string;
  variant: Variant;
  alive: number;
  /** Averages over everyone alive, over the whole year. */
  company: number;
  lonely: number;
  needs: number;
  wellbeing: number;
  visiting: number;
  /** How far off what they expect of each other is at the end, and how far off always expecting the average would be. */
  off: number;
  guess: number;
}

const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);

function run(seed: string, variant: Variant): Run {
  const world = createWorld(seed, VARIANTS[variant]);
  let [n, company, lonely, needs, felt] = [0, 0, 0, 0, 0];
  while (world.tick < YEAR_DAYS * TICKS_PER_DAY) {
    step(world);
    if (world.tick % LOOK_EVERY !== 0) continue;
    for (const v of world.villagers) {
      if (!v.alive || v.parents) continue;
      const well = wellbeing(v.hunger, v.energy, v.health, v.traits.restfulness);
      n++;
      company += v.company;
      if (v.company < LONELY) lonely++;
      needs += well;
      felt += well - lonelinessCost(v.company) * v.traits.sociability;
    }
  }
  const alive = world.villagers.filter((v) => v.alive && !v.parents);
  const time = alive.map((v) => v.timeSpent.visit / Object.values(v.timeSpent).reduce((s, t) => s + t, 0));
  return {
    seed,
    variant,
    alive: alive.length,
    company: company / n,
    lonely: lonely / n,
    needs: needs / n,
    wellbeing: felt / n,
    visiting: mean(time),
    ...judged(world, alive),
  };
}

/** What people expect of each other against what it is really worth, for everyone they know who is still there. */
function judged(world: World, alive: readonly Villager[]): Pick<Run, 'off' | 'guess'> {
  const pairs = alive.flatMap((v) =>
    v.mind.beliefs.ties.flatMap(({ id, company }) => {
      const other = world.villagers.find((o) => o.id === id);
      return other && company && company.count >= TELLING_DAYS
        ? [{ expected: company.mean, worth: companyOf(world, v, other) }]
        : [];
    }),
  );
  const average = mean(pairs.map((p) => p.worth));
  return {
    off: mean(pairs.map((p) => Math.abs(p.expected - p.worth))),
    guess: mean(pairs.map((p) => Math.abs(average - p.worth))),
  };
}

const share = process.env.COMPANY_SHARE;
if (share !== undefined) {
  for (let i = Number(share); i < SEED_COUNT; i += PROCESSES)
    for (const variant of KEYS) console.log(MARK + JSON.stringify(run(`compare-${i + 1}`, variant)));
} else {
  const outputs = await Promise.all(
    Array.from(
      { length: PROCESSES },
      (_, i) =>
        new Promise<string>((done, fail) => {
          const child = spawn(process.execPath, process.argv.slice(1), {
            env: { ...process.env, COMPANY_SHARE: String(i) },
            stdio: ['ignore', 'pipe', 'inherit'],
          });
          let text = '';
          child.stdout.on('data', (chunk: Buffer) => (text += chunk.toString()));
          child.on('error', fail);
          child.on('close', (code) => (code === 0 ? done(text) : fail(new Error(`a run ended with code ${code}`))));
        }),
    ),
  );
  report(
    outputs
      .flatMap((o) => o.split('\n'))
      .filter((l) => l.startsWith(MARK))
      .map((l) => JSON.parse(l.slice(MARK.length)) as Run),
  );
}

function report(runs: Run[]): void {
  const seeds = Array.from({ length: SEED_COUNT }, (_, i) => `compare-${i + 1}`);
  const of = (variant: Variant) =>
    seeds.map((s) => {
      const r = runs.find((x) => x.seed === s && x.variant === variant);
      if (!r) throw new Error(`no run for ${s}, ${variant}`);
      return r;
    });
  const signed = (x: number, digits = 1) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(digits);
  const percent = (x: number) => `${(100 * x).toFixed(1)}%`;
  /** As played minus the other, world by world: the mean, its standard error, and in how many worlds it was more or less. */
  const against = (other: Variant, f: (r: Run) => number) => {
    const d = of('played').map((r, i) => f(r) - f(of(other)[i]!));
    const sd = Math.sqrt(d.reduce((s, x) => s + (x - mean(d)) ** 2, 0) / (d.length - 1));
    return {
      gap: mean(d),
      error: sd / Math.sqrt(d.length),
      more: d.filter((x) => x > 0).length,
      less: d.filter((x) => x < 0).length,
    };
  };
  const cell = (other: Variant, f: (r: Run) => number) => {
    if (other === 'played') return '–';
    const { gap, error, more, less } = against(other, f);
    return `${signed(gap)} ± ${error.toFixed(1)} (${more} / ${less})`;
  };
  const avg = (key: Variant, f: (r: Run) => number) => mean(of(key).map(f));
  const lines = [
    '# Company: does it help to know whose company one likes?',
    '',
    `Generated by \`npm run company\` (engine version ${ENGINE_VERSION}, ${SEED_COUNT} seeds \`${seeds[0]}\` … \`${seeds.at(-1)}\`, ${YEAR_DAYS} days each). Deterministic: rerunning gives the same numbers. Do not edit by hand.`,
    '',
    'Alone, a villager grows lonely. With someone it depends on whom: how well two people suit each other is hidden, and each finds out only what the other’s company does for it. By that it chooses whom to turn to and whom to go and see. In the second village below everyone learns the same way but goes by what it learned of somebody else; in the third everyone knows from the start whom it suits; in the last nobody needs company at all.',
    '',
    'Company runs from 0 to 100 (content). Wellbeing is what villagers plan by, in points: hunger, energy and health, less what being lonely costs. The averages are over everyone alive, all year. Children born since don’t count.',
    '',
    '| Village | Alive after a year | Company | Lonely (below 25) | Hunger, energy and health | Wellbeing | Time spent visiting |',
    '|---|---|---|---|---|---|---|',
  ];
  for (const key of KEYS) {
    const lone = key === 'none';
    lines.push(
      `| ${LABELS[key]} | ${avg(key, (r) => r.alive).toFixed(1)} | ${lone ? '–' : avg(key, (r) => r.company).toFixed(1)} | ${lone ? '–' : percent(avg(key, (r) => r.lonely))} | ${avg(key, (r) => r.needs).toFixed(1)} | ${avg(key, (r) => r.wellbeing).toFixed(1)} | ${percent(avg(key, (r) => r.visiting))} |`,
    );
  }
  lines.push(
    '',
    '## As played, against the others',
    '',
    'World by world: the average difference ± its standard error, and in how many worlds it was more / less. A difference of less than two standard errors may be chance.',
    '',
    '| Against | Alive | Company | Hunger, energy and health | Wellbeing |',
    '|---|---|---|---|---|',
  );
  for (const key of KEYS.filter((k) => k !== 'played'))
    lines.push(
      `| ${LABELS[key]} | ${cell(key, (r) => r.alive)} | ${key === 'none' ? '–' : cell(key, (r) => r.company)} | ${cell(key, (r) => r.needs)} | ${key === 'none' ? '–' : cell(key, (r) => r.wellbeing)} |`,
    );
  const [off, guess] = [avg('played', (r) => r.off), avg('played', (r) => r.guess)];
  lines.push(
    '',
    '## What they find out',
    '',
    `At the end of the year, what villagers expected of the company of people they had spent at least a day with was off by ${off.toFixed(1)} points a day on average. Expecting the average of everyone would be off by ${guess.toFixed(1)}.`,
    '',
    '<details><summary>Every seed: alive after a year / wellbeing</summary>',
    '',
    `| Seed | ${KEYS.map((k) => LABELS[k]).join(' | ')} |`,
    `|---|${KEYS.map(() => '---|').join('')}`,
  );
  seeds.forEach((s, i) =>
    lines.push(`| ${s} | ${KEYS.map((k) => `${of(k)[i]!.alive} / ${of(k)[i]!.wellbeing.toFixed(1)}`).join(' | ')} |`),
  );
  lines.push('', '</details>', '');
  writeFileSync(resolve('docs/reports/company.md'), lines.join('\n'));

  const round = (x: number, digits = 1) => Number(x.toFixed(digits));
  const gaps = (other: Variant, f: (r: Run) => number) => {
    const g = against(other, f);
    return { ...g, gap: round(g.gap, 2), error: round(g.error, 2) };
  };
  const summary = {
    seeds: SEED_COUNT,
    days: YEAR_DAYS,
    people: VILLAGER_COUNT,
    ...Object.fromEntries(
      KEYS.map((k) => [
        k,
        {
          alive: round(avg(k, (r) => r.alive)),
          company: round(avg(k, (r) => r.company)),
          wellbeing: round(avg(k, (r) => r.wellbeing)),
          visiting: round(
            avg(k, (r) => r.visiting),
            3,
          ),
        },
      ]),
    ),
    overShuffled: { wellbeing: gaps('shuffled', (r) => r.wellbeing), alive: gaps('shuffled', (r) => r.alive) },
    overTold: { wellbeing: gaps('told', (r) => r.wellbeing) },
    overNone: { alive: gaps('none', (r) => r.alive) },
    off: round(off),
    guess: round(guess),
  };
  writeFileSync(
    resolve('src/generated/companySummary.ts'),
    `// Generated by \`npm run company\` (scripts/compare-company.ts). Do not edit by hand.\nexport const COMPANY_SUMMARY = ${JSON.stringify(summary, null, 2)} as const;\n`,
  );
  console.log(lines.join('\n'));
}
