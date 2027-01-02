import { memo, useMemo, useState, type PointerEvent } from 'react';
import { generationsOf, NO_MORE_THAN_CHANCE, type Generation, type Traits } from '../sim';
import { useAppStore } from '../state/store';
import { TRAITS } from './CreateVillager';
import { averageText, changeText, movedText, tooFewText, verdictText } from './evolutionText';
import { Slider } from './Graphs';
import { yearTicks } from './history';
import { useWidth } from './useWidth';

const PAD = { height: 92, left: 32, right: 8, top: 6, bottom: 18 };

interface Shared {
  generations: readonly Generation[];
  width: number;
  /** The furthest anything goes from the settlers, in any graph: all have the same scale. */
  reach: number;
}
type Marked = Shared & { trait: keyof Traits };

/** Where chance alone would have a trait, as the change since the settlers: the middle, and how far to each side. */
const byChance = ([settlers]: readonly Generation[], g: Generation, trait: keyof Traits) => ({
  middle: g.expected[trait] - settlers!.traits[trait],
  far: NO_MORE_THAN_CHANCE * g.chance,
});
const changed = ([settlers]: readonly Generation[], g: Generation, trait: keyof Traits) =>
  g.traits[trait] - settlers!.traits[trait];

function furthest(generations: readonly Generation[]) {
  const all = generations.flatMap((g) =>
    TRAITS.flatMap(({ key }) => {
      const { middle, far } = byChance(generations, g, key);
      return [changed(generations, g, key), Math.abs(middle) + far, ...g.silent.map((gone) => middle + gone)];
    }),
  );
  return all.reduce((most, x) => Math.max(most, Math.abs(x)), 0.1);
}

function layout({ generations, width, reach }: Shared) {
  const last = generations.at(-1)!.number;
  const across = Math.max(0, width - PAD.left - PAD.right);
  const half = (PAD.height - PAD.top - PAD.bottom) / 2;
  return {
    last,
    x: (number: number) => PAD.left + (number / last) * across,
    y: (change: number) => PAD.top + half * (1 - change / reach),
  };
}

/** Everything that stays as it is while one moves through the generations. */
const Marks = memo(function Marks({ trait, ...shared }: Marked) {
  const { generations, width, reach } = shared;
  const { last, x, y } = layout(shared);
  const path = (of: (g: Generation) => number) =>
    generations.map((g) => `${x(g.number).toFixed(1)},${y(of(g)).toFixed(1)}`);
  const edge = (side: 1 | -1) =>
    path((g) => {
      const { middle, far } = byChance(generations, g, trait);
      return middle + side * far;
    });
  const tick = [1, 0.5, 0.2, 0.1].find((t) => t <= reach)!;
  return (
    <>
      <path className="by-chance" d={`M${[...edge(1), ...edge(-1).reverse()].join('L')}Z`} />
      {[tick, 0, -tick].map((t) => (
        <g key={t}>
          <line className="grid" x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} />
          <text className="tick" x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end">
            {changeText(t, 1)}
          </text>
        </g>
      ))}
      {yearTicks(0, last, 5).map((number) => (
        <text
          key={number}
          className="tick"
          x={x(number)}
          y={PAD.height - 4}
          textAnchor={number === 0 ? 'start' : number === last ? 'end' : 'middle'}
        >
          {number === 0 ? 'Settlers' : number}
        </text>
      ))}
      {generations[0]!.silent.map((_, k) => (
        <path
          key={k}
          className="silent"
          d={`M${path((g) => byChance(generations, g, trait).middle + g.silent[k]!).join('L')}`}
        />
      ))}
      <path
        className="series"
        d={`M${path((g) => changed(generations, g, trait)).join('L')}`}
        stroke="var(--mint-muted)"
      />
    </>
  );
});

