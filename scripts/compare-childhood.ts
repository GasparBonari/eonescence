/**
 * How children grow up, and whether it matters who brings them up. Follows
 * villages for their first years. When a child of parents who know which berry
 * makes people ill sets out on its own feet, its village goes on in three
 * versions: as it is, with whoever brings it up kept from knowing about
 * berries, and without them. Writes docs/reports/childhood.md and
 * src/generated/childhoodSummary.ts, whose numbers How it learns shows.
 *
 *   npm run childhood                # 48 villages of 4 years
 *   npm run childhood -- grow 12     # tries it on so many other villages, writes nothing
 *
 * Deterministic, like the other reports.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  BABY_DAYS,
  berryValues,
  createLearning,
  createWorld,
  DIARY_PREFERENCE_LEAD,
  ENGINE_VERSION,
  isBaby,
  isChild,
  raises,
  step,
  TICKS_PER_DAY,
  villagerById,
  YEAR_DAYS,
  yearsOld,
  type BerryColour,
  type Villager,
  type World,
} from '../src/sim';
import { createMind } from '../src/sim/activity';
import { die } from '../src/sim/villager';
import { perSeed } from './per-seed';

const [name = 'childhood', count = '48'] = process.argv.slice(2);
const SEEDS = Array.from({ length: Number(count) }, (_, i) => `${name}-${i + 1}`);
const YEARS = 4;
/** From the second year on, so many children in each village grow up in three versions of it, for so many days. */
const CHILDREN_EACH = 4;
const DAYS = BABY_DAYS;
/** So often (ticks) a child is asked what it expects, and those kept from knowing forget again. */
const LOOK_EVERY = 5;
/** As near as this (cells) counts as being with someone. */
const NEAR = 4;

const VERSIONS = ['know', 'kept', 'orphan'] as const;
type Version = (typeof VERSIONS)[number];
/** What became of one child in one version of its village. */
interface Half {
  /** The days until it expected more from the harmless berry, or DAYS if it never did. */
  days: number;
  learned: boolean;
  harmful: number;
  portions: number;
  alive: boolean;
}
interface Run {
  children: Record<Version, Half>[];
  setOut: number;
  grewUp: number;
  died: number;
  /** Of children from half a year to one: ticks, those near someone who brings them up, hunger taken away by others and by their own meals, and meals given. */
  ticks: number;
  near: number;
  given: number;
  own: number;
  meals: number;
  byThem: number;
  people: number;
}

const harmfulIn = (world: World): BerryColour => (world.roles.amber === 'hardy' ? 'amber' : 'violet');
/** How much more it expects of the harmless berry than of the harmful one. */
function lead(world: World, v: Villager): number {
  const values = berryValues(world, v);
  const harmful = harmfulIn(world);
  return values[harmful === 'amber' ? 'violet' : 'amber'] - values[harmful];
}
const bringUp = (world: World, id: number) => {
  const child = villagerById(world, id);
  return child ? world.villagers.filter((p) => p.alive && raises(p, child)) : [];
};

/** They know nothing of berries any more. */
function forgetBerries(world: World, v: Villager): void {
  const { pending, rng } = v.learning;
  v.learning = { ...createLearning(world.seed, v.id), pending, rng };
  v.mind.beliefs.portion = createMind(world.seed, v.id, world.tick).beliefs.portion;
}

/** They are dead and buried, as if long ago: nobody sees to them or falls ill from them. */
function takeAway(world: World, v: Villager): void {
  die(world, v, 'old age');
  const death = world.deaths.find((d) => d.id === v.id);
  if (death) death.grave = { village: 0, plot: -1, by: v.id, tick: world.tick };
}

function grow(from: World, id: number, version: Version): Half {
  const world = structuredClone(from);
  if (version === 'orphan') for (const p of bringUp(world, id)) takeAway(world, p);
  let days = DAYS;
  let learned = false;
  let child = villagerById(world, id)!;
  for (let ticks = LOOK_EVERY; ticks <= DAYS * TICKS_PER_DAY && child.alive; ticks += LOOK_EVERY) {
    // Neighbours would tell them again within hours.
    if (version === 'kept') for (const p of bringUp(world, id)) forgetBerries(world, p);
    for (let i = 0; i < LOOK_EVERY; i++) step(world);
    child = villagerById(world, id) ?? child;
    if (learned || lead(world, child) < DIARY_PREFERENCE_LEAD) continue;
    learned = true;
    days = ticks / TICKS_PER_DAY;
  }
  const { eaten } = child.learning;
  return {
    days,
    learned,
    harmful: eaten[harmfulIn(world)].portions,
    portions: eaten.amber.portions + eaten.violet.portions,
    alive: child.alive,
  };
}

