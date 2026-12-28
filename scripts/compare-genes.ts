/**
 * Do children take after their parents, and does a village keep its variety?
 * Follows villages until the living are 30 generations from the settlers, and
 * holds the genes that do something against those that don't, and both against
 * what chance alone leaves. Writes docs/reports/genes.md and
 * src/generated/genesSummary.ts, whose numbers How it learns shows.
 *
 *   npm run genes          # 24 villages, some 150 years each
 *
 * Deterministic, like the other reports.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createWorld,
  deriveRng,
  ENGINE_VERSION,
  everyone,
  GENE_KEYS,
  genesBehind,
  inherit,
  JOBS,
  middle,
  MUTATION_CHANCE,
  nextRange,
  settlerRange,
  shownBy,
  SILENT_GENES,
  step,
  TICKS_PER_DAY,
  TRAIT_KEYS,
  varietyByChance,
  VILLAGER_COUNT,
  YEAR_DAYS,
  type GeneKey,
  type Genes,
  type Shown,
} from '../src/sim';
import { perSeed } from './per-seed';

const SEEDS = Array.from({ length: 24 }, (_, i) => `genes-${i + 1}`);
/** The village is looked at when the living are this many generations from the settlers on average. */
const MARKS = [0, 5, 10, 15, 20, 25, 30];
const MOST_YEARS = 200;
const WORKING: readonly GeneKey[] = [...TRAIT_KEYS, ...JOBS];
/** So many times every kind of gene is passed down each village's family tree once more, with no village around it. */
const REPEATS = 500;

interface Look {
  year: number;
  people: number;
  /** Of the settlers' variety, as a share: what is left of it by gene, and what chance would have left. */
  left: Record<GeneKey, number>;
  chance: number;
  /** How far the average of each gene has moved from the settlers', in standard deviations of a settler's trait. */
  moved: Record<GeneKey, number>;
}
/** What became of a gene that was only passed down the family tree. */
interface PassedDown {
  left: number;
  moved: number;
}
/** Sums for a straight line through many pairs of numbers. */
interface Line {
  n: number;
  x: number;
  y: number;
  xx: number;
  yy: number;
  xy: number;
}
interface Run {
  looks: (Look | null)[];
  /** What was left at the last look of each gene that was only passed down the family tree. */
  passedDown: PassedDown[];
  years: number;
  people: number;
  children: number;
  /** A child against the middle of its parents, in units of the gene's range: by genes, and by what shows. */
  byGenes: Line;
  byShown: Record<GeneKey, Line>;
}

const line = (): Line => ({ n: 0, x: 0, y: 0, xx: 0, yy: 0, xy: 0 });
function add(l: Line, x: number, y: number): void {
  l.n += 1;
  l.x += x;
  l.y += y;
  l.xx += x * x;
  l.yy += y * y;
  l.xy += x * y;
}
const slope = ({ n, x, y, xx, xy }: Line) => (xy - (x * y) / n) / (xx - (x * x) / n);

const scaled = (key: GeneKey, value: number) => {
  const [min, max] = settlerRange(key);
  return (value - min) / (max - min);
};
const shown = (genes: Genes, key: GeneKey) => {
  const { traits, talents } = shownBy(genes);
  return scaled(key, { ...traits, ...talents }[key as (typeof TRAIT_KEYS)[number]]);
};

/** How much the genes of these people differ, against the settlers'. */
function variety(genes: readonly Genes[], living: readonly number[], key: GeneKey): number {
  const copies = living.flatMap((id) => genes[id]![key].map((gene) => scaled(key, gene)));
  const average = copies.reduce((s, x) => s + x, 0) / copies.length;
  // Two even draws, of a value and of how far apart its genes are, each with a variance of 1/12 of the range squared.
  return (6 * copies.reduce((s, x) => s + (x - average) * (x - average), 0)) / (copies.length - 1);
}

/** How far the average of these people's genes is from the settlers', in standard deviations of a settler's trait. */
function shift(genes: readonly Genes[], living: readonly number[], key: GeneKey): number {
  const average = (ids: readonly number[]) =>
    ids.reduce((s, id) => s + scaled(key, middle(genes[id]![key])), 0) / ids.length;
  return (average(living) - average(genes.slice(0, VILLAGER_COUNT).map((_, id) => id))) * Math.sqrt(12);
}

