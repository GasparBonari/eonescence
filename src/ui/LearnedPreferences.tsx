import { FORAGE_ACTIONS, WILD_FOODS, type ForageAction } from '../sim';
import type { AncestorDetail, VillagerDetail } from '../worker/protocol';
import {
  ACTION_LABELS,
  berryRecord,
  bushSenseText,
  bushText,
  choiceText,
  dayOf,
  leftGrainText,
  lessons,
  mealRecord,
  partsText,
  portionText,
  preferenceSummary,
  searchRecord,
  signed,
  timesTold,
  updateText,
} from './describe';
import { HowItLearnsButton } from './HowItLearns';

/** Bars never get shorter than this scale, so small early values don't fill the bar. */
const MIN_SCALE = 2;

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * What the villager has learned about food, in words first: a summary
 * sentence, one diverging bar per option (left worse, right better) with what
 * its network expects right now, what the best value is made of and its latest
 * lesson from a neighbour. Everything is read from the simulation.
 */
export function LearnedPreferences({
  name,
  detail,
  nameOf,
}: {
  name: string;
  detail: VillagerDetail | AncestorDetail;
  nameOf: (id: number) => string;
}) {
  const { learning, alive } = detail;
  const { now, tries, seen, seenFailed, heard, lastSeen, eaten } = learning;
  // The dead have no options now: all they ever had count.
  const options: readonly ForageAction[] = detail.buried || !alive ? FORAGE_ACTIONS : detail.options;

  const scale = Math.max(
    MIN_SCALE,
    ...FORAGE_ACTIONS.filter((a) => lessons(learning, a) > 0).map((a) => Math.abs(now.values[a])),
  );
  const sum = (t: typeof tries, a: ForageAction) => t.low[a] + t.high[a];
  const ownTrips = FORAGE_ACTIONS.reduce((n, a) => n + sum(tries, a), 0);
  const foods = FORAGE_ACTIONS.filter((a) => a !== 'explore');
  const mealsSeen = foods.reduce((n, a) => n + sum(seen, a), 0);
  const failedSeen = foods.reduce((n, a) => n + seenFailed[a], 0);
  const searchesSeen = sum(seen, 'explore') + seenFailed.explore;
  const timesHeard = FORAGE_ACTIONS.reduce((n, a) => n + timesTold(heard, a), 0);
  const tried = options.filter((a) => lessons(learning, a) > 0);
  const best = tried.length ? tried.reduce((a, b) => (now.values[b] > now.values[a] ? b : a)) : null;

  const grain = 'grain' in detail ? detail.grain : null;
  const leftGrain = alive ? leftGrainText(name, grain, true) : null;
  const fromNeighbour = lastSeen ? updateText(lastSeen, nameOf) : null;

  return (
    <section aria-label={`What ${name} has learned about food`} data-testid="learned">
      <div className="section-head">
        <h3>About food</h3>
        <HowItLearnsButton className="link small" />
      </div>
      <p className="learned-summary">{preferenceSummary(name, learning, options, alive)}</p>

      <ul className="prefs">
        {FORAGE_ACTIONS.map((a) => {
          const own = sum(tries, a);
          const watched = sum(seen, a);
          const told = timesTold(heard, a);
          const failed = seenFailed[a];
          const taught = lessons(learning, a) > 0;
          const v = now.values[a];
          const width = taught ? (Math.min(Math.abs(v), scale) / scale) * 50 : 0;
          const available = options.includes(a);
          const note =
            a === 'explore'
              ? searchRecord(own, watched, failed)
              : a === 'granary' || a === 'drop' || a === 'fish'
                ? `${mealRecord(own, watched, failed, told)}${available ? '' : a === 'granary' && grain ? ' · leaves the grain there now' : ' · knows of none now'}`
                : `${berryRecord(eaten[a], watched, told, failed)}${available ? '' : ' · no bush to try now'}`;
          return (
            <li
              key={a}
              className={available ? 'pref' : 'pref unavailable'}
              title={
                taught
                  ? `Learned from ${own} own ${own === 1 ? 'trip' : 'trips'}${a === 'explore' ? ` and ${watched + failed} neighbours' searches seen` : a === 'granary' || a === 'drop' ? `, ${watched} neighbours' meals and ${failed} of their failed trips seen` : `, ${watched} neighbours' meals and ${failed} of their failed trips seen, and being told ${told} times`}`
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
      {best && !detail.buried && alive && (
        <p className="value-parts" data-testid="value-parts">
          {ACTION_LABELS[best]} {signed(now.values[best])} right now:{' '}
          {partsText(detail.learning.now.parts[best], detail.learning.now.tolls[best])}.
        </p>
      )}
      {leftGrain && <p data-testid="left-grain">{leftGrain}</p>}
      <p className="fine-print">
        Learned from {count(ownTrips, 'trip')} of its own, from {count(mealsSeen, 'meal')},{' '}
        {count(failedSeen, 'failed trip')} and {count(searchesSeen, 'search', 'searches')} it saw neighbours make, and
        told about berries and fish {count(timesHeard, 'time')}.
      </p>
      <details>
        <summary>How to read the bars</summary>
        <p className="fine-print">
          They show what {name}&apos;s network {alive ? 'expects' : 'expected'} each choice to bring{' '}
          {alive ? 'right now' : 'in the end'}, from what it {alive ? 'senses' : 'sensed'}: hunger, health, energy, the
          food sites, granary, food drop and fish it {alive ? 'knows' : 'knew'} and whether the land{' '}
          {alive ? 'is' : 'was'} dry. Right is better, left is worse. For food too far away for the network to tell how
          far, {name} {alive ? 'takes' : 'took'} off what it {alive ? 'reckons' : 'reckoned'} starving on the way would
          cost, from what it {alive ? 'has' : 'had'} learned of starving.
        </p>
      </details>
      {lastSeen && fromNeighbour && (
        <div className="card" data-testid="from-neighbour">
          <h4>Learned from a neighbour · Day {dayOf(lastSeen.tick)}</h4>
          <p>{fromNeighbour.detail}</p>
          <p>
            <strong className="card-change">{fromNeighbour.headline}</strong>{' '}
            <span className="muted">(counts half as much as its own trips)</span>
          </p>
        </div>
      )}
    </section>
  );
}

/** How it last chose what to eat: the food, the bush and whether to have another portion. */
export function FoodChoices({ name, detail }: { name: string; detail: VillagerDetail }) {
  const { lastDecision, pending, updates, lastBush, lastPortion } = detail.learning;
  const last = updates.at(-1);
  // The newest own update belongs to the last decision only if it came after it.
  const outcome = lastDecision && !pending && last && last.tick >= lastDecision.tick ? updateText(last) : null;
  const choice = lastDecision ? choiceText(name, lastDecision) : null;
  const bushes = WILD_FOODS.map((food) => bushSenseText(food, detail.mind.beliefs.bushes[food])).filter(
    (text) => text !== null,
  );
  const onItsWay = detail.task.kind === 'forage' && detail.task.patchId === lastBush?.patchId;
  return (
    <section aria-label="Its food choices">
      <h3>What to eat</h3>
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
          <h4>
            {lastBush?.food === 'fish' ? 'Worth going fishing?' : 'Which bush?'}
            {lastBush && ` · Day ${dayOf(lastBush.tick)}`}
          </h4>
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
    </section>
  );
}
