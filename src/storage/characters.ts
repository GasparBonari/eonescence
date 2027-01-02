/**
 * Your villagers: the name, traits and looks of every villager the player has
 * created, kept in this browser so they can be brought into another world.
 * Only who they are is kept, never what they learned: which berry is harmful
 * changes from world to world.
 */
import { CLOTHING_COLOURS, HAIR_COLOURS, TRAIT_KEYS, TRAIT_MAX, TRAIT_MIN, type Looks, type Traits } from '../sim';
import { asked, transaction } from './saves';

const KEY = 'characters';
/** The most villagers kept; the oldest is dropped first. */
export const MAX_SAVED_CHARACTERS = 10;

export interface SavedCharacter {
  name: string;
  traits: Traits;
  looks: Looks;
  /** Wall-clock time it was last created or brought back, for ordering only. */
  savedAt: number;
}

const index = (x: unknown, count: number) => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < count;

/** Fills in traits added since a villager was saved, at the norm. */
export function withNewTraits(x: unknown): unknown {
  if (typeof x !== 'object' || x === null) return x;
  const traits = (x as Partial<SavedCharacter>).traits;
  if (typeof traits !== 'object' || traits === null) return x;
  const added: Partial<Traits> = {
    strength: 1,
    intelligence: 1,
    coldResistance: 1,
    illnessResistance: 1,
    metabolism: 1,
    longevity: 1,
  };
  return { ...x, traits: { ...added, ...traits } };
}

export function isCharacter(x: unknown): x is SavedCharacter {
  if (typeof x !== 'object' || x === null) return false;
  const c = x as Partial<SavedCharacter>;
  return (
    typeof c.name === 'string' &&
    typeof c.savedAt === 'number' &&
    typeof c.traits === 'object' &&
    c.traits !== null &&
    TRAIT_KEYS.every((k) => {
      const v = (c.traits as Partial<Traits>)[k];
      return typeof v === 'number' && v >= TRAIT_MIN && v <= TRAIT_MAX;
    }) &&
    typeof c.looks === 'object' &&
    c.looks !== null &&
    index(c.looks.clothing, CLOTHING_COLOURS) &&
    index(c.looks.hair, HAIR_COLOURS)
  );
}

/** Newest first. Empty if nothing is saved or storage is unavailable. */
export async function loadCharacters(): Promise<SavedCharacter[]> {
  try {
    const stored: unknown = await transaction('readonly', (store) => asked(store.get(KEY)));
    return Array.isArray(stored)
      ? stored
          .map(withNewTraits)
          .filter(isCharacter)
          .sort((a, b) => b.savedAt - a.savedAt)
      : [];
  } catch {
    return [];
  }
}

async function store(list: SavedCharacter[]): Promise<SavedCharacter[]> {
  const kept = list.slice(0, MAX_SAVED_CHARACTERS);
  try {
    await transaction('readwrite', (s) => asked(s.put(kept, KEY)));
  } catch {
    // Storage unavailable: the list still works for this visit.
  }
  return kept;
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Saves a villager (replacing one with the same name) and returns the new list, newest first. */
export async function rememberCharacter(character: SavedCharacter): Promise<SavedCharacter[]> {
  const others = (await loadCharacters()).filter((c) => !sameName(c.name, character.name));
  return store([character, ...others]);
}

export async function forgetCharacter(name: string): Promise<SavedCharacter[]> {
  return store((await loadCharacters()).filter((c) => !sameName(c.name, name)));
}
