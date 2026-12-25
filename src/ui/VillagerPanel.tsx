import { isSerious, TORN_TENT, type IllnessCause } from '../sim';
import { useAppStore } from '../state/store';
import { ActivityPlan } from './ActivityPlan';
import { dayOf, epitaph, eventText, legacyText, personalityText, taskText } from './describe';
import { Diary } from './Diary';
import { CloseIcon, FollowIcon } from './icons';
import { traitEffects } from './CreateVillager';
import { LearnedPreferences } from './LearnedPreferences';
import { WorkSection } from './WorkSection';

const TRAIT_LABELS = [
  ['curiosity', 'Curiosity'],
  ['stamina', 'Stamina'],
  ['sociability', 'Sociability'],
  ['restfulness', 'Restfulness'],
  ['strength', 'Strength'],
  ['intelligence', 'Intelligence'],
] as const;

const ILLNESS_CAUSES: Record<IllnessCause, string> = {
  food: 'from bad berries',
  cold: 'from the cold',
  body: 'from a body left unburied',
};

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
  const tick = useAppStore((s) => s.tick);
  const yearDay = useAppStore((s) => s.stats?.yearDay);
  if (!world || selectedId === null) return null;
  const info = world.villagers[selectedId];
  if (!info) return null;

  const home = detail?.home;
  const homeText = !home
    ? null
    : home.kind === 'cottage'
      ? 'Lives in a cottage.'
      : `Lives in a tent${home.condition < TORN_TENT ? ', torn by storms' : home.condition < 1 ? ', a little worn' : ''}.`;

  const grave = detail && epitaph(info, detail);
  const legacy = detail && legacyText(info.name, detail.telling);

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
      {info.elder && (
        <p className="fine-print" data-testid="elder">
          An elder: arrived having lived through a year before. It remembers how much food each season grows, and warns
          neighbours when a leaner one is coming.
        </p>
      )}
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
          {grave && (
            <blockquote className="epitaph" data-testid="epitaph">
              <p>{grave.died}</p>
              {grave.deeds && <p>{grave.deeds}</p>}
              {legacy && <p>{legacy}</p>}
            </blockquote>
          )}
          <p className="task" data-testid="task">
            {taskText(detail, patches, world.terrain, nameOf)}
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
              <Need label="Warmth" value={detail.warmth} />
              {detail.sick && (
                <>
                  <Need label="Sickness" value={detail.sick.level} invert />
                  <p className="fine-print" data-testid="sick">
                    {isSerious(detail) ? 'Seriously ill' : 'Ill'} since day {dayOf(detail.sick.since)},{' '}
                    {ILLNESS_CAUSES[detail.sick.cause]}. It loses health until it is well.{' '}
                    {isSerious(detail)
                      ? 'Only the herb that heals can make it better; rest keeps it from getting worse.'
                      : 'Rest and the herb that heals help.'}
                  </p>
                </>
              )}
              {homeText && <p className="fine-print home-line">{homeText}</p>}
            </section>
          )}
          {yearDay !== undefined && (
            <Diary key={`diary-${selectedId}`} detail={detail} nameOf={nameOf} now={{ tick, yearDay }} />
          )}
          <WorkSection detail={detail} nameOf={nameOf} />
          {detail.alive && (
            <ActivityPlan name={info.name} elder={info.elder} detail={detail} tick={tick} nameOf={nameOf} />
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
                      <span className="event-day">Day {dayOf(e.tick)}</span> {eventText(e, nameOf, info.id)}
                    </li>
                  ))}
              </ol>
            )}
          </section>
          <details className="how-decides">
            <summary>{info.name}&apos;s traits</summary>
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
