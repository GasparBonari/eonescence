import { TASK_PERSISTENCE_BONUS, WORK_UTILITY, type Scores } from '../sim';
import { useAppStore } from '../state/store';
import { dayOf, eventText, personalityText, taskText } from './describe';
import { CloseIcon, FollowIcon } from './icons';
import { traitEffects } from './CreateVillager';
import { LearnedPreferences } from './LearnedPreferences';

const SCORE_LABELS: Record<keyof Scores, string> = { food: 'Seek food', rest: 'Rest', work: 'Work', wander: 'Wander' };
const SCORE_MAX = 110;
const TRAIT_LABELS = [
  ['curiosity', 'Curiosity'],
  ['stamina', 'Stamina'],
  ['sociability', 'Sociability'],
  ['restfulness', 'Restfulness'],
] as const;

function Need({ label, value, invert }: { label: string; value: number; invert?: boolean }) {
  const level = invert ? 100 - value : value;
  const tone = level < 25 ? 'bad' : level < 50 ? 'warn' : 'good';
  return (
    <div className="need">
      <span>{label}</span>
      <div
        className="bar"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value)}
      >
        <div className={`fill ${tone}`} style={{ width: `${value}%` }} />
      </div>
      <span className="value">{Math.round(value)}</span>
    </div>
  );
}

export function VillagerPanel() {
  const world = useAppStore((s) => s.world);
  const patches = useAppStore((s) => s.patches);
  const selectedId = useAppStore((s) => s.selectedId);
  const detail = useAppStore((s) => s.selected);
  const following = useAppStore((s) => s.following);
  const select = useAppStore((s) => s.select);
  const setFollowing = useAppStore((s) => s.setFollowing);
  const meetVillager = useAppStore((s) => s.meetVillager);
  if (!world || selectedId === null) return null;
  const info = world.villagers[selectedId];
  if (!info) return null;

  const scores = detail?.scores;
  const best = scores
    ? (Object.keys(scores) as (keyof Scores)[]).reduce((a, b) => (scores[b] > scores[a] ? b : a))
    : null;
  const knownFood = detail ? detail.memory.filter((m) => m.portionsSeen > 0).length : 0;

  const nameOf = (id: number) => world.villagers[id]?.name ?? 'a neighbour';

  return (
    <aside className="villager-panel panel" aria-label={`Selected villager: ${info.name}`}>
      <div className="panel-heading">
        <h2>{info.name}</h2>
        <div className="heading-actions">
          {detail?.alive && (
            <button
              type="button"
              className="primary small follow"
              aria-pressed={following}
              aria-label={following ? `Following ${info.name}` : `Follow ${info.name}`}
              onClick={() => setFollowing(!following)}
            >
              <FollowIcon /> {following ? 'Following' : 'Follow'}
            </button>
          )}
          <button type="button" className="icon-button" onClick={() => select(null)} aria-label="Close (Escape)">
            <CloseIcon />
          </button>
        </div>
      </div>
      <p className="personality" data-testid="personality">
        {personalityText(info.traits)}
      </p>
      {/* Keyboard and screen reader route to every villager, not just the one under the pointer. */}
      <label className="villager-picker">
        <span>Show</span>
        <select aria-label="Villager to show" value={selectedId} onChange={(e) => select(Number(e.target.value))}>
          {world.villagers.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </label>
      {detail && (
        <>
          <p className="task" data-testid="task">
            {taskText(detail, patches, world.terrain)}
          </p>
          {!detail.alive && (
            <button type="button" className="primary small meet-another" onClick={meetVillager}>
              Meet another villager
            </button>
          )}
          {detail.alive && (
            <section aria-label="Needs">
              <Need label="Hunger" value={detail.hunger} invert />
              <Need label="Energy" value={detail.energy} />
              <Need label="Health" value={detail.health} />
            </section>
          )}
          <LearnedPreferences key={selectedId} name={info.name} detail={detail} nameOf={nameOf} />
          <section aria-label="Recent events">
            <h3>Recent events</h3>
            {detail.events.length === 0 ? (
              <p className="muted">Nothing notable yet.</p>
            ) : (
              <ol className="events">
                {[...detail.events]
                  .reverse()
                  .slice(0, 5)
                  .map((e, i) => (
                    <li key={`${e.tick}-${i}`}>
                      <span className="event-day">Day {dayOf(e.tick)}</span> {eventText(e, nameOf)}
                    </li>
                  ))}
              </ol>
            )}
          </section>
          <details className="how-decides">
            <summary>How {info.name} decides what to do</summary>
            {detail.alive && scores && (
              <section aria-label="Next action">
                <h3>Next action</h3>
                {(Object.keys(SCORE_LABELS) as (keyof Scores)[]).map((key) => (
                  <div className={key === best ? 'score chosen' : 'score'} key={key}>
                    <span>{SCORE_LABELS[key]}</span>
                    <div className="bar">
                      <div className="fill" style={{ width: `${Math.min(100, (scores[key] / SCORE_MAX) * 100)}%` }} />
                    </div>
                    <span className="value">{Math.round(scores[key])}</span>
                  </div>
                ))}
                <p className="fine-print">
                  Fixed rules score each goal from {info.name}&apos;s needs; work scores {WORK_UTILITY} while there is
                  work to do (building the granary, then filling it with grain). The highest wins, and the current goal
                  gets +{TASK_PERSISTENCE_BONUS} so villagers don&apos;t flip-flop. Only what food to seek is learned,
                  grain from the granary included. Remembers {knownFood} {knownFood === 1 ? 'site' : 'sites'} with food.
                </p>
              </section>
            )}
            <section aria-label="Traits" className="traits">
              <h3>Traits{info.created ? ', chosen by you' : ''}</h3>
              <p className="trait-row">
                {TRAIT_LABELS.map(([key, label]) => (
                  <span key={key}>
                    {label} <strong>{info.traits[key].toFixed(1)}×</strong>
                  </span>
                ))}
              </p>
              <ul className="fine-print trait-effects">
                {TRAIT_LABELS.map(([key, label]) => (
                  <li key={key}>
                    {label}: {traitEffects(info.traits)[key]}
                  </li>
                ))}
              </ul>
            </section>
          </details>
        </>
      )}
    </aside>
  );
}
