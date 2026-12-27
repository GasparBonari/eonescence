/**
 * Brings a saved village up to today's rules, so that one that was ever kept
 * can be opened again. Whoever raises ENGINE_VERSION adds the step that leads
 * to it here, and keeps a save of it (`npm run keep-save`): upgrade.test.ts
 * fails until both are there.
 */
import { chronicleFromRecords, ENGINE_VERSION, layToRest, type Villager, type World } from '../sim';

/** Saves from before this version can't be opened: there are no steps from them. */
export const OLDEST_VERSION = 35;

/** From one engine version to the next. */
export interface Step {
  /** What is different for the village from now on, in a sentence for the player: "Villagers grow old." */
  what: string;
  /** Adds what the next version keeps, and changes what it keeps differently. The world is still as the version before left it. */
  run: (world: World) => void;
}

/** STEPS[35] makes a 35 into a 36, and so on up to ENGINE_VERSION. */
export const STEPS: Readonly<Record<number, Step>> = {};

/**
 * What version 35 came to keep without a new version, as no rule changed: a
 * record of recent work, the buried apart from the others, and the chronicle.
 */
function complete35(world: World): void {
  for (const v of world.villagers) (v as Partial<Villager>).recentWork ??= [];
  (world as Partial<World>).ancestors ??= [];
  (world as Partial<World>).shapes ??= [];
  layToRest(world);
  // They come in the order they died, and are kept in the order they were buried.
  world.ancestors.sort((a, b) => (a.death.grave?.tick ?? 0) - (b.death.grave?.tick ?? 0));
  (world as Partial<World>).chronicle ??= chronicleFromRecords(world);
}

/** Makes an older world one of today's, in place. Says what changed for the village: nothing if it already was one. */
export function bringUpToDate(world: World, steps = STEPS, today = ENGINE_VERSION): string[] {
  if (world.engineVersion === 35) complete35(world);
  const changes: string[] = [];
  for (let version = world.engineVersion; version < today; version++) {
    const step = steps[version];
    if (!step) throw new Error(`No step from engine version ${version} to ${version + 1}`);
    step.run(world);
    (world as { engineVersion: number }).engineVersion = version + 1;
    changes.push(step.what);
  }
  return changes;
}
