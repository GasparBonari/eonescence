import { edibleCounts, regrowthMultiplier, type FoodCounts } from './food';
import { GRANARY_WOOD } from './constants';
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
  granary: { built: boolean; wood: number; woodNeeded: number; grain: number; capacity: number };
  /** Ripe grain in each field (Terrain.fields order). */
  fields: number[];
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
    granary: {
      built: world.granary.built,
      wood: world.granary.wood,
      woodNeeded: GRANARY_WOOD,
      grain: world.patches[world.granary.patchId]?.portions ?? 0,
      capacity: world.patches[world.granary.patchId]?.capacity ?? 0,
    },
    fields: world.fields.map((f) => f.grain),
  };
}
