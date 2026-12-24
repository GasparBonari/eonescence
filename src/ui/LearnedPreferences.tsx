import { useId } from 'react';
import { FORAGE_ACTIONS, GRANARY_OPEN_HUNGER, type ForageAction } from '../sim';
import type { VillagerDetail } from '../worker/protocol';
import {
  ACTION_LABELS,
  berryRecord,
  bushSenseText,
  bushText,
  choiceText,
  dayOf,
  lessons,
  partsText,
  portionText,
  preferenceSummary,
  signed,
  timesTold,
  updateText,
} from './describe';
import { HowItLearnsButton } from './HowItLearns';

/** Bars never get shorter than this scale, so small early values don't fill the bar. */
const MIN_SCALE = 2;

/**
 * What the villager has learned, in words first: a summary sentence, one
 * diverging bar per option (left worse, right better) with what its network
 * expects right now, what the best value is made of, its last food choice and
 * its latest lesson from a neighbour. Everything is read from the simulation.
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
  const { now, tries, seen, heard, lastDecision, pending, updates, lastSeen, lastBush, lastPortion, eaten } = learning;
  const options: ForageAction[] = [...detail.known, 'explore'];

  const scale = Math.max(
    MIN_SCALE,
    ...FORAGE_ACTIONS.filter((a) => lessons(learning, a) > 0).map((a) => Math.abs(now.values[a])),
  );
  const sum = (t: typeof tries, a: ForageAction) => t.low[a] + t.high[a];
  const ownTrips = FORAGE_ACTIONS.reduce((n, a) => n + sum(tries, a), 0);
  const mealsSeen = FORAGE_ACTIONS.reduce((n, a) => n + sum(seen, a), 0);
  const timesHeard = FORAGE_ACTIONS.reduce((n, a) => n + timesTold(heard, a), 0);
  const tried = options.filter((a) => lessons(learning, a) > 0);
  const best = tried.length ? tried.reduce((a, b) => (now.values[b] > now.values[a] ? b : a)) : null;

  const last = updates.at(-1);
  // The newest own update belongs to the last decision only if it came after it.
  const outcome = lastDecision && !pending && last && last.tick >= lastDecision.tick ? updateText(last) : null;
  const choice = lastDecision ? choiceText(name, lastDecision) : null;
  const bushes = (['amber', 'violet'] as const)
    .map((food) => bushSenseText(food, detail.mind.beliefs.bushes[food]))
    .filter((text) => text !== null);
  const onItsWay = detail.task.kind === 'forage' && detail.task.patchId === lastBush?.patchId;
  const fromNeighbour = lastSeen ? updateText(lastSeen, nameOf) : null;

  return (
    <section aria-labelledby={headingId} data-testid="learned">
      <div className="section-head">
        <h3 id={headingId}>What {name} has learned</h3>
        <HowItLearnsButton className="link small" />
      </div>
      <p className="learned-summary">{preferenceSummary(name, learning, options)}</p>

      <ul className="prefs">
        {FORAGE_ACTIONS.map((a) => {
          const own = sum(tries, a);
          const watched = sum(seen, a);
          const told = timesTold(heard, a);
          const taught = own + watched + told > 0;
          const v = now.values[a];
          const width = taught ? (Math.min(Math.abs(v), scale) / scale) * 50 : 0;
          const available = options.includes(a);
          const note =
            a === 'explore'
              ? own > 0
                ? `Tried ${own} ${own === 1 ? 'time' : 'times'}`
                : 'Not tried yet'
              : a === 'granary'
                ? `${own > 0 ? `Ate there ${own} ${own === 1 ? 'time' : 'times'}` : 'Not tried yet'}${available ? '' : ` · open at hunger ${GRANARY_OPEN_HUNGER}+ when it has grain`}`
                : `${berryRecord(eaten[a], watched, told)}${available ? '' : ' · no bush to try now'}`;
          return (
            <li
              key={a}
              className={available ? 'pref' : 'pref unavailable'}
              title={
                taught
                  ? `Learned from ${own} own ${own === 1 ? 'trip' : 'trips'}${a === 'explore' || a === 'granary' ? '' : `, ${watched} neighbours' meals seen and being told ${told} times`}`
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
              <span className="pref-value">{taught ? signed(v) : '–'}</span>
              <span className="pref-note">{note}</span>
            </li>
          );
        })}
      </ul>
      {best && detail.alive && (
        <p className="value-parts" data-testid="value-parts">
          {ACTION_LABELS[best]} {signed(now.values[best])} right now: {partsText(now.parts[best])}.
        </p>
      )}
      <p className="fine-print">
        Bars show what {name}&apos;s network expects each choice to bring right now, from what it senses: hunger,
        health, energy, the food sites and granary it knows and whether the land is dry. Right is better, left is worse.
        Learned from {ownTrips} of its own {ownTrips === 1 ? 'trip' : 'trips'} and {mealsSeen} neighbours&apos;{' '}
        {mealsSeen === 1 ? 'meal' : 'meals'} seen, and told about berries {timesHeard}{' '}
        {timesHeard === 1 ? 'time' : 'times'}.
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

      {(lastBush || bushes.length > 0) && (
        <div className="card" data-testid="bush">
          <h4>Which bush?{lastBush && ` · Day ${dayOf(lastBush.tick)}`}</h4>
          {lastBush && <p>{bushText(name, lastBush, onItsWay)}</p>}
          {bushes.map((text) => (
            <p key={text} className="muted">
              {text}
            </p>
          ))}
        </div>
      )}

      {lastPortion && (
        <div className="card" data-testid="weighing">
          <h4>Another portion? · Day {dayOf(lastPortion.tick)}</h4>
          <p>{portionText(name, lastPortion)}</p>
        </div>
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
