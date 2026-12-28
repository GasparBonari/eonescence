/**
 * Does a village live on now that people have children? Follows villages for 20
 * years and counts who lives there, who is born and what keeps couples from
 * having children. Writes docs/reports/births.md and
 * src/generated/birthsSummary.ts, whose numbers How it learns shows.
 *
 *   npm run births         # 96 seeds, about a quarter of an hour
 *
 * Deterministic, like the other reports.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  areRelated,
  bedsFree,
  createWorld,
  DEATH_CAUSES,
  ENGINE_VERSION,
  everyDeath,
  everyone,
  isBaby,
  mayHaveChild,
  personById,
  RECOVERY_MAX_HUNGER,
  stageOf,
  step,
  TICKS_PER_DAY,
  VILLAGER_COUNT,
  villagerById,
  YEAR_DAYS,
  yearsOld,
  type DeathCause,
  type World,
} from '../src/sim';
import { perSeed } from './per-seed';

const YEARS = 20;
const SHOWN = [1, 2, 3, 5, 10, 15, 20];
const SEEDS = Array.from({ length: 96 }, (_, i) => `compare-${i + 1}`);
/** What the plan asked for: most villages with this many people, and so many of them still there. */
const [FEWEST, MOST] = [30, 70];
const STILL_THERE = 0.8;

/** What can keep a couple from having a child today. More than one may. */
const HINDRANCES = {
  old: 'One of them is no longer, or not yet, of an age for it',
  unfed: 'One of them is hungry or ill',
  full: 'No bed free at home, or not living together yet',
  baby: 'They have a baby at home',
};
type Hindrance = keyof typeof HINDRANCES;
const KEYS = Object.keys(HINDRANCES) as Hindrance[];

interface Run {
  /** Living at the end of each year, and born and died during it. */
  alive: number[];
  born: number[];
  died: number[];
  causes: Record<DeathCause, number>;
  /** Days of the village: how hungry its people were on average, its couples, and how many were born. */
  days: { hunger: number; couples: number; births: number }[];
  /** Days that couples could have had a child, and that each thing stood in the way. */
  coupleDays: number;
  ready: number;
  hindered: Record<Hindrance, number>;
  /** Children whose parents are close relatives. */
  related: number;
  /** Of the living at the end: born here, and the most generations between one of them and a settler. */
  native: number;
  generations: number;
}

function generation(world: World, id: number): number {
  const { parents } = personById(world, id)!;
  return parents ? 1 + Math.max(...parents.map((p) => generation(world, p))) : 0;
}