function run(seed: string): Run {
  const world = createWorld(seed);
  const r: Run = {
    children: [],
    setOut: 0,
    grewUp: 0,
    died: 0,
    ticks: 0,
    near: 0,
    given: 0,
    own: 0,
    meals: 0,
    byThem: 0,
    people: 0,
  };
  const growing = new Set<number>();
  const hunger = new Map<number, number>();
  while (world.tick < YEARS * YEAR_DAYS * TICKS_PER_DAY) {
    for (const v of world.villagers) hunger.set(v.id, v.hunger);
    const { tick } = world;
    step(world);
    for (const v of world.villagers) {
      if (!v.parents || (v.alive && isBaby(v, world.tick))) continue;
      if (!v.alive || !isChild(world, v)) {
        if (growing.delete(v.id)) r[v.alive ? 'grewUp' : 'died'] += 1;
        continue;
      }
      if (!growing.has(v.id)) {
        growing.add(v.id);
        r.setOut += 1;
        const by = bringUp(world, v.id);
        const know = by.length > 0 && by.every((p) => lead(world, p) >= DIARY_PREFERENCE_LEAD);
        if (know && world.tick >= YEAR_DAYS * TICKS_PER_DAY && r.children.length < CHILDREN_EACH)
          r.children.push(Object.fromEntries(VERSIONS.map((x) => [x, grow(world, v.id, x)])) as Record<Version, Half>);
      }
      if (yearsOld(v, world.tick)! >= 1) continue;
      r.ticks += 1;
      const by = bringUp(world, v.id);
      if (by.some((p) => Math.hypot(p.x - v.x, p.z - v.z) <= NEAR)) r.near += 1;
      let given = 0;
      for (let i = v.events.length - 1; i >= 0 && v.events[i]!.tick === tick; i--) {
        const e = v.events[i]!;
        if (e.kind !== 'wasFed') continue;
        given += e.points;
        r.meals += 1;
        if (by.some((p) => p.id === e.neighbourId)) r.byThem += 1;
      }
      r.given += given;
      r.own += Math.max(0, (hunger.get(v.id) ?? v.hunger) - v.hunger - given);
    }
  }
  r.people = world.villagers.filter((v) => v.alive).length;
  return r;
}

const runs = await perSeed(SEEDS, run);

const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
/** Mean over the villages, and how far that may be off by chance. */
const over = (xs: readonly number[]) => {
  const m = mean(xs);
  return { mean: m, error: Math.sqrt(xs.reduce((s, x) => s + (x - m) * (x - m), 0) / (xs.length - 1) / xs.length) };
};
type Over = ReturnType<typeof over>;
const pm = ({ mean: m, error }: Over, digits = 1) => `${m.toFixed(digits)} ± ${error.toFixed(digits)}`;
const sum = (of: (r: Run) => number) => runs.reduce((s, r) => s + of(r), 0);
const pct = (part: number, whole: number) => `${((100 * part) / Math.max(1, whole)).toFixed(1)}%`;
const met = (ok: boolean) => (ok ? 'met' : 'missed');

const children = runs.flatMap((r) => r.children);
/** Children of one village share it, so each village counts once. */
const villages = runs.filter((r) => r.children.length > 0);
const per = (of: (c: Record<Version, Half>) => number) => over(villages.map((r) => mean(r.children.map(of))));
const surely = ({ mean: m, error }: Over) => m > 2 * error;
const later = { kept: per((c) => c.kept.days - c.know.days), orphan: per((c) => c.orphan.days - c.kept.days) };
const harmful = Object.fromEntries(VERSIONS.map((x) => [x, per((c) => c[x].harmful)])) as Record<Version, Over>;
const row: Record<Version, string> = {
  know: 'Parents who know',
  kept: 'Parents who are kept from knowing',
  orphan: 'No parents',
};
const [near, given, byThem, lived] = [
  [sum((r) => r.near), sum((r) => r.ticks)],
  [sum((r) => r.given), sum((r) => r.given + r.own)],
  [sum((r) => r.byThem), sum((r) => r.meals)],
  [sum((r) => r.grewUp), sum((r) => r.grewUp + r.died)],
] as [[number, number], [number, number], [number, number], [number, number]];
const goal = (what: string, [part, whole]: [number, number], least: number, text: string) =>
  `| ${what} | ${pct(part, whole)} | ${text} | ${met(part / whole >= least)} |`;

