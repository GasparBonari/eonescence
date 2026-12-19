import { CHALLENGE_DAYS, CHALLENGE_SURVIVORS_NEEDED, MAX_CREATED_VILLAGERS } from '../sim';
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
  const social = useAppStore((s) => s.stats?.socialLearning ?? false);
  const setSocialLearning = useAppStore((s) => s.setSocialLearning);
  const setCreateVillagerOpen = useAppStore((s) => s.setCreateVillagerOpen);
  if (!stats || !world) return null;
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
      <p className="notice">
        Each villager learns which berry to seek from its own meals
        {social ? ' and from neighbours it sees fall ill' : ''}. When to eat, rest or wander is rule-based.{' '}
        <HowItLearnsButton className="link inline" />
      </p>
      {!challenge && (
        <label className="toggle">
          <input type="checkbox" checked={social} onChange={(e) => setSocialLearning(e.target.checked)} />
          Villagers learn from neighbours who fall ill
        </label>
      )}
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
            {world.villagers.filter((v) => v.created).length < MAX_CREATED_VILLAGERS && (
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
