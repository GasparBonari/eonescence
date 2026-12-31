import { EXPERIMENT_SCENARIOS, TICKS_PER_DAY, type WorldStats } from '../sim';
import { SPLIT_MIN_WIDTH } from '../scene/ExperimentBranch';
import { useAppStore } from '../state/store';
import { ChartStrip, type BranchLabels } from './ChartStrip';
import { SCENARIO_TEXT, experimentSummary, sharedWeatherText } from './experimentText';
import { PeopleIcon } from './icons';
import { useWindowWidth } from './useWindowWidth';

function food(stats: WorldStats): number {
  return stats.food.amber + stats.food.violet + stats.food.drop + stats.food.fish;
}

function BranchLabel({ side, stats, labels }: { side: 'a' | 'b'; stats: WorldStats; labels: BranchLabels }) {
  return (
    <div className={`branch-label ${side}`} data-testid={`branch-${side}`}>
      <strong>
        <span className={`line-key ${side}`} aria-hidden="true" /> {labels[side]}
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
  const scenario = useAppStore((s) => s.experimentScenario);
  const chooseScenario = useAppStore((s) => s.chooseScenario);
  const leave = useAppStore((s) => s.leaveExperiment);
  const width = useWindowWidth();
  const split = width >= SPLIT_MIN_WIDTH && !slow;
  const picker = (
    <div className="segmented scenario-picker" role="group" aria-label="What to compare">
      {EXPERIMENT_SCENARIOS.map((s) => (
        <button key={s} type="button" aria-pressed={scenario === s} onClick={() => chooseScenario(s)}>
          {SCENARIO_TEXT[s].option}
        </button>
      ))}
    </div>
  );
  if (!experiment)
    return (
      <section className="experiment-panel panel" aria-label="Experiment">
        <div className="experiment-head">
          <h2>{SCENARIO_TEXT[scenario].title}</h2>
          {picker}
        </div>
        <p className="muted">Forking the world…</p>
      </section>
    );
  const text = SCENARIO_TEXT[experiment.scenario];
  const labels: BranchLabels = { a: `A · ${text.a}`, b: `B · ${text.b}` };

  const days = experiment.totalTicks / TICKS_PER_DAY;
  const daysRun = Math.floor(experiment.ticksRun / TICKS_PER_DAY);
  const done = experiment.ticksRun >= experiment.totalTicks;

  return (
    <>
      {split ? (
        <div className="branch-labels">
          <BranchLabel side="a" stats={experiment.a} labels={labels} />
          <BranchLabel side="b" stats={experiment.b} labels={labels} />
        </div>
      ) : (
        <div className="branch-labels single">
          <BranchLabel side={side} stats={experiment[side]} labels={labels} />
          <div className="segmented" role="group" aria-label="Which world to show">
            {(['a', 'b'] as const).map((s) => (
              <button key={s} type="button" aria-pressed={side === s} onClick={() => setSide(s)}>
                {labels[s]}
              </button>
            ))}
          </div>
        </div>
      )}
      <section className="experiment-panel panel" aria-label="Experiment">
        <div className="experiment-head">
          <h2>{text.title}</h2>
          {picker}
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
        <p className="experiment-differs">
          {text.differs}
          {sharedWeatherText(experiment.scenario, experiment.a.weather)}
        </p>
        <p className="experiment-summary" data-testid="experiment-summary">
          {experimentSummary(experiment.history, done)}
        </p>
        <ChartStrip history={experiment.history} days={days} labels={labels} compact={width < SPLIT_MIN_WIDTH} />
        <p className="fine-print">
          One simulated run: both copies start from day {experiment.forkDay} of this world and follow the same rules
          apart from the one difference above. Forking another world, or this one on another day, can turn out
          differently. Results describe these rules, not real societies. Your own world waits, unchanged.
          {slow && ' Showing one world at a time: the side-by-side view ran below 30 frames per second.'}
        </p>
      </section>
    </>
  );
}