const lines = [
  '# Childhood: does it matter who brings a child up?',
  '',
  `Generated by \`npm run childhood\` (engine version ${ENGINE_VERSION}, ${SEEDS.length} seeds \`${SEEDS[0]}\` … \`${SEEDS.at(-1)}\`). Deterministic: rerunning gives the same numbers. Do not edit by hand.`,
  '',
  '## The same child in three versions of its village',
  '',
  `From the second year on, up to ${CHILDREN_EACH} children in each village were followed for the ${DAYS} days after they set out on their own feet. All of them had parents, or others who took them in, who had come to expect more from the harmless berry. From that day on the village went on three times: as it was; with whoever brings the child up forgetting many times a day what they know of berries; and without them, dead and buried. Everything else, the child included, was the same. ${children.length} children in ${villages.length} villages; ± is the standard error over the villages.`,
  '',
  `| | Days until it expects more from the harmless berry | Did so within ${DAYS} days | Harmful portions it ate | Portions in all | Still alive |`,
  '|---|---|---|---|---|---|',
  ...VERSIONS.map(
    (x) =>
      `| ${row[x]} | ${pm(per((c) => c[x].days))} | ${pct(children.filter((c) => c[x].learned).length, children.length)} | ${pm(harmful[x], 2)} | ${pm(per((c) => c[x].portions))} | ${pct(children.filter((c) => c[x].alive).length, children.length)} |`,
  ),
  '',
  `A child who never came to expect more, or died before it did, counts as ${DAYS} days.`,
  '',
  `- With parents who are kept from knowing, it takes ${pm(later.kept)} days longer than with parents who know. The goal was more than two standard errors: ${met(surely(later.kept))}.`,
  `- Without parents, it takes ${pm(later.orphan)} days longer than with parents who are kept from knowing. The same goal: ${met(surely(later.orphan))}.`,
  `- Harmful portions: fewest with parents who know and most without parents was the goal: ${met(harmful.know.mean < harmful.kept.mean && harmful.kept.mean < harmful.orphan.mean)}.`,
  '',
  '## How children live',
  '',
  `The first ${YEARS} years of the same villages. "Who brings them up" are their parents and whoever took them in. All but the last row are of children from half a year to one.`,
  '',
  '| | Measured | Goal | |',
  '|---|---|---|---|',
  goal(`Time within ${NEAR} cells of someone who brings them up`, near, 0.5, 'at least 50%'),
  goal('Of the hunger that food takes away, what others give them', given, 1 / 3, 'at least 33.3%'),
  goal('Of the meals they are given, by who brings them up', byThem, 0.5, 'more than 50%'),
  goal('Children who set out and lived to grow up', lived, 0.8, 'at least 80%'),
  '',
  `${sum((r) => r.setOut)} children set out; of ${lived[1]} it is known whether they grew up. After ${YEARS} years ${mean(runs.map((r) => r.people)).toFixed(1)} people live in a village on average.`,
  '',
  'The goals were written down before any of this was built ([decisions](../DECISIONS.md)).',
  '',
];
const round = (x: number, digits = 1) => Number(x.toFixed(digits));
const rounded = ({ mean: m, error }: Over) => ({ mean: round(m), error: round(error) });
const summary = {
  children: children.length,
  villages: villages.length,
  /** Days until the child expects more from the harmless berry. */
  days: Object.fromEntries(VERSIONS.map((x) => [x, round(per((c) => c[x].days).mean)])) as Record<Version, number>,
  /** So many days later than with parents who know, and without parents than with parents who don't. */
  later: { kept: rounded(later.kept), orphan: rounded(later.orphan) },
  near: round(near[0] / near[1], 3),
  given: round(given[0] / given[1], 3),
  grewUp: round(lived[0] / lived[1], 3),
};
if (process.argv.length <= 2) {
  writeFileSync(resolve('docs/reports/childhood.md'), lines.join('\n'));
  writeFileSync(
    resolve('src/generated/childhoodSummary.ts'),
    `// Generated by \`npm run childhood\` (scripts/compare-childhood.ts). Do not edit by hand.\nexport const CHILDHOOD_SUMMARY = ${JSON.stringify(summary, null, 2)} as const;\n`,
  );
}
console.log(lines.join('\n'));
