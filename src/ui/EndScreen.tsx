import { CHALLENGE_DROPS, CHALLENGE_RAIN_BURSTS, CHALLENGE_SURVIVORS_NEEDED } from '../sim';
import { useAppStore } from '../state/store';
import { dayOf, interventionText, lossesText } from './describe';
import { randomSeed } from './seeds';

/** The Long Dry's outcome, built from the world's final state and its intervention log. */
export function EndScreen() {
  const challenge = useAppStore((s) => s.challenge);
  const stats = useAppStore((s) => s.stats);
  const world = useAppStore((s) => s.world);
  const interventions = useAppStore((s) => s.interventions);
  const startWorld = useAppStore((s) => s.startWorld);
  if (!challenge || challenge.status === 'playing' || !stats || !world) return null;
  const won = challenge.status === 'won';
  const endDay = dayOf((challenge.endTick ?? 1) - 1);

  return (
    <div className="end-screen" role="dialog" aria-modal="true" aria-labelledby="end-title">
      <div className="panel">
        <h2 id="end-title">
          {won ? 'Riverbend made it through The Long Dry' : `Riverbend fell below ${CHALLENGE_SURVIVORS_NEEDED}`}
        </h2>
        <p className="outcome" data-testid="outcome">
          {won
            ? `${stats.alive} of ${stats.total} villagers were alive at the end of day ${endDay}.`
            : `On day ${endDay} only ${stats.alive} of ${stats.total} were left.`}
        </p>
        <dl className="end-facts">
          <dt>Lost</dt>
          <dd>{lossesText(stats.losses)}</dd>
          <dt>Supplies used</dt>
          <dd>
            Food drops {CHALLENGE_DROPS - challenge.dropsLeft} of {CHALLENGE_DROPS}, rain bursts{' '}
            {CHALLENGE_RAIN_BURSTS - challenge.rainBurstsLeft} of {CHALLENGE_RAIN_BURSTS}
          </dd>
        </dl>
        <h3>Your interventions</h3>
        {interventions.length === 0 ? (
          <p className="muted">None. The village was left to itself.</p>
        ) : (
          <ol className="events">
            {interventions.map((entry, i) => (
              <li key={i}>{interventionText(entry, world.terrain)}</li>
            ))}
          </ol>
        )}
        <div className="end-actions">
          {/* The dialog takes focus, so keyboard users land on its first action. */}
          <button type="button" className="primary" autoFocus onClick={() => startWorld(world.seed, 'challenge')}>
            Retry this world
          </button>
          <button type="button" onClick={() => startWorld(randomSeed(), 'challenge')}>
            New world
          </button>
          <button type="button" className="link" onClick={() => startWorld(world.seed, 'sandbox')}>
            Back to the sandbox
          </button>
        </div>
        <p className="fine-print">One simulated scenario: results describe these rules, not real villages.</p>
      </div>
    </div>
  );
}
