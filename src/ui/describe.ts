/**
 * Turns simulation state into words. Every sentence comes from real state or
 * recorded events; nothing here invents a villager's reasoning.
 */
import { REGIONS, TICKS_PER_DAY, type FoodKind, type RegionId, type Terrain, type VillagerEvent } from '../sim';
import type { PatchInfo, VillagerDetail } from '../worker/protocol';

export function foodName(kind: FoodKind): string {
  return kind === 'drop' ? 'the food drop' : `${kind} berries`;
}

export function placePhrase(terrain: Terrain, cell: number): string {
  return REGIONS[(terrain.regions[cell] ?? 0) as RegionId].phrase;
}

export function dayOf(tick: number): number {
  return Math.floor(tick / TICKS_PER_DAY) + 1;
}

export function taskText(v: VillagerDetail, patches: PatchInfo[], terrain: Terrain): string {
  const task = v.task;
  switch (task.kind) {
    case 'dead':
      return 'Dead';
    case 'forage': {
      const patch = patches[task.patchId];
      if (!patch) return 'Going for food';
      const what = `${foodName(patch.kind)} ${placePhrase(terrain, patch.cell)}`;
      return v.route.length > 0 ? `Walking to ${what}` : `Reaching for ${what}`;
    }
    case 'eat': {
      const patch = patches[task.patchId];
      return patch ? `Eating ${foodName(patch.kind)}` : 'Eating';
    }
    case 'explore':
      return `Looking for food ${placePhrase(terrain, task.destination)}`;
    case 'rest':
      return task.resting ? 'Resting' : 'Walking home to rest';
    case 'wander':
      return `Strolling ${placePhrase(terrain, task.destination)}`;
    case 'idle':
      return 'Standing about';
  }
}

export function eventText(e: VillagerEvent): string {
  const where = 'region' in e ? REGIONS[e.region].phrase : '';
  switch (e.kind) {
    case 'ate': {
      const ill = e.healthLost > 0 ? `, then felt ill (health −${Math.round(e.healthLost)})` : '';
      return `Ate ${foodName(e.food)} ${where} (hunger −${Math.round(e.hungerRelief)})${ill}`;
    }
    case 'emptyPatch':
      return `Found ${foodName(e.food)} ${where} already eaten`;
    case 'found':
      return `Spotted ${foodName(e.food)} ${where}`;
    case 'noticedDrop':
      return `Noticed a food drop ${where}`;
    case 'unreachable':
      return `Couldn't find a way to ${foodName(e.food)} ${where}`;
    case 'exploring':
      return `Knew of no food, so set out to explore ${where}`;
    case 'starving':
      return 'Started starving';
    case 'died':
      return `Died of ${e.cause}`;
  }
}
