/**
 * Headless experiment helpers shared by tests and the comparison runner
 * (scripts/compare-learning.ts). They set up controlled conditions on a world
 * and record what villagers chose. Nothing here is used by the app.
 */
import { PATCH_CAPACITY, TICKS_PER_DAY } from './constants';
import { cellDistance } from './grid';
import { applyCommand } from './commands';
import { homeDoor } from './homes';
import { step } from './step';
import type { BerryColour, BushChoice, ForageDecision, World } from './types';

export function hardyColour(world: World): BerryColour {
  return world.roles.amber === 'hardy' ? 'amber' : 'violet';
}

/** Portions per patch in the controlled test: food never runs short, so both berries stay available. */
export const CONTROLLED_CAPACITY = 12 * PATCH_CAPACITY;

/**
 * Equal access to both foods: every berry patch holds plenty, and every
 * villager knows the four nearest sites of each colour (memory holds eight).
 */
export function setUpEqualAccess(world: World): void {
  for (const patch of world.patches) {
    if (patch.kind === 'drop' || patch.kind === 'fish') continue;
    (patch as { capacity: number }).capacity = CONTROLLED_CAPACITY;
    patch.portions = CONTROLLED_CAPACITY;
  }
  for (const v of world.villagers) {
    const door = homeDoor(world, v);
    v.memory = (['amber', 'violet'] as const).flatMap((colour) =>
      world.patches
        .filter((p) => p.kind === colour)
        .sort(
          (a, b) =>
            cellDistance(world.terrain, a.cell, door) - cellDistance(world.terrain, b.cell, door) || a.id - b.id,
        )
        .slice(0, 4)
        .map((p) => ({ patchId: p.id, portionsSeen: p.portions, tickSeen: world.tick })),
    );
  }
}

/** Leaves only the hardy berry: every nourishing bush stands bare from now on, for all to see, and nobody is told that it stays so. */
export function removeNourishing(world: World): void {
  const nourishing = hardyColour(world) === 'amber' ? 'violet' : 'amber';
  world.patches = world.patches.map((patch) =>
    patch.kind === nourishing ? { ...patch, portions: 0, capacity: 0, regrowth: 0 } : patch,
  );
}

export interface ChoiceRecord extends ForageDecision {
  villager: number;
}

/**
 * Runs the world for a number of days, reporting every foraging choice.
 * `schedule` may change the world at the start of given days (1-based).
 */
export function runDays(
  world: World,
  days: number,
  onChoice?: (choice: ChoiceRecord) => void,
  schedule: Record<number, (w: World) => void> = {},
): void {
  const end = world.tick + days * TICKS_PER_DAY;
  const counts = new Map(world.villagers.map((v) => [v.id, v.learning.decisions]));
  while (world.tick < end) {
    if (world.tick % TICKS_PER_DAY === 0) schedule[world.tick / TICKS_PER_DAY + 1]?.(world);
    step(world);
    if (!onChoice) continue;
    for (const v of world.villagers) {
      if (v.learning.decisions === counts.get(v.id)) continue;
      counts.set(v.id, v.learning.decisions);
      if (v.learning.lastDecision) onChoice({ ...v.learning.lastDecision, villager: v.id });
    }
  }
}

/**
 * Runs the world, reporting every trip to a bush once it has ended. A villager
 * whose trip failed chooses its next bush in the same tick, so the trip is
 * followed by its own record, not looked up on the villager afterwards.
 */
export function followTrips(
  world: World,
  ticks: number,
  onEnd: (trip: BushChoice) => void,
  schedule: Record<number, (w: World) => void> = {},
): void {
  const latest = new Map<number, BushChoice>();
  const counted = new Set<BushChoice>();
  const end = world.tick + ticks;
  while (world.tick < end) {
    if (world.tick % TICKS_PER_DAY === 0) schedule[world.tick / TICKS_PER_DAY + 1]?.(world);
    step(world);
    for (const v of world.villagers) {
      const now = v.learning.lastBush;
      for (const trip of [latest.get(v.id), now]) {
        if (!trip || trip.food === 'fish' || trip.ate === null || counted.has(trip)) continue;
        counted.add(trip);
        onEnd(trip);
      }
      if (now) latest.set(v.id, now);
    }
  }
}

/** The Long Dry's weather with no interventions: drought from the start of day 6 through day 24. */
export const LONG_DRY_WEATHER: Record<number, (w: World) => void> = {
  6: (w) => applyCommand(w, { type: 'setWeather', weather: 'drought' }),
  25: (w) => applyCommand(w, { type: 'setWeather', weather: 'normal' }),
};
