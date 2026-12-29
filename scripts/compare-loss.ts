/**
 * What it does to people to lose whoever was closest to them. From one day on a
 * village lives on twice, with somebody and without them: dead and buried, so
 * that nobody has to see to the body or falls ill from it. Everything else is
 * the same. No rule says what a loss does. Writes docs/reports/loss.md
 * and src/generated/lossSummary.ts, whose numbers How it learns shows.
 *
 *   npm run loss                # 96 villages, three people of each
 *   npm run loss -- grow 12     # tries it on so many other villages, writes nothing
 *
 * Deterministic, like the other reports.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  CLOSEST_KEPT,
  createWorld,
  deriveRng,
  ENGINE_VERSION,
  isBaby,
  lonelinessCost,
  nextInt,
  step,
  TELLING_DAYS,
  TICKS_PER_DAY,
  villagerById,
  worthSoFar,
  yearsOld,
  type Tie,
  type Villager,
  type World,
} from '../src/sim';
import { wellbeing } from '../src/sim/activity';
import { die, isAsleep } from '../src/sim/villager';
import { perSeed } from './per-seed';

const [name = 'loss', count = '96'] = process.argv.slice(2);
const SEEDS = Array.from({ length: Number(count) }, (_, i) => `${name}-${i + 1}`);
/** In the middle of the third year so many people of each village are taken away, each in a version of its own. */
const FROM_DAY = 300;
const LOST_EACH = 3;
/** Grown up, and young enough to be alive at the end otherwise. */
const YEARS_OLD = [2, 7.5] as const;
/** The days after the death that are compared. */
const WINDOWS = [
  [5, 30],
  [90, 120],
] as const;
const DAYS = WINDOWS[1][1];

/** What somebody had been to those left behind. */
const GROUPS = ['closest', 'near', 'known', 'stranger'] as const;
type Group = (typeof GROUPS)[number];
const SAY: Record<Group, string> = {
  closest: 'Their company had done it most good of all the living (“bereaved”)',
  near: `Another of the ${CLOSEST_KEPT} whose company had done it most good`,
  known: `Someone else it had been with for ${TELLING_DAYS === 1 ? 'a day' : `${TELLING_DAYS} days`} or more`,
  stranger: 'Someone it hardly knew',
};
const MEASURES = ['company', 'loneliness', 'wellbeing', 'others', 'alone'] as const;
type Measures = Record<(typeof MEASURES)[number], number>;

interface Left {
  group: Group;
  /** For each window, how much more there was with them gone than with them alive. Null if it died before. */
  change: (Measures | null)[];
}
interface Run {
  left: Left[];
  lost: number;
  /** Of the bereaved: how many knew someone alive as good, how many found someone in the time after, and in how many days. */
  bereaved: number;
  asGood: number;
  found: number[];
  /** Diaries that say what they should about a death, and all that were looked at. */
  right: number;
  diaries: number;
}

const total = ({ company }: Tie) => (company ? company.mean * company.count : 0);
const knownFor = ({ company }: Tie) => (company?.count ?? 0) >= TELLING_DAYS;

/** For everyone, in each window: the average of each measure. `lost` is who is gone in the other version. */
function live(world: World, people: readonly number[], lost: number): Map<number, (Measures | null)[]> {
  const from = world.tick;
  const sums = new Map(
    people.map((id) => [
      id,
      WINDOWS.map(() => ({ ticks: 0, awake: 0, company: 0, loneliness: 0, wellbeing: 0, others: 0, alone: 0 })),
    ]),
  );
  while (world.tick < from + DAYS * TICKS_PER_DAY) {
    step(world);
    const day = (world.tick - from) / TICKS_PER_DAY;
    const w = WINDOWS.findIndex(([a, b]) => day > a && day <= b);
    if (w < 0) continue;
    for (const v of world.villagers) {
      const s = sums.get(v.id)?.[w];
      if (!s || !v.alive) continue;
      s.ticks += 1;
      s.company += v.company;
      const lonely = lonelinessCost(v.company) * v.traits.sociability;
      s.loneliness += lonely;
      s.wellbeing += wellbeing(v.hunger, v.energy, v.health, v.traits.restfulness) - lonely;
      if (v.task.kind === 'visit' && v.task.hostId !== lost) s.others += 1;
      if (isAsleep(v)) continue;
      s.awake += 1;
      if (v.companion === null) s.alone += 1;
    }
  }
  return new Map(
    [...sums].map(([id, windows]) => [
      id,
      windows.map((s) =>
        s.ticks === 0
          ? null
          : {
              company: s.company / s.ticks,
              loneliness: s.loneliness / s.ticks,
              wellbeing: s.wellbeing / s.ticks,
              others: (100 * s.others) / s.ticks,
              alone: (100 * s.alone) / Math.max(1, s.awake),
            },
      ),
    ]),
  );
}

/** They are dead and buried at once. */
function takeAway(world: World, id: number): void {
  const v = villagerById(world, id)!;
  die(world, v, 'old age');
  const death = world.deaths.find((d) => d.id === id);
  if (death) death.grave = { village: 0, plot: -1, by: id, tick: world.tick };
}