function run(seed: string): Run {
  const world = createWorld(seed);
  const alive: number[] = [];
  const born: number[] = [];
  const died: number[] = [];
  const hindered = { old: 0, unfed: 0, full: 0, baby: 0 };
  const days: Run['days'] = [];
  let [coupleDays, ready] = [0, 0];
  let people = everyone(world).length;
  let dead = 0;
  while (world.tick < YEARS * YEAR_DAYS * TICKS_PER_DAY) {
    const now = world.tick;
    if (now % TICKS_PER_DAY === 0) {
      const up = world.villagers.filter((v) => v.alive && !isBaby(v, now));
      const couples = up.flatMap((a) => {
        const b = a.partner !== null && a.partner > a.id ? villagerById(world, a.partner) : undefined;
        return b?.alive ? [[a, b] as const] : [];
      });
      for (const [a, b] of couples) {
        const pair = [a, b];
        coupleDays += 1;
        if (mayHaveChild(world, a, b)) ready += 1;
        if (pair.some((v) => stageOf(yearsOld(v, now)!) !== 'adult')) hindered.old += 1;
        if (pair.some((v) => v.hunger >= RECOVERY_MAX_HUNGER || v.sick)) hindered.unfed += 1;
        if (a.home !== b.home || bedsFree(world, a.home) < 1) hindered.full += 1;
        if (world.villagers.some((c) => c.alive && isBaby(c, now) && pair.some((p) => c.parents?.includes(p.id))))
          hindered.baby += 1;
      }
      const hunger = up.reduce((s, v) => s + v.hunger, 0) / Math.max(1, up.length);
      step(world);
      days.push({ hunger, couples: couples.length, births: world.villagers.filter((v) => v.born === now).length });
    } else step(world);
    if (world.tick % (YEAR_DAYS * TICKS_PER_DAY) !== 0) continue;
    alive.push(world.villagers.filter((v) => v.alive).length);
    const [all, gone] = [everyone(world).length, everyDeath(world).length];
    born.push(all - people);
    died.push(gone - dead);
    [people, dead] = [all, gone];
  }
  const causes = Object.fromEntries(
    DEATH_CAUSES.map((cause) => [cause, everyDeath(world).filter((d) => d.cause === cause).length]),
  ) as Run['causes'];
  const children = everyone(world).filter((p) => p.parents);
  const living = world.villagers.filter((v) => v.alive);
  return {
    alive,
    born,
    died,
    causes,
    days,
    coupleDays,
    ready,
    hindered,
    related: children.filter((c) => {
      const [a, b] = c.parents!.map((id) => personById(world, id)!);
      return areRelated(world, a!, b!);
    }).length,
    native: living.filter((v) => v.parents).length,
    generations: Math.max(0, ...living.map((v) => generation(world, v.id))),
  };
}

const runs = await perSeed(SEEDS, run);

