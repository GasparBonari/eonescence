import { checkChallengeEnd, isOver, updateChallengeWeather } from './challenge';
import { isUp } from './ages';
import { planBridges } from './bridges';
import { spreadFromBodies } from './burial';
import { learnFromTheIll } from './catching';
import { writeChronicle } from './chronicle';
import { keepCompany, wakeUp } from './company';
import { DROUGHT_TRANSITION_TICKS, TICKS_PER_DAY } from './constants';
import { advanceCampfires } from './fire';
import { liveTogether } from './families';
import { forgetGathered } from './gathering';
import { growFields, regrowPatches, restSoil } from './food';
import { learnFromBodies, learnFromDay } from './activity';
import { noteAge, noteSafe } from './diary';
import { notePreference } from './learning';
import { thinkOfLeaving } from './moving';
import { wearPaths } from './paths';
import { layToRest } from './people';
import { tendGround } from './planting';
import { noteShaped } from './shaping';
import type { World } from './types';
import { noteEmpty } from './village';
import { decide, finishTimedTasks, move, resolveClaims, updateNeeds } from './villager';
import { talk } from './talk';
import { noteWays } from './ways';
import { advanceSky } from './weather';
import { growTrees } from './woods';

/**
 * Advances the world by one fixed tick, in place. Phase order is part of the
 * rules: weather and sky, homes, couples and births, regrowth, needs, bodies,
 * company, talk, decisions, movement, interactions. Last, whoever was buried leaves the villagers, villages left empty are noted, and the chronicle is written. A challenge that has ended doesn't advance.
 */
export function step(world: World): void {
  if (isOver(world)) return;
  updateChallengeWeather(world);
  advanceWeather(world);
  advanceSky(world);
  advanceCampfires(world);
  learnFromDay(world);
  wakeUp(world);
  liveTogether(world);
  thinkOfLeaving(world);
  if (world.tick % TICKS_PER_DAY === 0) writeDiaries(world);
  regrowPatches(world);
  restSoil(world);
  growFields(world);
  growTrees(world);
  wearPaths(world);
  tendGround(world);
  planBridges(world);
  forgetGathered(world);
  for (const v of world.villagers) if (v.alive) updateNeeds(world, v);
  spreadFromBodies(world);
  learnFromBodies(world);
  learnFromTheIll(world);
  for (const v of world.villagers) if (v.alive) keepCompany(world, v);
  for (const v of world.villagers) if (v.alive) talk(world, v);
  for (const v of world.villagers) if (isUp(v, world.tick) && world.tick >= v.nextDecisionTick) decide(world, v);
  for (const v of world.villagers) if (v.alive) move(world, v);
  resolveClaims(world);
  for (const v of world.villagers) if (isUp(v, world.tick)) finishTimedTasks(world, v);
  noteWays(world);
  if ((world.tick + 1) % TICKS_PER_DAY === 0) for (const v of world.villagers) if (v.alive) noteShaped(v, world.tick);
  layToRest(world);
  noteEmpty(world);
  world.tick += 1;
  writeChronicle(world);
  checkChallengeEnd(world);
}

/** Once a day, what only shows over time: out of danger, grown up or old, and a new favourite berry. */
function writeDiaries(world: World): void {
  for (const v of world.villagers) {
    if (!v.alive) continue;
    noteSafe(v, world.tick);
    noteAge(v, world.tick);
    notePreference(world, v);
  }
}

function advanceWeather(world: World): void {
  const target = world.weather === 'drought' ? 1 : 0;
  const delta = 1 / DROUGHT_TRANSITION_TICKS;
  if (world.droughtLevel < target) world.droughtLevel = Math.min(target, world.droughtLevel + delta);
  else if (world.droughtLevel > target) world.droughtLevel = Math.max(target, world.droughtLevel - delta);
}