function run(seed: string): Run {
  const world = createWorld(seed);
  while (world.tick < FROM_DAY * TICKS_PER_DAY) step(world);
  const r: Run = { left: [], lost: 0, bereaved: 0, asGood: 0, found: [], right: 0, diaries: 0 };
  const people = world.villagers.filter((v) => v.alive && !isBaby(v, world.tick));
  const alive = new Set(world.villagers.filter((v) => v.alive).map((v) => v.id));
  const ranked = new Map(
    people.map((v) => [
      v.id,
      v.mind.beliefs.ties
        .filter((t) => alive.has(t.id) && knownFor(t) && total(t) > 0)
        .sort((a, b) => total(b) - total(a))
        .map((t) => t.id),
    ]),
  );
  const first = new Set([...ranked.values()].map((ids) => ids[0]));
  const could = people.filter((v) => {
    const years = yearsOld(v, world.tick) ?? 0;
    return first.has(v.id) && years >= YEARS_OLD[0] && years < YEARS_OLD[1];
  });
  const rng = deriveRng(seed, 'loss');
  const group = (v: Villager, id: number): Group => {
    const at = ranked.get(v.id)!.indexOf(id);
    if (at >= 0 && at < CLOSEST_KEPT) return at === 0 ? 'closest' : 'near';
    return v.mind.beliefs.ties.some((t) => t.id === id && knownFor(t)) ? 'known' : 'stranger';
  };
  /** Whoever should write it down: its partner, and those they had done most good of all the living, in any way. */
  const closeTo = (v: Villager, id: number) =>
    v.partner === id ||
    v.mind.beliefs.ties
      .filter((t) => alive.has(t.id) && worthSoFar(t) > 0)
      .sort((a, b) => worthSoFar(b) - worthSoFar(a))
      .slice(0, CLOSEST_KEPT)
      .some((t) => t.id === id);
  while (r.lost < LOST_EACH && could.length > 0) {
    const [{ id }] = could.splice(nextInt(rng, could.length), 1) as [Villager];
    r.lost += 1;
    const ids = people.filter((v) => v.id !== id).map((v) => v.id);
    const stays = live(structuredClone(world), ids, id);
    const without = structuredClone(world);
    takeAway(without, id);
    for (const v of people) {
      if (v.id === id) continue;
      const wrote = villagerById(without, v.id)!.diary.some((e) => e.kind === 'lostClose' && e.neighbourId === id);
      r.diaries += 1;
      if (wrote === closeTo(v, id)) r.right += 1;
    }
    const gone = live(without, ids, id);
    for (const v of people) {
      if (v.id === id) continue;
      const of = group(v, id);
      const change = WINDOWS.map((_, w) => {
        const [a, b] = [stays.get(v.id)![w], gone.get(v.id)![w]];
        return a && b ? (Object.fromEntries(MEASURES.map((m) => [m, b[m] - a[m]])) as Measures) : null;
      });
      r.left.push({ group: of, change });
      if (of !== 'closest') continue;
      const { ties } = v.mind.beliefs;
      const had = ties.find((t) => t.id === id)!.company!.mean;
      const as = (now: World) => (t: Tie) =>
        t.id !== id && knownFor(t) && t.company!.mean >= had && (villagerById(now, t.id)?.alive ?? false);
      r.bereaved += 1;
      if (ties.some(as(world))) r.asGood += 1;
      const entry = villagerById(without, v.id)?.diary.find((e) => e.kind === 'asGoodAs' && e.lost.includes(id));
      if (entry) r.found.push((entry.tick - world.tick) / TICKS_PER_DAY);
    }
  }
  return r;
}

const runs = await perSeed(SEEDS, run);

const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
/** Mean over the villages, and how far that may be off by chance: people of one village share it, so each village counts once. */
const over = (xs: readonly number[]) => {
  const m = mean(xs);
  return { mean: m, error: Math.sqrt(xs.reduce((s, x) => s + (x - m) * (x - m), 0) / (xs.length - 1) / xs.length) };
};
type Over = ReturnType<typeof over>;
const pm = ({ mean: m, error }: Over) => `${m >= 0 ? '+' : '−'}${Math.abs(m).toFixed(1)} ± ${error.toFixed(1)}`;
const sum = (of: (r: Run) => number) => runs.reduce((s, r) => s + of(r), 0);
const met = (ok: boolean) => (ok ? 'met' : 'missed');
const changes = (r: Run, g: Group, w: number, m: keyof Measures) =>
  r.left.flatMap((x) => (x.group === g && x.change[w] ? [x.change[w][m]] : []));
const per = (g: Group, w: number, m: keyof Measures): Over =>
  over(runs.map((r) => changes(r, g, w, m)).flatMap((xs) => (xs.length > 0 ? [mean(xs)] : [])));
const surely = ({ mean: m, error }: Over) => Math.abs(m) > 2 * error;