/** Passes new settlers' genes down the same family tree, by chance alone. */
function passDown(
  seed: string,
  parents: readonly (readonly [number, number] | null)[],
  living: readonly number[],
): PassedDown[] {
  return Array.from({ length: REPEATS }, (_, n) => {
    const name = `${seed}/again-${n}`;
    const genes: Genes[] = [];
    parents.forEach((pair, id) => {
      const rng = deriveRng(name, `settler/${id}`);
      const any = (keys: readonly GeneKey[]) =>
        Object.fromEntries(keys.map((key) => [key, nextRange(rng, ...settlerRange(key))]));
      genes.push(
        pair
          ? inherit(name, id, genes[pair[0]]!, genes[pair[1]]!)
          : genesBehind(name, id, { traits: any(TRAIT_KEYS), talents: any(JOBS), hair: 0 } as unknown as Shown),
      );
    });
    return GENE_KEYS.map((key) => ({ left: variety(genes, living, key), moved: shift(genes, living, key) }));
  }).flat();
}

function run(seed: string): Run {
  const world = createWorld(seed);
  // Of the buried no genes are kept, so they are written down here at birth.
  const genes: Genes[] = [];
  const parents: (readonly [number, number] | null)[] = [];
  const generation: number[] = [];
  const looks: Run['looks'] = MARKS.map(() => null);
  const byGenes = line();
  const byShown = Object.fromEntries(WORKING.map((key) => [key, line()])) as Run['byShown'];
  const look = (living: readonly number[]): Look => ({
    year: world.tick / TICKS_PER_DAY / YEAR_DAYS,
    people: living.length,
    left: Object.fromEntries(GENE_KEYS.map((key) => [key, variety(genes, living, key)])) as Look['left'],
    chance: varietyByChance(parents, living),
    moved: Object.fromEntries(GENE_KEYS.map((key) => [key, shift(genes, living, key)])) as Look['moved'],
  });
  while (world.tick < MOST_YEARS * YEAR_DAYS * TICKS_PER_DAY) {
    for (const v of world.villagers) {
      if (v.id < genes.length) continue;
      genes.push(v.genes);
      parents.push(v.parents);
      generation.push(v.parents ? 1 + (generation[v.parents[0]]! + generation[v.parents[1]]!) / 2 : 0);
      if (!v.parents) continue;
      const [a, b] = [genes[v.parents[0]]!, genes[v.parents[1]]!];
      for (const key of WORKING) {
        add(
          byGenes,
          (scaled(key, middle(a[key])) + scaled(key, middle(b[key]))) / 2,
          scaled(key, middle(v.genes[key])),
        );
        add(byShown[key], (shown(a, key) + shown(b, key)) / 2, shown(v.genes, key));
      }
    }
    const living = world.villagers.filter((v) => v.alive).map((v) => v.id);
    if (living.length < 2) break;
    const from = living.reduce((s, id) => s + generation[id]!, 0) / living.length;
    MARKS.forEach((mark, i) => {
      if (looks[i] === null && from >= mark) looks[i] = look(living);
    });
    if (looks.at(-1)) break;
    for (let i = 0; i < 10 * TICKS_PER_DAY; i++) step(world);
  }
  const living = world.villagers.filter((v) => v.alive).map((v) => v.id);
  return {
    looks,
    passedDown: looks.at(-1) ? passDown(seed, parents, living) : [],
    years: world.tick / TICKS_PER_DAY / YEAR_DAYS,
    people: world.villagers.filter((v) => v.alive).length,
    children: everyone(world).filter((p) => p.parents).length,
    byGenes,
    byShown,
  };
}

const runs = await perSeed(SEEDS, run);

const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
/** Mean over the villages, and how far that may be off by chance. */
const over = (xs: readonly number[]) => {
  const m = mean(xs);
  return { mean: m, error: Math.sqrt(xs.reduce((s, x) => s + (x - m) * (x - m), 0) / (xs.length - 1) / xs.length) };
};
type Over = ReturnType<typeof over>;
const pm = ({ mean: m, error }: Over, digits = 2) => `${m.toFixed(digits)} ± ${error.toFixed(digits)}`;
const pct = (x: number) => `${Math.round(100 * x)}%`;
const points = ({ mean: m, error }: Over) =>
  `${m < 0 ? '−' : '+'}${Math.abs(100 * m).toFixed(1)} ± ${(100 * error).toFixed(1)}`;
const leftOf = (look: Look, keys: readonly GeneKey[]) => mean(keys.map((key) => look.left[key]));
const at = (i: number) => runs.flatMap((r) => r.looks[i] ?? []);
const names: Record<string, string> = { building: 'wood', farming: 'harvesting', foraging: 'scouting' };
const nameOf = (key: GeneKey) =>
  (JOBS as readonly string[]).includes(key)
    ? `Talent for ${names[key] ?? key}`
    : `${key.charAt(0).toUpperCase()}${key.slice(1)}`;

