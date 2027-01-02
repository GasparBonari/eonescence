/**
 * Do people's traits change more than chance alone would take them, and does
 * the climate decide which? Follows villages for 100 years in a mild and a
 * harsh climate and adds up what happened in all of them: chance pushes each
 * another way, selection all of them the same. Ten genes that do nothing go
 * through the same sum. Writes docs/reports/evolution.md.
 *
 *   npm run evolution                  # 12 villages of 100 years in each climate
 *   npm run evolution -- grow 4 20     # tries it on 4 others in each, for 20 years, writes nothing
 *
 * Deterministic, like the other reports.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  changeOver,
  createWorld,
  ENGINE_VERSION,
  everyone,
  generationsOf,
  SEASON_RULES,
  SILENT_GENES,
  step,
  TICKS_PER_DAY,
  TRAIT_KEYS,
  YEAR_DAYS,
  type Generation,
  type Traits,
} from '../src/sim';
import { perSeed } from './per-seed';

const [name = 'evolution', count = '12', years = '100'] = process.argv.slice(2);
const YEARS = Number(years);
/** How much more warmth the cold takes, and how many more days lie between one spell of bad weather and the next. */
const CLIMATES = { mild: { cold: 0.9, apart: 1 }, harsh: { cold: 1.1, apart: -1 } };
type Climate = keyof typeof CLIMATES;
const BOTH = Object.keys(CLIMATES) as Climate[];
const seedsOf = (climate: Climate) => Array.from({ length: Number(count) }, (_, i) => `${name}-${climate}-${i + 1}`);
/** Three questions for each of ten traits. With so many standard deviations 5 reports in 100 are wrong about any of the 30. */
const MORE_THAN_CHANCE = 3.15;

interface Run {
  /** The last generation of which enough were born. The settlers themselves if no other was. */
  last: Generation;
  /** Years until at most one was left, or all of them. */
  years: number;
  people: number;
  ever: number;
}

function run(seed: string): Run {
  const { cold, apart } = CLIMATES[BOTH.find((climate) => seed.includes(`-${climate}-`))!];
  // Every village has a process of its own (per-seed.ts), so this changes the weather of no other.
  for (const rules of Object.values(SEASON_RULES)) {
    rules.coldLoss *= cold;
    rules.gapDays = [rules.gapDays[0] + apart, rules.gapDays[1] + apart];
  }
  const world = createWorld(seed, { land: 'part' });
  const living = () => world.villagers.filter((v) => v.alive).length;
  while (world.tick < YEARS * YEAR_DAYS * TICKS_PER_DAY && living() > 1)
    for (let i = 0; i < TICKS_PER_DAY; i++) step(world);
  return {
    last: generationsOf(seed, everyone(world)).at(-1)!,
    years: world.tick / TICKS_PER_DAY / YEAR_DAYS,
    people: living(),
    ever: everyone(world).length,
  };
}

const SEEDS = BOTH.flatMap(seedsOf);
const all = await perSeed(SEEDS, run);
const runs = Object.fromEntries(
  BOTH.map((climate, i) => [climate, all.slice(i * Number(count), (i + 1) * Number(count))]),
) as Record<Climate, Run[]>;

type Change = ReturnType<typeof changeOver>;
const over = (climate: Climate, gone: (g: Generation) => number) =>
  changeOver(
    runs[climate].map((r) => r.last),
    gone,
  );
const between = (mild: Change, harsh: Change): Change => ({
  change: harsh.change - mild.change,
  chance: Math.sqrt(mild.chance * mild.chance + harsh.chance * harsh.chance),
});
const rowOf = (gone: (g: Generation) => number) => {
  const [mild, harsh] = [over('mild', gone), over('harsh', gone)];
  return { mild, harsh, difference: between(mild, harsh) };
};
type Column = 'mild' | 'harsh' | 'difference';
const COLUMNS: readonly Column[] = ['mild', 'harsh', 'difference'];
const traits = TRAIT_KEYS.map((key) => ({
  key,
  ...rowOf((g) => g.traits[key] - g.expected[key]),
}));
const silent = SILENT_GENES.map((_, k) => rowOf((g) => g.silent[k]!));

const beyond = ({ change, chance }: Change) => Math.abs(change) > MORE_THAN_CHANCE * chance;
const signed = (x: number) => `${x < 0 ? '−' : '+'}${Math.abs(x).toFixed(3)}`;
const cell = (c: Change) => {
  const text = `${signed(c.change)} ± ${c.chance.toFixed(3)}`;
  return beyond(c) ? `**${text}**` : text;
};
const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const nameOf = (key: keyof Traits) =>
  ({ coldResistance: 'resistance to cold', illnessResistance: 'resistance to illness' })[key as string] ?? key;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const list = (texts: readonly string[]) =>
  texts.length < 2 ? texts.join('') : `${texts.slice(0, -1).join(', ')} and ${texts.at(-1)}`;

