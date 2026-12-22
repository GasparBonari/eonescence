import {
  CHALLENGE_DAYS,
  CHALLENGE_SURVIVORS_NEEDED,
  ENGINE_VERSION,
  MAX_CREATED_VILLAGERS,
  ROLES,
  SEASON_DAYS,
  TICKS_PER_DAY,
  type Season,
  type Sky,
} from '../sim';
import { CLOTHING, HAIR } from '../scene/palette';
import { useAppStore } from '../state/store';
import { HowItLearnsButton } from './HowItLearns';
import { challengeWeatherText, dayOf, SEASON_NAMES, seasonText } from './describe';
import { PeopleIcon } from './icons';
import { dailyLabel, dailySeed, resultText } from './runs';
import { randomSeed } from './seeds';

/** The sky now, and for how long. */
function skyText(kind: Sky, untilTick: number, tick: number, season: Season): string {
  const left = Math.max(0, (untilTick - tick) / TICKS_PER_DAY);
  const days = `${left.toFixed(1)} ${left > 1.05 ? 'days' : 'day'}`;
  switch (kind) {
    case 'clear':
      return season === 'winter' ? 'Clear skies · chilly outside' : 'Clear skies';
    case 'clouds':
      return `Storm clouds gathering · a storm in ${days}`;
    case 'storm':
      return `${season === 'winter' ? 'Snowstorm' : 'Storm'} · ${days} left · tents tear, and anyone outside gets cold`;
    case 'cold':
      return `Cold spell · ${days} left · warmer inside`;
  }
}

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
  const watching = useAppStore((s) => s.watching);
  const bests = useAppStore((s) => s.bests);
  if (!stats || !world) return null;
  const daily = dailyLabel(world.seed);
  const best = bests.find((b) => b.seed === world.seed);
  const yours = world.villagers.filter((v) => v.created);
  const { food, regrowth } = stats;
  const lost = stats.total - stats.alive;
  const drought = stats.weather === 'drought';
  const regrowthText = `regrowth amber ${percent(regrowth.amber)}, violet ${percent(regrowth.violet)}`;

  return (
    <section className="world-card panel" aria-label="Riverbend status">
      <h2>{challenge ? 'The Long Dry' : 'Riverbend'}</h2>
      {challenge && (daily || watching) && (
        <p className="run-kind" data-testid="run-kind">
          {[watching && 'Watching a shared run', daily && `World of the day · ${daily}`].filter(Boolean).join(' · ')}
        </p>
      )}
      {watching && watching.version !== ENGINE_VERSION && (
        <p className="notice">It was played with an older version of the rules, so this replay may not match it.</p>
      )}
      {challenge && !watching && best && (
        <p className="notice" data-testid="best">
          Your best here: {resultText(best)}.
        </p>
      )}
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
        {stats.sick > 0 && (
          <span className="muted" data-testid="sick-count">
            {stats.sick} ill
          </span>
        )}
        {lost > 0 && <span className="muted">{lost} lost</span>}
      </p>
      <p className="stat-row" data-testid="roles">
        <span className="muted">
          {ROLES.map((r) => `${stats.roles[r]}\u00a0${r}${stats.roles[r] === 1 ? '' : 's'}`).join(' · ')}
        </span>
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
      <p className="stat-row" data-testid="granary">
        <span className="stat">
          <span className="dot grain" aria-hidden="true" />{' '}
          {stats.granary.built
            ? `Granary: ${stats.granary.grain} of ${stats.granary.capacity} grain`
            : `Granary: ${stats.granary.wood} of ${stats.granary.woodNeeded} logs`}
        </span>
        <span className="muted fields-ripe">{stats.fields.reduce((t, g) => t + g, 0)} grain ripe in the fields</span>
      </p>
      {!challenge && (
        <p className="weather" data-testid="season">
          {SEASON_NAMES[stats.season]}, day {Math.floor(stats.yearDay % SEASON_DAYS) + 1} of {SEASON_DAYS} ·{' '}
          {seasonText(stats.season)}
        </p>
      )}
      <p className={drought ? 'weather drought' : 'weather'} data-testid="weather">
        {challenge
          ? `${challengeWeatherText(tick, challenge)}${drought ? ` · ${regrowthText}` : ''}`
          : drought
            ? `Drought · ${regrowthText}`
            : 'Normal rainfall'}
      </p>
      <p className="weather sky" data-testid="sky">
        {skyText(stats.sky.kind, stats.sky.untilTick, tick, stats.season)}
      </p>
      <p className="stat-row" data-testid="campfire">
        <span className="stat">
          Campfire: {Math.floor(stats.campfire.wood)} of {stats.campfire.capacity} firewood
        </span>
        <span className="muted">
          {stats.campfire.burning ? 'burning' : stats.campfire.wood > 0 ? 'ready to light' : 'no wood'}
        </span>
      </p>
      <p className="stat-row" data-testid="housing">
        <span className="stat">
          {stats.housed.tent} in tents · {stats.housed.cottage} in cottages
        </span>
        <span className="muted">
          {stats.plots.filter((p) => p.built).length} of {stats.plots.length} cottages built
        </span>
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
        Villagers learn what to do from what happens to them and to neighbours they see.{' '}
        <HowItLearnsButton className="link inline" />
      </p>
      <div className="world-actions">
        {challenge ? (
          <>
            <button
              type="button"
              className={watching ? 'primary small' : 'link'}
              onClick={() => startWorld(world.seed, 'challenge')}
            >
              {watching ? 'Play this world yourself' : 'Restart'}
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
            <button type="button" className="link" onClick={() => startWorld(dailySeed(new Date()), 'challenge')}>
              World of the day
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
        {/* Phones have no tabs, so Compare worlds and How it learns live here. */}
        <button type="button" className="link phone-only" onClick={startExperiment}>
          Compare worlds
        </button>
        <HowItLearnsButton className="link phone-only" />
      </div>
    </section>
  );
}
