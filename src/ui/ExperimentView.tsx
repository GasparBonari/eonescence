import { TICKS_PER_DAY, type WorldStats } from '../sim';
import { SPLIT_MIN_WIDTH } from '../scene/ExperimentBranch';
import { useAppStore } from '../state/store';
import { BRANCH_LABELS, ChartStrip } from './ChartStrip';
import { PeopleIcon } from './icons';
import { useWindowWidth } from './useWindowWidth';

function food(stats: WorldStats): number {
  return stats.food.amber + stats.food.violet + stats.food.drop;
}

function BranchLabel({ side, stats }: { side: 'a' | 'b'; stats: WorldStats }) {
  return (
    <div className={`branch-label ${side}`} data-testid={`branch-${side}`}>
      <strong>
        <span className={`line-key ${side}`} aria-hidden="true" /> {BRANCH_LABELS[side]}
      </strong>
      <span>
        <PeopleIcon /> {stats.alive} people · {food(stats)} food
      </span>
    </div>
  );
}

/** What if it never rained? Two branches of one world, side by side, with a chart strip. */
export function ExperimentView() {
  const experiment = useAppStore((s) => s.experiment);
  const side = useAppStore((s) => s.experimentSide);
  const slow = useAppStore((s) => s.experimentSlow);
  const setSide = useAppStore((s) => s.setExperimentSide);
  const restart = useAppStore((s) => s.restartExperiment);
  const leave = useAppStore((s) => s.leaveExperiment);
  const width = useWindowWidth();
  const split = width >= SPLIT_MIN_WIDTH && !slow;
  if (!experiment) return <p className="experiment-loading panel">Forking the world…</p>;

  const days = experiment.totalTicks / TICKS_PER_DAY;
  const daysRun = Math.floor(experiment.ticksRun / TICKS_PER_DAY);
  const done = experiment.ticksRun >= experiment.totalTicks;

  return (
    <>
      {split ? (
        <div className="branch-labels">
          <BranchLabel side="a" stats={experiment.a} />
          <BranchLabel side="b" stats={experiment.b} />
        </div>
      ) : (
        <div className="branch-labels single">
          <BranchLabel side={side} stats={experiment[side]} />
          <div className="segmented" role="group" aria-label="Which world to show">
            {(['a', 'b'] as const).map((s) => (
              <button key={s} type="button" aria-pressed={side === s} onClick={() => setSide(s)}>
                {s === 'a' ? 'A · Rain' : 'B · Drought'}
              </button>
            ))}
          </div>
        </div>
      )}
      <section className="experiment-panel panel" aria-label="Experiment">
        <div className="experiment-head">
          <h2>What if it never rained?</h2>
          <div className="progress" data-testid="experiment-progress">
            <div
              className="bar"
              role="progressbar"
              aria-label="Days run"
              aria-valuemin={0}
              aria-valuemax={days}
              aria-valuenow={daysRun}
              data-ticks={experiment.ticksRun}
            >
              <div className="fill" style={{ width: `${(experiment.ticksRun / experiment.totalTicks) * 100}%` }} />
            </div>
            <span>{done ? `Finished: ${days} days` : `Day ${daysRun} of ${days}`}</span>
          </div>
          <div className="experiment-actions">
            <button type="button" onClick={restart}>
              Restart both
            </button>
            <button type="button" className="link" onClick={leave}>
              Back to the world
            </button>
          </div>
        </div>
        <ChartStrip history={experiment.history} days={days} compact={width < SPLIT_MIN_WIDTH} />
        <p className="fine-print">
          One simulated scenario: both copies start from day {experiment.forkDay} of this world and follow the same
          rules; only the weather differs. Results describe these rules, not real societies. Your own world waits,
          unchanged.
          {slow && ' Showing one world at a time: the side-by-side view ran below 30 frames per second.'}
        </p>
      </section>
    </>
  );
}
