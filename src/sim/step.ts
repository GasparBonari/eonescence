import { checkChallengeEnd, isOver, updateChallengeWeather } from './challenge';
import { spreadFromBodies } from './burial';
import { DROUGHT_TRANSITION_TICKS } from './constants';
import { advanceCampfire } from './fire';
import { growFields, regrowPatches } from './food';
import { learnFromBodies, learnFromDay } from './activity';
import type { World } from './types';
import { decide, finishTimedTasks, move, resolveClaims, updateNeeds } from './villager';
import { talk } from './talk';
import { advanceSky } from './weather';

/**
 * Advances the world by one fixed tick, in place. Phase order is part of the
 * rules: weather and sky, regrowth, needs, bodies, talk, decisions, movement, interactions. A
 * challenge that has ended doesn't advance.
 */
export function step(world: World): void {
  if (isOver(world)) return;
  updateChallengeWeather(world);
  advanceWeather(world);
  advanceSky(world);
  advanceCampfire(world);
  learnFromDay(world);
  regrowPatches(world);
  growFields(world);
  for (const v of world.villagers) if (v.alive) updateNeeds(world, v);
  spreadFromBodies(world);
  learnFromBodies(world);
  for (const v of world.villagers) if (v.alive) talk(world, v);
  for (const v of world.villagers) if (v.alive && world.tick >= v.nextDecisionTick) decide(world, v);
  for (const v of world.villagers) if (v.alive) move(world, v);
  resolveClaims(world);
  for (const v of world.villagers) if (v.alive) finishTimedTasks(world, v);
  world.tick += 1;
  checkChallengeEnd(world);
}

function advanceWeather(world: World): void {
  const target = world.weather === 'drought' ? 1 : 0;
  const delta = 1 / DROUGHT_TRANSITION_TICKS;
  if (world.droughtLevel < target) world.droughtLevel = Math.min(target, world.droughtLevel + delta);
  else if (world.droughtLevel > target) world.droughtLevel = Math.max(target, world.droughtLevel - delta);
}
