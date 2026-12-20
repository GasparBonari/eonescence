import { CHALLENGE_DAYS, CHALLENGE_SURVIVORS_NEEDED, MAX_CREATED_VILLAGERS } from '../sim';
import { CLOTHING, HAIR } from '../scene/palette';
import { useAppStore } from '../state/store';
import { HowItLearnsButton } from './HowItLearns';
import { challengeWeatherText, dayOf } from './describe';
import { PeopleIcon } from './icons';
import { randomSeed } from './seeds';

function percent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

/** Upper left: place name, goal and real counts straight from the simulation. */
export function WorldCard() {
  const stats = useAppStore((s) => s.stats);
  const world = useAppStore((s) => s.world);
  const challenge = useAppStore((s) => s.challenge);
  const tick = useAppStore((s) => s.tick);
  const startWorld = useAppStore((s) => s.startWorld);
  const startExperiment = useAppStore((s) => s.startExperiment);
  const setCreateVillagerOpen = useAppStore((s) => s.setCreateVillagerOpen);
  const follow = useAppStore((s) => s.follow);
  if (!stats || !world) return null;
  const yours = world.villagers.filter((v) => v.created);
  const { food, regrowth } = stats;
  const lost = stats.total - stats.alive;
  const drought = stats.weather === 'drought';
  const regrowthText = `regrowth amber ${percent(regrowth.amber)}, violet ${percent(regrowth.violet)}`;

  return (
    <section className="world-card panel" aria-label="Riverbend status">
      <h2>{challenge ? 'The Long Dry' : 'Riverbend'}</h2>
      {challenge && (
        <p className="goal" data-testid="goal">
          Keep {CHALLENGE_SURVIVORS_NEEDED} of {stats.total} alive through day {CHALLENGE_DAYS}.{' '}
          <span className="muted">
            Day {Math.min(dayOf(tick), CHALLENGE_DAYS)} of {CHALLENGE_DAYS}
          </span>
        </p>
      )}
      <p className="stat-row">
        <span className="stat" data-testid="population">
          <PeopleIcon /> {stats.alive} people
        </span>
        {lost > 0 && <span className="muted">{lost} lost</span>}
      </p>
      <p className="stat-row" data-testid="food">
        <span className="stat">
          <span className="dot amber" aria-hidden="true" /> {food.amber} amber
        </span>
        <span className="stat">
          <span className="dot violet" aria-hidden="true" /> {food.violet} violet
        </span>
        {food.drop > 0 && (
          <span className="stat">
            <span className="dot drop" aria-hidden="true" /> {food.drop} dropped
          </span>
        )}
      </p>
      <p className={drought ? 'weather drought' : 'weather'} data-testid="weather">
        {challenge
          ? `${challengeWeatherText(tick, challenge)}${drought ? ` · ${regrowthText}` : ''}`
          : drought
            ? `Drought · ${regrowthText}`
            : 'Normal rainfall · full regrowth'}
      </p>
      {yours.length > 0 && (
        <div className="your-villagers" role="group" aria-label="Your villagers">
          <span className="muted">Yours</span>
          {yours.map((v) => (
            <button
              key={v.id}
              type="button"
              className="chip"
              aria-label={`Find ${v.name}`}
              onClick={() => follow(v.id)}
            >
              <span className="looks-badge" aria-hidden="true">
                <span style={{ background: HAIR[v.hair] }} />
                <span style={{ background: CLOTHING[v.clothing] }} />
              </span>
              {v.name}
            </button>
          ))}
        </div>
      )}
      <p className="notice">
        Each villager learns which berry to seek from its own meals and from the meals it sees neighbours eat. When to
        eat, rest or wander is rule-based. <HowItLearnsButton className="link inline" />
      </p>
      <div className="world-actions">
        {challenge ? (
          <>
            <button type="button" className="link" onClick={() => startWorld(world.seed, 'challenge')}>
              Restart
            </button>
            <button type="button" className="link" onClick={() => startWorld(world.seed, 'sandbox')}>
              Back to the sandbox
            </button>
          </>
        ) : (
          <>
            <button type="button" className="primary small" onClick={() => startWorld(world.seed, 'challenge')}>
              Play The Long Dry
            </button>
            {yours.length < MAX_CREATED_VILLAGERS && (
              <button type="button" className="link" onClick={() => setCreateVillagerOpen(true)}>
                Create a villager
              </button>
            )}
            <button type="button" className="link" onClick={() => startWorld(randomSeed(), 'sandbox')}>
              New world
            </button>
          </>
        )}
        {/* Phones: the floating Compare worlds button would cover the tool bar. */}
        <button type="button" className="link phone-only" onClick={startExperiment}>
          Compare worlds
        </button>
        <HowItLearnsButton className="link phone-only" />
      </div>
    </section>
  );
}
