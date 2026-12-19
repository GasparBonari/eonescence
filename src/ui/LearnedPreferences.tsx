import { useId, useState } from 'react';
import { FORAGE_ACTIONS, HUNGER_BANDS, hungerBand, type HungerBand } from '../sim';
import type { VillagerDetail } from '../worker/protocol';
import {
  ACTION_LABELS,
  BAND_LABELS,
  BAND_RANGES,
  berryRecord,
  choiceText,
  dayOf,
  preferenceSummary,
  signed,
  updateText,
} from './describe';
import { HowItLearnsButton } from './HowItLearns';

/** Bars never get shorter than this scale, so small early values don't fill the bar. */
const MIN_SCALE = 2;

/**
 * What the villager has learned, in words first: a summary sentence, one
 * diverging bar per option (left worse, right better), its last food choice and
 * its latest lesson from a neighbour. Everything is read from the simulation.
 * Remount per villager (key) so the hunger level switch starts at "now".
 */
export function LearnedPreferences({
  name,
  detail,
  nameOf,
}: {
  name: string;
  detail: VillagerDetail;
  nameOf: (id: number) => string;
}) {
  const headingId = useId();
  const learning = detail.learning;
  const { values, tries, seen, lastDecision, pending, updates, lastSeen, eaten } = learning;
  const now = hungerBand(detail.hunger);
  const [picked, setPicked] = useState<HungerBand | null>(null);
  const band = picked ?? now;

  // One scale for both hunger levels, so switching between them compares like with like.
  const scale = Math.max(
    MIN_SCALE,
    ...HUNGER_BANDS.flatMap((b) =>
      FORAGE_ACTIONS.filter((a) => tries[b][a] + seen[b][a] > 0).map((a) => Math.abs(values[b][a])),
    ),
  );
  const ownTrips = FORAGE_ACTIONS.reduce((n, a) => n + tries[band][a], 0);
  const mealsSeen = FORAGE_ACTIONS.reduce((n, a) => n + seen[band][a], 0);

  const last = updates.at(-1);
  // The newest own update belongs to the last decision only if it came after it.
  const outcome = lastDecision && !pending && last && last.tick >= lastDecision.tick ? updateText(last) : null;
  const choice = lastDecision ? choiceText(name, lastDecision) : null;
  const fromNeighbour = lastSeen ? updateText(lastSeen, nameOf) : null;

  return (
    <section aria-labelledby={headingId} data-testid="learned">
      <div className="section-head">
        <h3 id={headingId}>What {name} has learned</h3>
        <HowItLearnsButton className="link small" />
      </div>
      <p className="learned-summary">{preferenceSummary(name, band, learning)}</p>

      <div className="band-switch" role="group" aria-label="Hunger level">
        {HUNGER_BANDS.map((b) => (
          <button key={b} type="button" aria-pressed={b === band} title={BAND_RANGES[b]} onClick={() => setPicked(b)}>
            {BAND_LABELS[b]}
            {b === now && detail.alive ? ' · now' : ''}
          </button>
        ))}
      </div>

      <ul className="prefs">
        {FORAGE_ACTIONS.map((a) => {
          const own = tries[band][a];
          const watched = seen[band][a];
          const tried = own + watched > 0;
          const v = values[band][a];
          const width = tried ? (Math.min(Math.abs(v), scale) / scale) * 50 : 0;
          const note =
            a === 'explore'
              ? own > 0
                ? `Tried ${own} ${own === 1 ? 'time' : 'times'} at this hunger level`
                : 'Not tried at this hunger level'
              : berryRecord(eaten[a], watched);
          return (
            <li
              key={a}
              className="pref"
              title={
                tried
                  ? `Learned from ${own} own ${own === 1 ? 'trip' : 'trips'}${a === 'explore' ? '' : ` and ${watched} neighbours' meals seen`}`
                  : 'Not tried yet: counts as 0'
              }
            >
              <span className="pref-name">
                {a !== 'explore' && <span className={`dot ${a}`} aria-hidden="true" />}
                {ACTION_LABELS[a]}
              </span>
              <span className="pref-bar" aria-hidden="true">
                {width > 0 && (
                  <span
                    className={v >= 0 ? 'pos' : 'neg'}
                    style={v >= 0 ? { left: '50%', width: `${width}%` } : { right: '50%', width: `${width}%` }}
                  />
                )}
              </span>
              <span className="pref-value">{tried ? signed(v) : '–'}</span>
              <span className="pref-note">{note}</span>
            </li>
          );
        })}
      </ul>
      <p className="fine-print">
        Bars show what {name} expects each choice to bring at this hunger level: right is better, left is worse. From{' '}
        {ownTrips} of its own {ownTrips === 1 ? 'trip' : 'trips'} and {mealsSeen} neighbours&apos;{' '}
        {mealsSeen === 1 ? 'meal' : 'meals'} seen.
      </p>

      {lastDecision && choice ? (
        <div className="card" data-testid="decision">
          <h4>Last food choice · Day {dayOf(lastDecision.tick)}</h4>
          <p className="card-main">{choice.main}</p>
          <p className="muted">{choice.context}</p>
          {outcome ? (
            <p>
              Result: {outcome.detail} <strong className="card-change">{outcome.headline}</strong>
            </p>
          ) : (
            lastDecision.valid.length > 1 &&
            pending && <p className="muted">Waiting for the result: the value updates when this trip is over.</p>
          )}
        </div>
      ) : (
        <p className="muted">No food choice yet. {name} goes for food when hunger outweighs resting and wandering.</p>
      )}

      {lastSeen && fromNeighbour && (
        <div className="card" data-testid="from-neighbour">
          <h4>Learned from a neighbour · Day {dayOf(lastSeen.tick)}</h4>
          <p>{fromNeighbour.detail}</p>
          <p>
            <strong className="card-change">{fromNeighbour.headline}</strong>{' '}
            <span className="muted">(counts half as much as its own meals)</span>
          </p>
        </div>
      )}
    </section>
  );
}
