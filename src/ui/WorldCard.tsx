import { useAppStore } from '../state/store';
import { PeopleIcon } from './icons';

function percent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

/** Upper left: place name and real counts straight from the simulation. */
export function WorldCard() {
  const stats = useAppStore((s) => s.stats);
  if (!stats) return null;
  const { food, regrowth } = stats;
  const lost = stats.total - stats.alive;

  return (
    <section className="world-card panel" aria-label="Riverbend status">
      <h2>Riverbend</h2>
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
      <p className={stats.weather === 'drought' ? 'weather drought' : 'weather'} data-testid="weather">
        {stats.weather === 'drought'
          ? `Drought · regrowth amber ${percent(regrowth.amber)}, violet ${percent(regrowth.violet)}`
          : 'Normal rainfall · full regrowth'}
      </p>
      <p className="notice">
        Each villager learns which berry to seek from its own meals. When to eat, rest or wander is rule-based.
      </p>
    </section>
  );
}
