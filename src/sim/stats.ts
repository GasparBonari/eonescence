import { edibleCounts, regrowthMultiplier, type FoodCounts } from './food';
import type { DeathCause, Weather, World } from './types';

export interface WorldStats {
  alive: number;
  total: number;
  food: FoodCounts;
  weather: Weather;
  /** Current regrowth as a fraction of normal, per berry colour. */
  regrowth: { amber: number; violet: number };
  /** Deaths so far, by cause. */
  losses: Record<DeathCause, number>;
  /** Mean hunger of the living, 0–100. */
  meanHunger: number;
  /** Whether villagers also learn from seeing neighbours fall ill. */
  socialLearning: boolean;
}

export function worldStats(world: World): WorldStats {
  const living = world.villagers.filter((v) => v.alive);
  const losses: Record<DeathCause, number> = { starvation: 0, sickness: 0 };
  for (const d of world.deaths) losses[d.cause] += 1;
  return {
    alive: living.length,
    total: world.villagers.length,
    food: edibleCounts(world),
    weather: world.weather,
    regrowth: { amber: regrowthMultiplier(world, 'amber'), violet: regrowthMultiplier(world, 'violet') },
    losses,
    meanHunger: living.length ? living.reduce((s, v) => s + v.hunger, 0) / living.length : 0,
    socialLearning: world.socialLearning,
  };
}
