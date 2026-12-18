import { ENGINE_VERSION, VILLAGER_COUNT, WANDER_RADIUS } from './constants';
import { VILLAGER_NAMES } from './names';
import { deriveRng, nextInt, nextRange } from './rng';
import type { Villager, World } from './types';

export const CLOTHING_COLOURS = 8;

/** Creates the initial world for a seed. The same seed always gives the same world. */
export function createWorld(seed: string): World {
  const gen = deriveRng(seed, 'world-gen');
  const villagers: Villager[] = [];

  for (let id = 0; id < VILLAGER_COUNT; id++) {
    const name = VILLAGER_NAMES[id] ?? `Villager ${id + 1}`;
    // Mira starts near the centre so the opening prompt always finds her.
    const spread = id === 0 ? 2 : WANDER_RADIUS;
    const x = nextRange(gen, -spread, spread);
    const z = nextRange(gen, -spread, spread);
    villagers.push({
      id,
      name,
      clothing: nextInt(gen, CLOTHING_COLOURS),
      x,
      z,
      targetX: x,
      targetZ: z,
      restTicks: nextInt(gen, 20),
      rng: deriveRng(seed, `agent/${id}`),
    });
  }

  return { engineVersion: ENGINE_VERSION, seed, tick: 0, villagers };
}
