import { useState } from 'react';
import { CHALLENGES, ENGINE_VERSION, VILLAGER_COUNT } from '../sim';
import { useAppStore } from '../state/store';
import { CHALLENGE_TEXT } from './challenges';
import { bornSinceText, dayOf, interventionText, lossesText } from './describe';
import { dailyLabel, decodeRun, encodeRun, resultText, shareUrl } from './runs';
import { randomSeed } from './seeds';

const pageAddress = () => window.location.origin + window.location.pathname;

/** The link that replays a run, with a button that copies it. The link is also shown, to copy by hand. */
function ShareRun({ url }: { url: string }) {
  const showToast = useAppStore((s) => s.showToast);
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(url).then(
      () => {
        setCopied(true);
        showToast('Link copied');
      },
      () => showToast('Copy the link from the box'),
    );
  };
  return (
    <div className="share-run">
      <label htmlFor="share-link">Share this run</label>
      <div className="share-row">
        <input id="share-link" type="text" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
        <button type="button" onClick={copy}>
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
      <p className="fine-print">
        Whoever opens it watches this exact run: same world, same interventions, same result.
      </p>
    </div>
  );
}

/** A challenge's outcome, built from the world's final state and its intervention log. */
export function EndScreen() {
  const challenge = useAppStore((s) => s.challenge);
  const stats = useAppStore((s) => s.stats);
  const world = useAppStore((s) => s.world);
  const interventions = useAppStore((s) => s.interventions);
  const startWorld = useAppStore((s) => s.startWorld);
  const watching = useAppStore((s) => s.watching);
  const lastResult = useAppStore((s) => s.lastResult);
  const watchRun = useAppStore((s) => s.watchRun);
  if (!challenge || challenge.status === 'playing' || !stats || !world) return null;
  const { kind } = challenge;
  const rules = CHALLENGES[kind];
  const text = CHALLENGE_TEXT[kind];
  const won = challenge.status === 'won';
  const endDay = dayOf((challenge.endTick ?? 1) - 1);
  const daily = dailyLabel(world.seed);
  const run = encodeRun(interventions);
  const born = bornSinceText(stats);
  const recorded =
    !watching && lastResult?.result.seed === world.seed && lastResult.result.challenge === kind ? lastResult : null;
  const bestLog = recorded ? decodeRun(recorded.best.run) : null;
  const bestIsThis = recorded?.best === recorded?.result;

  return (
    <div className="end-screen" role="dialog" aria-modal="true" aria-labelledby="end-title">
      <div className="panel">
        {(watching || daily) && (
          <p className="run-kind">
            {[watching && 'A shared run', daily && `World of the day · ${daily}`].filter(Boolean).join(' · ')}
          </p>
        )}
        <h2 id="end-title">
          {won ? `The village made it through ${text.name}` : `The village fell below ${rules.survivorsNeeded}`}
        </h2>
        <p className="outcome" data-testid="outcome">
          {won
            ? `${stats.survivors} of ${VILLAGER_COUNT} villagers were alive at the end of day ${endDay}.`
            : `On day ${endDay} only ${stats.survivors} of ${VILLAGER_COUNT} were left.`}
        </p>
        {recorded && (
          <p className="personal-best" data-testid="personal-best">
            {recorded.previous === null
              ? 'Your first result on this world.'
              : bestIsThis
                ? `New personal best on this world (before: ${resultText(recorded.previous)}).`
                : `Your best on this world: ${resultText(recorded.best)}.`}
            {daily && ' A new world of the day comes tomorrow.'}
          </p>
        )}
        <dl className="end-facts">
          <dt>Lost</dt>
          <dd>{lossesText(stats.losses)}</dd>
          {born && (
            <>
              <dt>Born</dt>
              <dd data-testid="born-since">{born}</dd>
            </>
          )}
          <dt>Supplies used</dt>
          <dd>
            Food drops {rules.drops - challenge.dropsLeft} of {rules.drops}, {text.burst.plural}{' '}
            {rules.bursts - challenge.burstsLeft} of {rules.bursts}
          </dd>
        </dl>
        <h3>{watching ? 'Their interventions' : 'Your interventions'}</h3>
        {interventions.length === 0 ? (
          <p className="muted">None. The village was left to itself.</p>
        ) : (
          <ol className="events">
            {interventions.map((entry, i) => (
              <li key={i}>{interventionText(entry, world.terrain)}</li>
            ))}
          </ol>
        )}
        {!watching && run !== null && <ShareRun url={shareUrl(pageAddress(), kind, world.seed, run, ENGINE_VERSION)} />}
        <div className="end-actions">
          {/* The dialog takes focus, so keyboard users land on its first action. */}
          <button
            type="button"
            className="primary"
            autoFocus
            onClick={() => startWorld({ kind: 'new', seed: world.seed, mode: kind })}
          >
            {watching ? 'Play this world yourself' : 'Retry this world'}
          </button>
          {recorded && !bestIsThis && bestLog && recorded.best.version === ENGINE_VERSION && (
            <button
              type="button"
              onClick={() =>
                watchRun({ challenge: kind, seed: world.seed, log: bestLog, version: recorded.best.version })
              }
            >
              Watch your best
            </button>
          )}
          <button type="button" onClick={() => startWorld({ kind: 'new', seed: randomSeed(), mode: kind })}>
            New world
          </button>
          <button
            type="button"
            className="link"
            onClick={() => startWorld({ kind: 'latest', mode: 'sandbox', seed: null, fresh: world.seed })}
          >
            Back to the sandbox
          </button>
        </div>
        <p className="fine-print">One simulated scenario: results describe these rules, not real villages.</p>
      </div>
    </div>
  );
}
