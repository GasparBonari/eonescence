/**
 * What is kept about each saved village besides its world, and which of them
 * can be opened. Pure, so it is unit tested; saves.ts does the storing.
 */
import { ENGINE_VERSION, villageName, type World } from '../sim';
import type { WorldMode } from '../worker/protocol';
import { OLDEST_VERSION } from './upgrade';

export interface SavedVillage {
  id: string;
  /** Given by the player, or made from the seed. A challenge's game has none: the challenge's name says enough. */
  name: string;
  seed: string;
  mode: WorldMode;
  /** The engine version its save is from. */
  engineVersion: number;
  tick: number;
  alive: number;
  /** Wall-clock time it was last opened or saved. */
  playedAt: number;
  /** Which opening of the village may save it, always the latest: a tab left open must not undo what another played since. */
  holder: string;
  /** The engine versions it lived by, and from which tick. */
  rules: { version: number; fromTick: number }[];
}

export const VILLAGE_NAME_MAX_LENGTH = 24;

/** Different every time, also where `crypto.randomUUID` is missing (a page opened over plain http). */
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const modeOf = (world: World): WorldMode => world.challenge?.kind ?? 'sandbox';

/** What a save says about the world in it. */
export const summaryOf = (world: World) => ({
  engineVersion: world.engineVersion,
  tick: world.tick,
  alive: world.villagers.filter((v) => v.alive).length,
});

/** The record of a world that isn't saved yet. */
export function newVillage(world: World, others: readonly SavedVillage[], now: number): SavedVillage {
  const mode = modeOf(world);
  const names = [...others, ...world.villages.slice(1)].map((v) => v.name);
  return {
    id: newId(),
    name: mode === 'sandbox' ? villageName(world.seed, names) : '',
    seed: world.seed,
    mode,
    ...summaryOf(world),
    playedAt: now,
    holder: newId(),
    rules: [{ version: world.engineVersion, fromTick: 0 }],
  };
}

/**
 * Why a village can't be opened, or null. A challenge isn't carried over to new
 * rules: its result and its share link would be of a game nobody can play.
 */
export function openProblem({
  mode,
  engineVersion,
}: Pick<SavedVillage, 'mode' | 'engineVersion'>): 'older' | 'newer' | null {
  if (engineVersion > ENGINE_VERSION) return 'newer';
  return engineVersion < (mode === 'sandbox' ? OLDEST_VERSION : ENGINE_VERSION) ? 'older' : null;
}

/** The last village played in this mode, of this seed or of any (null). One that can be opened, if there is any. */
export function latest(villages: readonly SavedVillage[], mode: WorldMode, seed: string | null): SavedVillage | null {
  const fit = villages
    .filter((v) => v.mode === mode && (seed === null || v.seed === seed))
    .sort((a, b) => b.playedAt - a.playedAt);
  return fit.find((v) => openProblem(v) === null) ?? fit[0] ?? null;
}
