import { memo, useMemo, useState, type PointerEvent } from 'react';
import { DEATH_CAUSES, TOPICS, type Chronicle, type DeathCause, type SeasonFigures } from '../sim';
import { niceMax } from './ChartStrip';
import { sinceText } from './chronicleText';
import { TOPIC_WORDS } from './describe';
import { historyOf, yearTicks, type History, type Step } from './history';
import { useWidth } from './useWidth';

interface Series {
  colour: string;
  /** Null where it isn't known. */
  count: (step: Step) => number | null;
  /** What follows the number, for one and for more. */
  words: readonly [string, string];
}
interface Graph {
  title: string;
  /** Lines are how things stood at the end of a step, bars what was counted during it, a share how many of the people. */
  kind: 'line' | 'bars' | 'share';
  series: readonly Series[];
  /** What the table puts before the words. */
  column?: string;
  /** What it began with. */
  start?: (history: History) => number;
}

const MINT = 'var(--mint-muted)';
const CAUSE_COLOURS: Record<DeathCause, string> = {
  starvation: 'var(--series-b)',
  sickness: 'var(--series-c)',
  cold: 'var(--series-a)',
  'old age': 'var(--series-quiet)',
};
const GRAPHS: readonly Graph[] = [
  {
    title: 'People',
    kind: 'line',
    start: (history) => history.founders,
    series: [{ colour: MINT, count: (s) => s.people, words: ['person', 'people'] }],
  },
  {
    title: 'Births',
    kind: 'bars',
    series: [{ colour: MINT, count: (s) => s.births, words: ['born', 'born'] }],
  },
  {
    title: 'Deaths',
    column: 'died ',
    kind: 'bars',
    series: DEATH_CAUSES.map((cause) => ({
      colour: CAUSE_COLOURS[cause],
      count: (s) => s.deaths[cause],
      words: [`of ${cause}`, `of ${cause}`],
    })),
  },
  {
    title: 'Food left',
    kind: 'line',
    series: [
      {
        colour: 'var(--series-amber)',
        count: (s) => s.then && s.then.berries.amber,
        words: ['amber berry', 'amber berries'],
      },
      {
        colour: 'var(--violet)',
        count: (s) => s.then && s.then.berries.violet,
        words: ['violet berry', 'violet berries'],
      },
      { colour: 'var(--series-c)', count: (s) => s.then && s.then.grain, words: ['grain', 'grain'] },
    ],
  },
  {
    title: 'Homes',
    kind: 'line',
    series: [
      { colour: 'var(--series-a)', count: (s) => s.then && s.then.cottages, words: ['cottage', 'cottages'] },
      {
        colour: 'var(--series-b)',
        count: (s) => s.then && s.then.alive - s.then.inCottages,
        words: ['person in a tent', 'people in tents'],
      },
    ],
  },
];
const KNOWLEDGE: readonly Graph[] = TOPICS.map((topic) => ({
  title: TOPIC_WORDS[topic],
  column: 'know of ',
  kind: 'share',
  series: [
    {
      colour: MINT, // The seasons an older version wrote down lack what came later.
      count: (s) => s.then?.knows[topic] ?? null,
      words: ['', ''],
    },
  ],
}));

const BIG = { height: 112, left: 30, right: 6, top: 6, bottom: 18 };
const SMALL = { height: 30, left: 1, right: 6, top: 5, bottom: 1 };

/** Where everything is in a graph this wide. */
function layout({ kind, series, start }: Graph, history: History, width: number) {
  const pad = kind === 'share' ? SMALL : BIG;
  const { steps } = history;
  const step = Math.max(0, width - pad.left - pad.right) / steps.length;
  const heights = steps.map((s) => series.map(({ count }) => count(s) ?? 0));
  const tallest = heights.map((of) => (kind === 'bars' ? of.reduce((a, b) => a + b, 0) : Math.max(...of)));
  const max = kind === 'share' ? 1 : niceMax(Math.max(1, start?.(history) ?? 0, ...tallest));
  const height = pad.height - pad.top - pad.bottom;
  const value = ({ count }: Series, s: Step) => {
    const n = count(s);
    return n !== null && kind === 'share' ? n / Math.max(1, s.people) : n;
  };
  return {
    pad,
    step,
    max,
    value,
    x: (k: number) => pad.left + (k + 0.5) * step,
    y: (v: number) => pad.top + (1 - v / max) * height,
  };
}