const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
const sum = (of: (r: Run) => number) => runs.reduce((s, r) => s + of(r), 0);
const median = (xs: readonly number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const pct = (x: number) => `${Math.round(100 * x)}%`;
const at = (year: number) => runs.map((r) => r.alive[year - 1]!);
const there = (year: number) => at(year).filter((n) => n > 0).length;
const within = (year: number) => at(year).filter((n) => n >= FEWEST && n <= MOST).length;

/** Births for every 100 couples and season, on the hungriest and the best-fed quarter of all villages' days. */
const allDays = runs.flatMap((r) => r.days.filter((d) => d.couples > 0)).sort((a, b) => a.hunger - b.hunger);
const quarter = Math.floor(allDays.length / 4);
const birthsPer = (days: typeof allDays) =>
  days.reduce((s, d) => s + d.births, 0) / days.reduce((s, d) => s + d.couples, 0);
const [fed, hungry] = [allDays.slice(0, quarter), allDays.slice(-quarter)];
const between = (days: typeof allDays) => `${Math.round(days[0]!.hunger)} to ${Math.round(days.at(-1)!.hunger)}`;
const perYear = (days: typeof allDays) => birthsPer(days) * YEAR_DAYS;

const coupleDays = sum((r) => r.coupleDays);
const deaths = sum((r) => DEATH_CAUSES.reduce((s, c) => s + r.causes[c], 0));
const met = there(YEARS) >= STILL_THERE * SEEDS.length && within(YEARS) > SEEDS.length / 2;

const lines = [
  '# Births: does a village live on?',
  '',
  `Generated by \`npm run births\` (engine version ${ENGINE_VERSION}, ${SEEDS.length} seeds \`${SEEDS[0]}\` … \`${SEEDS.at(-1)}\`, ${YEARS} years each). Deterministic: rerunning gives the same numbers. Do not edit by hand.`,
  '',
  `Each village starts with ${VILLAGER_COUNT} people, and nobody joins from outside. Without births all of them would be dead by their eleventh year here at the latest.`,
  '',
  `**After ${YEARS} years, ${there(YEARS)} of ${SEEDS.length} villages still have people, and ${within(YEARS)} have ${FEWEST} to ${MOST}.** The goal, written down before, was at least ${pct(STILL_THERE)} still there and most of them with ${FEWEST} to ${MOST} people: ${met ? 'met' : 'missed'}.`,
  '',
  `| After | Villages with people | With ${FEWEST} to ${MOST} | People, on average | Median | Lowest and highest | Born that year | Died that year |`,
  '|---|---|---|---|---|---|---|---|',
  ...SHOWN.map((y) => {
    const n = at(y);
    const of = (key: 'born' | 'died') => mean(runs.map((r) => r[key][y - 1]!)).toFixed(1);
    return `| ${y} ${y === 1 ? 'year' : 'years'} | ${there(y)} | ${within(y)} | ${mean(n).toFixed(1)} | ${median(n)} | ${Math.min(...n)} and ${Math.max(...n)} | ${of('born')} | ${of('died')} |`;
  }),
  '',
  `At the end, ${pct(sum((r) => r.native) / sum((r) => r.alive.at(-1)!))} of the living were born here, up to ${Math.max(...runs.map((r) => r.generations))} generations after the settlers. Of the ${deaths} who died, ${DEATH_CAUSES.map((c) => `${pct(sum((r) => r.causes[c]) / deaths)} died of ${c}`).join(', ')}. ${sum((r) => r.related) === 0 ? `None of the ${sum((r) => r.born.reduce((a, b) => a + b, 0))} children has close relatives for parents.` : `**${sum((r) => r.related)} children have close relatives for parents.**`}`,
  '',
  '## What keeps couples from having children',
  '',
  `A village had ${(coupleDays / SEEDS.length / YEARS / YEAR_DAYS).toFixed(1)} couples on average. On ${pct(sum((r) => r.ready) / coupleDays)} of their days they could have had a child. On the others at least one of these stood in the way, often more than one:`,
  '',
  '| | Share of days |',
  '|---|---|',
  ...KEYS.map((k) => `| ${HINDRANCES[k]} | ${pct(sum((r) => r.hindered[k]) / coupleDays)} |`),
  '',
  '## Hunger',
  '',
  'All days of all villages that had a couple, in order of how hungry their people were on average. Hunger runs from 0 to 100.',
  '',
  '| | Average hunger | Children a year for each couple |',
  '|---|---|---|',
  `| The best-fed quarter of days | ${between(fed)} | ${perYear(fed).toFixed(2)} |`,
  `| The hungriest quarter | ${between(hungry)} | ${perYear(hungry).toFixed(2)} |`,
  '',
  `<details><summary>Every seed: people after ${SHOWN.join(' / ')} years, and born and died in all</summary>`,
  '',
  '| Seed | People | Born | Died |',
  '|---|---|---|---|',
  ...SEEDS.map(
    (s, i) =>
      `| ${s} | ${SHOWN.map((y) => runs[i]!.alive[y - 1]).join(' / ')} | ${runs[i]!.born.reduce((a, b) => a + b, 0)} | ${runs[i]!.died.reduce((a, b) => a + b, 0)} |`,
  ),
  '',
  '</details>',
  '',
];
writeFileSync(resolve('docs/reports/births.md'), lines.join('\n'));

const round = (x: number, digits = 1) => Number(x.toFixed(digits));
const summary = {
  seeds: SEEDS.length,
  years: YEARS,
  people: VILLAGER_COUNT,
  there: there(YEARS),
  fewest: FEWEST,
  most: MOST,
  within: within(YEARS),
  alive: round(mean(at(YEARS))),
  median: median(at(YEARS)),
  bornAYear: round(sum((r) => r.born.reduce((a, b) => a + b, 0)) / SEEDS.length / YEARS),
  fed: round(perYear(fed), 2),
  hungry: round(perYear(hungry), 2),
};
writeFileSync(
  resolve('src/generated/birthsSummary.ts'),
  `// Generated by \`npm run births\` (scripts/compare-births.ts). Do not edit by hand.\nexport const BIRTHS_SUMMARY = ${JSON.stringify(summary, null, 2)} as const;\n`,
);
console.log(lines.join('\n'));