/** Empty if no village got so many generations from the settlers. Then nothing can be said of what is left by then. */
const last = at(MARKS.length - 1);
const none = last.length === 0;
const ended = runs.filter((r) => r.people < 2);
/** The same villages, but every gene passed down by chance alone: averages over the villages, for so many genes. */
const lots = runs.filter((r) => r.passedDown.length > 0).map((r) => r.passedDown);
const byChance = (lots[0] ?? []).map((_, i) => ({
  left: mean(lots.map((lot) => lot[i]!.left)),
  moved: mean(lots.map((lot) => lot[i]!.moved)),
}));
const shareOf = (test: (lot: PassedDown) => boolean) => byChance.filter(test).length / byChance.length;
const inHundred = (share: number) => (share < 0.001 ? 'fewer than 0.1' : (100 * share).toFixed(1));
/** Averages over as many genes at a time as do something. */
const groups = Array.from({ length: Math.floor(byChance.length / WORKING.length) }, (_, i) =>
  mean(byChance.slice(i * WORKING.length, (i + 1) * WORKING.length).map((lot) => lot.left)),
).sort((a, b) => a - b);
const [low, high] = [0.025, 0.975].map((q) => groups[Math.floor(q * groups.length)]!) as [number, number];
const generations = MARKS.at(-1)!;
const lessThanChance = {
  working: over(last.map((l) => leftOf(l, WORKING) - l.chance)),
  silent: over(last.map((l) => leftOf(l, SILENT_GENES) - l.chance)),
};
const expected = 1 - MUTATION_CHANCE;
const genesSlope = over(runs.map((r) => slope(r.byGenes)));
const shownSlope = over(runs.map((r) => mean(WORKING.map((key) => slope(r.byShown[key])))));
const metAlike = Math.abs(genesSlope.mean - expected) <= 0.03;
const metMeasure = Math.abs(lessThanChance.silent.mean) <= 2 * lessThanChance.silent.error;
const metVariety = lessThanChance.working.mean >= -2 * lessThanChance.working.error;