const moves = (column: 'mild' | 'harsh') => {
  const moved = traits.filter((t) => beyond(t[column]));
  const way = (up: boolean) => moved.filter((t) => t[column].change > 0 === up).map((t) => nameOf(t.key));
  return [
    ...(way(true).length > 0 ? [`${list(way(true))} rose`] : []),
    ...(way(false).length > 0 ? [`${list(way(false))} fell`] : []),
  ].join(' and ');
};
const said = BOTH.every((climate) => moves(climate) === '')
  ? 'In neither climate did any trait move further than chance alone could have taken it.'
  : BOTH.map((climate) =>
      moves(climate)
        ? `In the ${climate} climate ${moves(climate)} by more than chance.`
        : `In the ${climate} climate no trait moved further than chance alone could have taken it.`,
    ).join(' ');
/** The smallest change that would have shown. */
const least = (climate: Climate) => (MORE_THAN_CHANCE * traits[0]![climate].chance).toFixed(2);
const differing = traits.filter((t) => beyond(t.difference)).map((t) => nameOf(t.key));
const wrong = silent.flatMap((row) => COLUMNS.filter((column) => beyond(row[column])));
const cold = traits.find((t) => t.key === 'coldResistance')!;
const expected = beyond(cold.harsh) && cold.harsh.change > 0 && beyond(cold.difference) && cold.difference.change > 0;

const about = (climate: Climate) => {
  const its = runs[climate];
  const lasted = its.filter((r) => r.people > 1);
  return `| ${capital(climate)} | ${lasted.length} of ${its.length} | ${lasted.length > 0 ? mean(lasted.map((r) => r.people)).toFixed(0) : '–'} | ${mean(its.map((r) => r.last.number)).toFixed(1)} | ${its.filter((r) => r.last.number >= 10).length} |`;
};

const lines = [
  '# Evolution: do traits change more than chance alone would take them?',
  '',
  `Generated by \`npm run evolution\` (engine version ${ENGINE_VERSION}, ${count} seeds \`${name}-mild-1\` … and as many \`${name}-harsh-1\` …). Deterministic: rerunning gives the same numbers. Do not edit by hand.`,
  '',
  `**${said}** ${differing.length > 0 ? `The climate made a difference to ${list(differing)}.` : 'No trait differs between the climates by more than chance.'}${wrong.length > 0 ? ' **But a gene that does nothing came out as more than chance as well, so this report is itself in doubt.**' : ''}`,
  '',
  `Written down before: resistance to cold would rise in the harsh climate, and more than in the mild one. ${expected ? 'It did.' : 'This report doesn’t show that.'}`,
  '',
  '## The villages',
  '',
  `Each began with 50 settlers in the smaller valley of the challenges and was followed for ${YEARS} years, or until at most one was left. Nobody came from outside. In the mild climate the cold takes ${Math.round(100 * (1 - CLIMATES.mild.cold))}% less warmth than in the app, and a day more lies between one spell of bad weather and the next. In the harsh one it takes ${Math.round(100 * (CLIMATES.harsh.cold - 1))}% more, and it is a day less.`,
  '',
  '| Climate | Still there at the end | People in those | Generations, on average | Villages with ten or more |',
  '|---|---|---|---|---|',
  ...BOTH.map(about),
  '',
  '## Trait by trait',
  '',
  `How much the average of a trait changed in ten generations, where 1 is usual and settlers have 0.6 to 1.4. What counts is how far it is from what chance makes of it on average, in the last generation of which ten or more were born. A village counts for more the more generations it has and the less chance can do in it. A change of less than ${least('mild')} in the mild climate, or ${least('harsh')} in the harsh one, would not have shown. ± is how far chance alone takes it (a standard deviation, worked out from who had children with whom). **Bold** is more than chance: ${MORE_THAN_CHANCE} times that. So wide a margin keeps 95 of 100 reports free of any false claim among the 30 here.`,
  '',
  '| | Mild | Harsh | Harsh against mild |',
  '|---|---|---|---|',
  ...traits.map((t) => `| ${capital(nameOf(t.key))} | ${COLUMNS.map((column) => cell(t[column])).join(' | ')} |`),
  ...silent.map((t, k) => `| Does nothing, ${k + 1} | ${COLUMNS.map((column) => cell(t[column])).join(' | ')} |`),
  '',
  '<details><summary>Every village</summary>',
  '',
  '| Seed | Years | People at the end | Ever lived | Generations |',
  '|---|---|---|---|---|',
  ...SEEDS.map((seed, i) => {
    const r = all[i]!;
    return `| ${seed} | ${Math.round(r.years)} | ${r.people} | ${r.ever} | ${r.last.number} |`;
  }),
  '',
  '</details>',
  '',
];
console.log(lines.join('\n'));
// Only the report's own villages make the report.
if (process.argv.length <= 2) writeFileSync(resolve('docs/reports/evolution.md'), lines.join('\n'));
