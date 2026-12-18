import {
  MAP_HALF_SIZE,
  REST_TICKS_MAX,
  REST_TICKS_MIN,
  TICKS_PER_SECOND,
  WALK_SPEED_PER_SECOND,
  WANDER_RADIUS,
} from './constants';
import { nextInt, nextRange } from './rng';
import type { Villager, World } from './types';

const STEP_DISTANCE = WALK_SPEED_PER_SECOND / TICKS_PER_SECOND;

/** Advances the world by one fixed tick, in place. */
export function step(world: World): void {
  for (const villager of world.villagers) {
    updateVillager(villager);
  }
  world.tick += 1;
}

/** Placeholder behaviour: wander between random spots near the village centre. */
function updateVillager(v: Villager): void {
  if (v.restTicks > 0) {
    v.restTicks -= 1;
    if (v.restTicks === 0) chooseDestination(v);
    return;
  }

  const dx = v.targetX - v.x;
  const dz = v.targetZ - v.z;
  const distance = Math.sqrt(dx * dx + dz * dz);
  if (distance <= STEP_DISTANCE) {
    v.x = v.targetX;
    v.z = v.targetZ;
    v.restTicks = REST_TICKS_MIN + nextInt(v.rng, REST_TICKS_MAX - REST_TICKS_MIN + 1);
    return;
  }
  v.x += (dx / distance) * STEP_DISTANCE;
  v.z += (dz / distance) * STEP_DISTANCE;
}

function chooseDestination(v: Villager): void {
  const limit = Math.min(WANDER_RADIUS, MAP_HALF_SIZE - 1);
  v.targetX = nextRange(v.rng, -limit, limit);
  v.targetZ = nextRange(v.rng, -limit, limit);
}

export function isMoving(v: Villager): boolean {
  return v.restTicks === 0;
}