const lines = [
  '# Genes: do children take after their parents, and does a village keep its variety?',
  '',
  `Generated by \`npm run genes\` (engine version ${ENGINE_VERSION}, ${SEEDS.length} seeds \`${SEEDS[0]}\` … \`${SEEDS.at(-1)}\`). Deterministic: rerunning gives the same numbers. Do not edit by hand.`,
  '',
  `Everyone carries two genes for each trait and each hidden talent, and what shows is the middle of the two. A child gets one of each two from either parent, and one gene in ${Math.round(1 / MUTATION_CHANCE)} comes out new. ${SILENT_GENES.length} more genes do nothing. Each village was followed until its people were ${generations} generations from the settlers on average, for ${MOST_YEARS} years at most. ± is the standard error over the villages.`,
  '',
  `**${last.length} of ${SEEDS.length} villages got that far**${none ? '' : `, after ${Math.round(mean(last.map((l) => l.year)))} years on average`}. ${ended.length} had come down to one person or none before that${ended.length === 0 ? '' : `, after ${Math.round(Math.min(...ended.map((r) => r.years)))} to ${Math.round(Math.max(...ended.map((r) => r.years)))} years`}.`,
  '',
  '## Children and their parents',
  '',
  `If the parents' middle is 1 higher, the child's is ${pm(genesSlope)} higher (${runs.reduce((s, r) => s + r.children, 0)} children, traits and talents together). Expected: ${expected.toFixed(2)}, which is 1 but for the new genes. The goal, written down before, was within 0.03 of that: ${metAlike ? 'met' : 'missed'}.`,
  '',
  `Of what shows it is ${pm(shownSlope)}. That is less, as traits and talents have limits that genes don't.`,
  '',
  '| | Child against parents, by what shows |',
  '|---|---|',
  ...WORKING.map((key) => `| ${nameOf(key)} | ${pm(over(runs.map((r) => slope(r.byShown[key]))))} |`),
  '',
  '## Variety',
  '',
  `How much people's genes differ, as a share of how much the settlers' did. In a village this small, variety is lost by chance: some people have many children and others none. What chance leaves is worked out from who had children with whom, not from the genes.`,
  '',
  '| Generations | Villages | Year | People | Traits and talents | Genes that do nothing | What chance leaves |',
  '|---|---|---|---|---|---|---|',
  ...MARKS.flatMap((mark, i) => {
    const looks = at(i);
    if (looks.length === 0) return [];
    const share = (of: (l: Look) => number) => pct(mean(looks.map(of)));
    return [
      `| ${mark} | ${looks.length} | ${Math.round(mean(looks.map((l) => l.year)))} | ${mean(looks.map((l) => l.people)).toFixed(0)} | ${share((l) => leftOf(l, WORKING))} | ${share((l) => leftOf(l, SILENT_GENES))} | ${share((l) => l.chance)} |`,
    ];
  }),
  '',
  ...(none
    ? [
        `The goal, written down before, was that after ${generations} generations no more is lost than chance explains. **It can't be judged: no village lived that long.**`,
        '',
      ]
    : [
        `After ${generations} generations the genes of traits and talents have ${points(lessThanChance.working)} points of variety against what chance leaves, and those that do nothing ${points(lessThanChance.silent)}. The goal, written down before, was that no more is lost than chance explains, within two standard errors: ${metVariety ? 'met' : 'missed'}.${metMeasure ? '' : ' **The genes that do nothing are further from it than that too, so the measure itself is in doubt.**'}`,
        '',
        `Standard errors are a poor measure of this, because most genes lose much and a few keep nearly everything. So ${byChance.length.toLocaleString('en')} more genes were passed down the same family trees by chance alone, with no village around them. Ten of those together keep ${pct(low)} to ${pct(high)} in 95 of 100 cases. Traits and talents kept ${pct(mean(last.map((l) => leftOf(l, WORKING))))}, the ten that do nothing ${pct(mean(last.map((l) => leftOf(l, SILENT_GENES))))}.`,
        '',
        '## Gene by gene',
        '',
        `What became of each in ${generations} generations, on average over the villages, and how many of 100 genes passed down by chance alone would come to keep as little, or move as far either way. With ten genes, one below 10 is to be expected, but none below 1. An average that moves is given in standard deviations of a settler's trait.`,
        '',
        '| | Variety left | Keep as little by chance, of 100 | Average moved by | Move as far by chance, of 100 |',
        '|---|---|---|---|---|',
        ...GENE_KEYS.map((key) => {
          const left = mean(last.map((l) => l.left[key]));
          const moved = mean(last.map((l) => l.moved[key]));
          return `| ${WORKING.includes(key) ? nameOf(key) : `Does nothing, ${SILENT_GENES.indexOf(key as (typeof SILENT_GENES)[number]) + 1}`} | ${pct(left)} | ${inHundred(shareOf((lot) => lot.left <= left))} | ${moved < 0 ? '−' : '+'}${Math.abs(moved).toFixed(2)} | ${inHundred(shareOf((lot) => Math.abs(lot.moved) >= Math.abs(moved)))} |`;
        }),
        '',
      ]),
  '<details><summary>Every village</summary>',
  '',
  `| Seed | Years followed | People at the end | Children | Traits and talents | Do nothing | Chance |`,
  '|---|---|---|---|---|---|---|',
  ...SEEDS.map((seed, i) => {
    const r = runs[i]!;
    const l = r.looks.at(-1);
    const left = l ? [leftOf(l, WORKING), leftOf(l, SILENT_GENES), l.chance].map(pct).join(' | ') : '– | – | –';
    return `| ${seed} | ${Math.round(r.years)} | ${r.people} | ${r.children} | ${left} |`;
  }),
  '',
  '</details>',
  '',
];
writeFileSync(resolve('docs/reports/genes.md'), lines.join('\n'));

const round = (x: number, digits = 2) => Number(x.toFixed(digits));
const summary = {
  villages: last.length,
  of: SEEDS.length,
  generations,
  years: none ? null : Math.round(mean(last.map((l) => l.year))),
  slope: round(genesSlope.mean),
  working: none ? null : round(mean(last.map((l) => leftOf(l, WORKING)))),
  silent: none ? null : round(mean(last.map((l) => leftOf(l, SILENT_GENES)))),
  chance: none ? null : round(mean(last.map((l) => l.chance))),
  /** What ten genes keep by chance alone, in 95 of 100 cases. */
  low: none ? null : round(low),
  high: none ? null : round(high),
  ended: ended.length,
};
writeFileSync(
  resolve('src/generated/genesSummary.ts'),
  `// Generated by \`npm run genes\` (scripts/compare-genes.ts). Do not edit by hand.\nexport const GENES_SUMMARY = ${JSON.stringify(summary, null, 2)} as const;\n`,
);
console.log(lines.join('\n'));
