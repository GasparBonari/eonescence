import { FORAGE_ACTIONS, HUNGER_BANDS, hungerBand } from '../sim';
import type { VillagerDetail } from '../worker/protocol';
import { ACTION_LABELS, BAND_LABELS, decisionText, illnessText, signed, updateText } from './describe';
import { HowItLearnsButton } from './HowItLearns';

/**
 * The villager's own learned values and its last decision. Everything shown is
 * read from the simulation: values, the decision as made, and the update it led to.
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
  const { values, tries, seen, lastDecision, pending, updates, eaten } = detail.learning;
  const band = hungerBand(detail.hunger);
  const last = updates.filter((u) => u.source === 'own').at(-1);
  const lastSeen = updates.filter((u) => u.source === 'neighbour').at(-1);
  // The newest own update belongs to the last decision only if it came after it.
  const outcome = lastDecision && !pending && last && last.tick >= lastDecision.tick ? updateText(last) : null;
  const fromNeighbour = lastSeen ? updateText(lastSeen, nameOf) : null;
  const illness = illnessText(name, eaten);

  return (
    <section aria-label="Learned preferences" data-testid="learned">
      <div className="section-head">
        <h3>Learned preferences</h3>
        <HowItLearnsButton className="link small" />
      </div>
      <table className="q-table">
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">Hunger</span>
            </th>
            {FORAGE_ACTIONS.map((a) => (
              <th scope="col" key={a}>
                {a !== 'explore' && <span className={`dot ${a}`} aria-hidden="true" />}
                {ACTION_LABELS[a]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {HUNGER_BANDS.map((b) => (
            <tr key={b} className={b === band ? 'current' : undefined}>
              <th scope="row">{BAND_LABELS[b]}</th>
              {FORAGE_ACTIONS.map((a) => {
                const n = tries[b][a];
                const s = seen[b][a];
                const v = values[b][a];
                if (n === 0 && s === 0)
                  return (
                    <td key={a} className="untried" title="Not tried yet">
                      –
                    </td>
                  );
                return (
                  <td
                    key={a}
                    className={v > 0.05 ? 'pos' : v < -0.05 ? 'neg' : undefined}
                    title={`${n} from own meals${s ? `, ${s} from neighbours seen falling ill` : ''}`}
                  >
                    {signed(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="fine-print">
        Values are {name}&apos;s running estimate of the reward a choice brings: 0.2 × hunger relieved − health lost, −1
        for a wasted trip. Reward points, not percentages. Outlined: {name}&apos;s hunger now.
        {detail.alive && ` Knows of ${detail.known.length ? detail.known.join(' and ') + ' berries' : 'no berries'}.`}
      </p>
      {illness && <p className="illness">{illness}</p>}
      {fromNeighbour && (
        <p className="update" data-testid="from-neighbour">
          <strong>Learned from a neighbour: {fromNeighbour.headline}</strong>
          <br />
          <span className="muted">{fromNeighbour.detail}</span>
        </p>
      )}
      {lastDecision ? (
        <div className="decision" data-testid="decision">
          <h4>Last food decision</h4>
          {decisionText(name, lastDecision).map((line) => (
            <p key={line}>{line}</p>
          ))}
          {outcome ? (
            <p className="update">
              <strong>Afterwards: {outcome.headline}</strong>
              <br />
              <span className="muted">{outcome.detail}</span>
            </p>
          ) : (
            lastDecision.valid.length > 1 &&
            pending && <p className="muted">Outcome not known yet: the value updates when this trip is over.</p>
          )}
        </div>
      ) : (
        <p className="muted">No food decision yet. {name} decides when hunger outweighs resting and wandering.</p>
      )}
    </section>
  );
}