const xy = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`;

/** Everything that stays as it is while one moves through time. */
const Marks = memo(function Marks({ graph, history, width }: { graph: Graph; history: History; width: number }) {
  const { pad, step, max, value, x, y } = layout(graph, history, width);
  const { steps } = history;
  const [from, to] = [steps[0]!.year, steps.at(-1)!.year];
  const base = y(0);
  const bar = Math.max(1, Math.min(24, step - (step > 6 ? 2 : 1)));
  return (
    <>
      {(graph.kind === 'share' ? [0, 1] : [0, max / 2, max]).map((t) => (
        <g key={t}>
          <line className="grid" x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} />
          {graph.kind !== 'share' && (
            <text className="tick" x={pad.left - 6} y={y(t)} dy="0.32em" textAnchor="end">
              {t}
            </text>
          )}
        </g>
      ))}
      {graph.kind !== 'share' &&
        yearTicks(from, to, width > 420 ? 6 : 4).map((year) => {
          const its = steps.flatMap((s, k) => (s.year === year ? [k] : []));
          return year === from ? (
            <text key={year} className="tick" x={pad.left} y={pad.height - 4}>
              Year {year}
            </text>
          ) : (
            <text
              key={year}
              className="tick"
              x={(x(its[0]!) + x(its.at(-1)!)) / 2}
              y={pad.height - 4}
              textAnchor="middle"
            >
              {year}
            </text>
          );
        })}
      {graph.kind === 'bars'
        ? steps.map((s, k) => {
            let below = 0;
            return graph.series.map((one) => {
              const n = value(one, s) ?? 0;
              if (n === 0) return null;
              const [bottom, top] = [y(below), y((below += n))];
              return (
                <rect
                  key={`${k} ${one.colour}`}
                  x={x(k) - bar / 2}
                  y={top}
                  width={bar}
                  // A little of the ground shows between one cause and the next.
                  height={Math.max(1, bottom - top - (bottom === base ? 0 : 1))}
                  fill={one.colour}
                />
              );
            });
          })
        : graph.series.map((one) => {
            // What isn't known is before the chronicle, so a line has no holes.
            const first = steps.findIndex((s) => value(one, s) !== null);
            if (first < 0) return null;
            const begin = graph.start ? `${xy(pad.left, y(graph.start(history)))}L` : '';
            const line = `M${begin}${steps
              .slice(first)
              .map((s, k) => xy(x(first + k), y(value(one, s)!)))
              .join('L')}`;
            const left = graph.start ? pad.left : x(first);
            return (
              <g key={one.colour}>
                {graph.series.length === 1 && (
                  <path
                    d={`${line}L${xy(x(steps.length - 1), base)}L${xy(left, base)}Z`}
                    fill={one.colour}
                    opacity={0.12}
                  />
                )}
                <path className="series" d={line} stroke={one.colour} />
              </g>
            );
          })}
    </>
  );
});

function GraphOf({ graph, history, width, picked, onPick }: Shared & { graph: Graph }) {
  const { steps } = history;
  const { pad, step, value, x, y } = layout(graph, history, width);
  const shown = picked ?? steps.length - 1;
  const at = steps[shown]!;
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const from = e.currentTarget.getBoundingClientRect().left + pad.left;
    onPick(Math.max(0, Math.min(steps.length - 1, Math.floor((e.clientX - from) / step))));
  };
  return (
    <figure className="chart">
      <figcaption>
        <strong>{graph.title}</strong>
        {graph.series.map(({ colour, count, words }) => {
          const n = count(at);
          return (
            <span key={colour}>
              {graph.series.length > 1 && <i style={{ background: colour }} />}
              <b>{n ?? '–'}</b> {graph.kind === 'share' ? `of ${at.people}` : words[n === 1 ? 0 : 1]}
            </span>
          );
        })}
      </figcaption>
      {/* The figures of the moment are in the text above, and all of them in the table. */}
      <svg style={{ width, height: pad.height }} aria-hidden="true" onPointerDown={pick} onPointerMove={pick}>
        <Marks graph={graph} history={history} width={width} />
        {picked !== null && <line className="crosshair" x1={x(shown)} x2={x(shown)} y1={pad.top} y2={y(0)} />}
        {graph.kind !== 'bars' &&
          graph.series.map((one) => {
            const v = value(one, at);
            return v === null ? null : (
              <circle key={one.colour} className="end" cx={x(shown)} cy={y(v)} r={4} fill={one.colour} />
            );
          })}
      </svg>
    </figure>
  );
}

function Table({ history: { steps } }: { history: History }) {
  const columns = [...GRAPHS, ...KNOWLEDGE].flatMap(({ title, column = '', series }) =>
    series.map(({ count, words }) => ({ count, name: column + (words[1] || title) })),
  );
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">When</th>
            {columns.map(({ name }) => (
              <th scope="col" key={name}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {steps.map((s) => (
            <tr key={s.title}>
              <th scope="row">{s.title}</th>
              {columns.map(({ name, count }) => (
                <td key={name}>{count(s) ?? '–'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface Shared {
  history: History;
  width: number;
  /** The step whose figures are shown. Null for now. */
  picked: number | null;
  onPick: (step: number) => void;
}

/** Moves through time in all graphs at once, in reach at the bottom. */
export function Slider(props: {
  label: string;
  title: string;
  last: number;
  shown: number;
  onPick: (k: number) => void;
}) {
  return (
    <label className="moment">
      <span>{props.title}</span>
      <input
        type="range"
        aria-label={props.label}
        aria-valuetext={props.title}
        min={0}
        max={props.last}
        value={props.shown}
        onChange={(e) => props.onPick(Number(e.target.value))}
      />
    </label>
  );
}

/** The village's history in graphs, all of which show the same moment. */
export function Graphs({ log, now, firstYearDay }: { log: Chronicle; now: SeasonFigures; firstYearDay: number }) {
  const history = useMemo(() => historyOf(log, now, firstYearDay), [log, now, firstYearDay]);
  const [picked, setPicked] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const [ref, width] = useWidth();

  const { steps, by } = history;
  const last = steps.length - 1;
  const title = picked === null ? `Now · ${steps[last]!.title}` : steps[picked]!.title;
  // The latest step is now, and stays so when another begins.
  const onPick = (step: number) => setPicked(step === last ? null : step);
  const shared = { history, picked, onPick };
  const since = sinceText(log);
  const halves = width > 480;
  return (
    <>
      <p className="muted">
        {by === 'season'
          ? 'Births and deaths are counted over each season. Everything else is how it stood at the end of it.'
          : 'Births and deaths are counted over each year. Everything else is how it stood at the end of it, which is the end of winter.'}
      </p>
      {since && <p className="muted">{since} Food, homes and what people know begin there.</p>}
      <div className="graphs" ref={ref}>
        {width > 0 && GRAPHS.map((graph) => <GraphOf key={graph.title} graph={graph} width={width} {...shared} />)}
        <h3>How many know something of…</h3>
        <div className="small-graphs">
          {width > 0 &&
            KNOWLEDGE.map((graph) => (
              <GraphOf key={graph.title} graph={graph} width={halves ? (width - 20) / 2 : width} {...shared} />
            ))}
        </div>
      </div>
      <details className="chart-table" onToggle={(e) => setAsTable(e.currentTarget.open)}>
        <summary>Show as table</summary>
        {asTable && <Table history={history} />}
      </details>
      <Slider label="Moment to show" title={title} last={last} shown={picked ?? last} onPick={onPick} />
    </>
  );
}
