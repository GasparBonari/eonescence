import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { BranchSample } from '../sim';

type Sample = { a: BranchSample; b: BranchSample };

interface Metric {
  key: keyof BranchSample;
  title: string;
  /** Fixed top of the y-axis, or null to fit the data. */
  max: number | null;
  format: (x: number) => string;
}

const METRICS: Metric[] = [
  { key: 'alive', title: 'People alive', max: null, format: (x) => String(Math.round(x)) },
  { key: 'food', title: 'Food on the map', max: null, format: (x) => String(Math.round(x)) },
  { key: 'hunger', title: 'Mean hunger', max: 100, format: (x) => String(Math.round(x)) },
];

/** Branch names as shown, e.g. { a: 'A · Normal rainfall', b: 'B · Drought' }. */
export type BranchLabels = { a: string; b: string };

const W = 380;
const H = 96;
const PAD = { left: 26, right: 8, top: 8, bottom: 16 };

export function niceMax(value: number): number {
  const steps = [4, 10, 20, 30, 40, 50, 60, 80, 100, 150, 200, 300, 400, 600, 800, 1000];
  return steps.find((s) => s >= value) ?? Math.ceil(value / 500) * 500;
}

function LineChart({
  metric,
  history,
  days,
  labels,
}: {
  metric: Metric;
  history: Sample[];
  days: number;
  labels: BranchLabels;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const values = history.flatMap((s) => [s.a[metric.key], s.b[metric.key]]);
  const max = metric.max ?? niceMax(Math.max(1, ...values));
  const x = (day: number) => PAD.left + (day / days) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - v / max) * (H - PAD.top - PAD.bottom);
  const path = (side: 'a' | 'b') =>
    history
      .map((s, day) => `${day === 0 ? 'M' : 'L'}${x(day).toFixed(1)},${y(s[side][metric.key]).toFixed(1)}`)
      .join('');
  const last = history.length - 1;
  const shown = hover === null ? null : Math.min(hover, last);
  const ticks = [0, max / 2, max];

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const day = Math.round(((px - PAD.left) / (W - PAD.left - PAD.right)) * days);
    setHover(Math.max(0, Math.min(last, day)));
  };
  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const from = shown ?? last;
    setHover(Math.max(0, Math.min(last, from + (e.key === 'ArrowRight' ? 1 : -1))));
  };

  return (
    <figure className="chart">
      <figcaption>{metric.title}</figcaption>
      <div className="chart-plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${metric.title} by day: ${labels.a} ${last >= 0 ? metric.format(history[last]?.a[metric.key] ?? 0) : ''}, ${labels.b} ${last >= 0 ? metric.format(history[last]?.b[metric.key] ?? 0) : ''} on day ${last}. Arrow keys step through days.`}
          tabIndex={0}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHover(null)}
          onFocus={() => setHover(last)}
          onBlur={() => setHover(null)}
          onKeyDown={onKeyDown}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
              <text className="tick" x={PAD.left - 4} y={y(t)} dy="0.32em" textAnchor="end">
                {metric.format(t)}
              </text>
            </g>
          ))}
          <text className="tick" x={PAD.left} y={H - 3}>
            0
          </text>
          <text className="tick" x={W - PAD.right} y={H - 3} textAnchor="end">
            day {days}
          </text>
          {history.length > 1 && (
            <>
              <path className="series a" d={path('a')} />
              <path className="series b" d={path('b')} />
            </>
          )}
          {last >= 0 &&
            (['a', 'b'] as const).map((side) => (
              <circle
                key={side}
                className={`end ${side}`}
                cx={x(last)}
                cy={y(history[last]?.[side][metric.key] ?? 0)}
                r={4}
              />
            ))}
          {shown !== null && (
            <line className="crosshair" x1={x(shown)} x2={x(shown)} y1={PAD.top} y2={H - PAD.bottom} />
          )}
        </svg>
        {shown !== null && history[shown] && (
          <div className="chart-tooltip" style={{ left: `${(x(shown) / W) * 100}%` }} role="status">
            <div className="tooltip-day">Day {shown}</div>
            {(['a', 'b'] as const).map((side) => (
              <div className="tooltip-row" key={side}>
                <span className={`line-key ${side}`} aria-hidden="true" />
                <strong>{metric.format(history[shown]?.[side][metric.key] ?? 0)}</strong>
                <span className="muted">{side.toUpperCase()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </figure>
  );
}

/**
 * Population, food and hunger over time for both branches, plus the same numbers
 * as a table. Compact (phones) shows one chart at a time with a switch.
 */
export function ChartStrip({
  history,
  days,
  labels,
  compact = false,
}: {
  history: Sample[];
  days: number;
  labels: BranchLabels;
  compact?: boolean;
}) {
  const [shown, setShown] = useState<keyof BranchSample>('alive');
  const charts = compact ? METRICS.filter((m) => m.key === shown) : METRICS;
  return (
    <div className="chart-strip">
      <div className="chart-legend" aria-hidden="true">
        {(['a', 'b'] as const).map((side) => (
          <span key={side}>
            <span className={`line-key ${side}`} /> {labels[side]}
          </span>
        ))}
      </div>
      {compact && (
        <div className="segmented chart-switch" role="group" aria-label="Chart to show">
          {METRICS.map((m) => (
            <button key={m.key} type="button" aria-pressed={shown === m.key} onClick={() => setShown(m.key)}>
              {m.title}
            </button>
          ))}
        </div>
      )}
      <div className="charts">
        {charts.map((m) => (
          <LineChart key={m.key} metric={m} history={history} days={days} labels={labels} />
        ))}
      </div>
      <details className="chart-table">
        <summary>Show as table</summary>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Day</th>
                {METRICS.map((m) =>
                  (['a', 'b'] as const).map((side) => (
                    <th scope="col" key={`${m.key}-${side}`}>
                      {m.title} ({side.toUpperCase()})
                    </th>
                  )),
                )}
              </tr>
            </thead>
            <tbody>
              {history.map((s, day) => (
                <tr key={day}>
                  <th scope="row">{day}</th>
                  {METRICS.map((m) =>
                    (['a', 'b'] as const).map((side) => <td key={`${m.key}-${side}`}>{m.format(s[side][m.key])}</td>),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
