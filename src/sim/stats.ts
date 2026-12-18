import { edibleCounts, regrowthMultiplier, type FoodCounts } from './food';
import type { Weather, World } from './types';

export interface WorldStats {
  alive: number;
  total: number;
  food: FoodCounts;
  weather: Weather;
  /** Current regrowth as a fraction of normal, per berry colour. */
  regrowth: { amber: number; violet: number };
}

export function worldStats(world: World): WorldStats {
  return {
    alive: world.villagers.filter((v) => v.alive).length,
    total: world.villagers.length,
    food: edibleCounts(world),
    weather: world.weather,
    regrowth: { amber: regrowthMultiplier(world, 'amber'), violet: regrowthMultiplier(world, 'violet') },
  };
}