const people = (g: Group) => sum((r) => r.left.filter((x) => x.group === g).length);
const table = (w: number) => [
  '| Who had died, to them | People | Company | What loneliness costs | Wellbeing | Time visiting others | Waking time alone |',
  '|---|---|---|---|---|---|---|',
  ...GROUPS.map((g) => `| ${SAY[g]} | ${people(g)} | ${MEASURES.map((m) => pm(per(g, w, m))).join(' | ')} |`),
];
const [company, well, others, later, stranger] = [
  per('closest', 0, 'company'),
  per('closest', 0, 'wellbeing'),
  per('closest', 0, 'others'),
  per('closest', 1, 'wellbeing'),
  per('stranger', 0, 'wellbeing'),
];
const bereaved = sum((r) => r.bereaved);
const share = (n: number) => `${((100 * n) / bereaved).toFixed(1)}%`;
const asGood = sum((r) => r.asGood);
const found = runs.flatMap((r) => r.found);
const [right, diaries] = [sum((r) => r.right), sum((r) => r.diaries)];
const [soon, late] = WINDOWS.map(([a, b]) => `${a} to ${b} days after`) as [string, string];

const lines = [
  '# Loss: what it does to people when whoever was closest to them dies',
  '',
  `Generated by \`npm run loss\` (engine version ${ENGINE_VERSION}, ${SEEDS.length} seeds \`${SEEDS[0]}\` … \`${SEEDS.at(-1)}\`). Deterministic: rerunning gives the same numbers. Do not edit by hand.`,
  '',
  `From day ${FROM_DAY} on, each village lived on for ${DAYS} days in several versions: as it was, and without one of ${LOST_EACH} grown-ups who had done somebody most good, dead and buried. ${sum((r) => r.lost)} people were lost that way. The tables say how much more there was, on average, with that person gone than with them alive; ± is the standard error over the villages. Company and wellbeing go from 0 to 100, times are in percent. What loneliness costs is a part of wellbeing, which hunger, tiredness and health move much more.`,
  '',
  '**There is no rule about grief.** A death changes nothing in what others need, feel or believe. What the tables show comes from what people are used to: the longer two have known each other, the more good their company does.',
  '',
  `## ${soon[0]!.toUpperCase()}${soon.slice(1)}`,
  '',
  ...table(0),
  '',
  `## ${late[0]!.toUpperCase()}${late.slice(1)}`,
  '',
  ...table(1),
  '',
  '## The goals',
  '',
  'They were written down before any of this was built ([decisions](../DECISIONS.md)).',
  '',
  '| Goal | Measured | |',
  '|---|---|---|',
  `| The bereaved have less company, ${soon}, by more than two standard errors | ${pm(company)} | ${met(company.mean < 0 && surely(company))} |`,
  `| They are less well off, by more than two standard errors | ${pm(well)} | ${met(well.mean < 0 && surely(well))} |`,
  `| The wellbeing of those who hardly knew the dead changes by less than a quarter of that | ${pm(stranger)} | ${met(well.mean < 0 && Math.abs(stranger.mean) < -well.mean / 4)} |`,
  `| The bereaved go and see others more often, by more than two standard errors | ${pm(others)} | ${met(others.mean > 0 && surely(others))} |`,
  `| At most a quarter of them already knew someone alive whose company did as much good a day | ${share(asGood)} | ${met(asGood / bereaved <= 1 / 4)} |`,
  `| ${late[0]!.toUpperCase()}${late.slice(1)}, their wellbeing is lower by less than half as much | ${pm(later)} | ${met(well.mean < 0 && later.mean > well.mean / 2)} |`,
  `| A death is in the diary of its partner and of the ${CLOSEST_KEPT} it had done most good, and in nobody else's | ${right} of ${diaries} diaries | ${met(right === diaries)} |`,
  '',
  `Of the ${bereaved - asGood} who knew nobody as good, ${found.length} found somebody within ${DAYS} days, after ${found.length > 0 ? Math.round(mean(found)) : '–'} days on average.`,
  '',
];
const rounded = ({ mean: m, error }: Over) => ({ mean: Number(m.toFixed(1)), error: Number(error.toFixed(1)) });
const summary = {
  seeds: SEEDS.length,
  bereaved,
  /** From so many days after the death to so many. */
  soon: WINDOWS[0],
  /** How much more the bereaved had of it than with that person alive. */
  company: rounded(company),
  wellbeing: rounded(well),
  visiting: rounded(others),
  /** The same of the company of people who hardly knew the dead. */
  strangers: rounded(per('stranger', 0, 'company')),
};
if (process.argv.length <= 2) {
  writeFileSync(resolve('docs/reports/loss.md'), lines.join('\n'));
  writeFileSync(
    resolve('src/generated/lossSummary.ts'),
    `// Generated by \`npm run loss\` (scripts/compare-loss.ts). Do not edit by hand.\nexport const LOSS_SUMMARY = ${JSON.stringify(summary, null, 2)} as const;\n`,
  );
}
console.log(lines.join('\n'));