function TraitGraph({
  label,
  shown,
  onPick,
  ...marked
}: Marked & { label: string; shown: number; onPick: (k: number) => void }) {
  const { generations, trait, width } = marked;
  const at = generations[shown]!;
  const { x, y } = layout(marked);
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const across = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const away = generations.map((g) => Math.abs(x(g.number) - across));
    onPick(away.indexOf(Math.min(...away)));
  };
  const verdict = verdictText(at, trait);
  return (
    <figure className="chart">
      <figcaption>
        <strong>{label}</strong>
        <span>
          <b>{averageText(at.traits[trait])}</b> {verdict === 'more than chance' ? <b>{verdict}</b> : verdict}
        </span>
      </figcaption>
      {/* The figures of the generation are in the text above, and all of them in the table. */}
      <svg style={{ width, height: PAD.height }} aria-hidden="true" onPointerDown={pick} onPointerMove={pick}>
        <Marks {...marked} />
        <line className="crosshair" x1={x(at.number)} x2={x(at.number)} y1={PAD.top} y2={PAD.height - PAD.bottom} />
        <circle
          className="end"
          cx={x(at.number)}
          cy={y(changed(generations, at, trait))}
          r={4}
          fill="var(--mint-muted)"
        />
      </svg>
    </figure>
  );
}

function Table({ generations }: { generations: readonly Generation[] }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Generation</th>
            <th scope="col">people</th>
            {TRAITS.map(({ key, label }) => (
              <th scope="col" key={key}>
                {label.toLowerCase()}
              </th>
            ))}
            <th scope="col">genes that do nothing</th>
            <th scope="col">chance, up to</th>
          </tr>
        </thead>
        <tbody>
          {generations.map((g) => (
            <tr key={g.number}>
              <th scope="row">{g.number || 'Settlers'}</th>
              <td>{g.born}</td>
              {TRAITS.map(({ key }) => (
                <td key={key}>
                  {averageText(g.traits[key])}
                  {verdictText(g, key) === 'more than chance' && ' (more than chance)'}
                </td>
              ))}
              <td>
                {changeText(Math.min(...g.silent))} to {changeText(Math.max(...g.silent))}
              </td>
              <td>±{(NO_MORE_THAN_CHANCE * g.chance).toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** How the traits people are born with change over the generations, beside genes that do nothing. */
export function Evolution() {
  const people = useAppStore((s) => s.world!.villagers);
  const seed = useAppStore((s) => s.world!.seed);
  const generations = useMemo(() => generationsOf(seed, people), [seed, people]);
  if (generations.length < 2) return <p className="muted">{tooFewText(people.filter((p) => p.parents).length)}</p>;
  return <Told generations={generations} added={people.some((p) => p.created)} />;
}

function Told({ generations, added }: { generations: readonly Generation[]; added: boolean }) {
  const reach = useMemo(() => furthest(generations), [generations]);
  const [picked, setPicked] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const [ref, width] = useWidth();
  const last = generations.length - 1;

  const shown = Math.min(picked ?? last, last);
  const at = generations[shown]!;
  // The latest generation stays the one shown when another begins.
  const onPick = (k: number) => setPicked(k === last ? null : k);
  const title = at.number === 0 ? `Settlers · ${at.born} people` : `Generation ${at.number} · ${at.born} born`;
  const columns = width > 480 ? 2 : 1;
  const shared = { generations, reach, shown, onPick, width: (width - 20 * (columns - 1)) / columns };
  return (
    <>
      <p data-testid="moved">{movedText(generations, at)}</p>
      <p className="muted">
        Children take after their parents, so a trait becomes more common if those with more of it have more children.
        But among so few people chance moves every trait too. So each is shown beside ten genes that do nothing, handed
        down the same family tree.
      </p>
      <div className="chart-legend evolution-legend">
        <span>
          <i style={{ background: 'var(--mint-muted)' }} /> the trait, on average
        </span>
        <span>
          <i className="silent" /> genes that do nothing
        </span>
        <span>
          <i className="by-chance" /> as far as chance goes
        </span>
      </div>
      <div className="graphs" ref={ref}>
        <div className="small-graphs">
          {width > 0 && TRAITS.map(({ key, label }) => <TraitGraph key={key} trait={key} label={label} {...shared} />)}
        </div>
      </div>
      <p className="muted">
        Graphs show the change since the settlers. In 99 of 100 valleys, chance keeps all ten traits inside the shaded
        part. A trait that stays inside may still make a difference to who lives and who has children: one valley may
        have too few people to show it.
      </p>
      {added && (
        <p className="muted">
          Whoever you add brings the traits you chose. What their children have from them doesn&apos;t count as a
          change: the shaded part moves along with it.
        </p>
      )}
      <details className="chart-table" onToggle={(e) => setAsTable(e.currentTarget.open)}>
        <summary>Show as table</summary>
        {asTable && <Table generations={generations} />}
      </details>
      <Slider label="Generation to show" title={title} last={last} shown={shown} onPick={onPick} />
    </>
  );
}
