/**
 * Saved villages in IndexedDB, any number of them. Each has two records: its
 * world (plain data, so it stores as-is: learned values, pending choices,
 * random streams and challenge progress included), and what the list of
 * villages shows (villages.ts), so that the list opens without every world.
 * Works in the worker and on the main thread. Everything here rejects when
 * storage isn't available.
 */
import type { World } from '../sim';
import { bringUpToDate } from './upgrade';
import { newId, newVillage, openProblem, summaryOf, type SavedVillage } from './villages';

const DB_NAME = 'eonescence';
const STORE = 'saves';
/** The one save there was before villages had names. */
const OLD_SLOT = 'autosave';

const aboutKey = (id: string) => `village:${id}`;
const worldKey = (id: string) => `world:${id}`;
const ALL_VILLAGES = ['village:', 'village:\uffff'] as const;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open IndexedDB'));
  });
}

/** What a request to the store answers. */
export const asked = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });

/** Runs requests that belong together: all of them happen, or none. `run` may wait only for the store. */
export async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => Promise<T>): Promise<T> {
  const db = await open();
  try {
    const tx = db.transaction(STORE, mode);
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    });
    const result = run(tx.objectStore(STORE)).catch((error: unknown) => {
      if (!tx.error) tx.abort();
      throw error;
    });
    return (await Promise.all([result, done]))[0];
  } finally {
    db.close();
  }
}

const readVillages = (store: IDBObjectStore): Promise<SavedVillage[]> =>
  asked(store.getAll(IDBKeyRange.bound(...ALL_VILLAGES)) as IDBRequest<SavedVillage[]>);

function put(store: IDBObjectStore, village: SavedVillage, world: World): void {
  store.put(world, worldKey(village.id));
  store.put(village, aboutKey(village.id));
}

function remove(store: IDBObjectStore, id: string): void {
  store.delete(worldKey(id));
  store.delete(aboutKey(id));
}

/** Every saved village, the last played first. The one from before there were several becomes one of them. */
export function listVillages(): Promise<SavedVillage[]> {
  return transaction('readwrite', async (store) => {
    const villages = await readVillages(store);
    const old = (await asked(store.get(OLD_SLOT))) as { savedAt: number; world: World } | undefined;
    if (old?.world) {
      const village = newVillage(old.world, villages, old.savedAt);
      put(store, village, old.world);
      store.delete(OLD_SLOT);
      villages.push(village);
    }
    return villages.sort((a, b) => b.playedAt - a.playedAt);
  });
}

export interface OpenedVillage {
  village: SavedVillage;
  world: World;
  /** What is different since it was saved, if the rules changed. */
  changes: string[];
}

/** The village in the world goes by the name its save has. A challenge's game has none, and its village keeps its own. */
function nameVillage(world: World, { name }: SavedVillage): void {
  if (name) world.villages[0]!.name = name;
}

/** Opens a village to play it: from now on only this opening may save it. Null if it isn't there or can't be opened. */
export async function openVillage(id: string, now: number): Promise<OpenedVillage | null> {
  const saved = await transaction('readwrite', async (store) => {
    const about = (await asked(store.get(aboutKey(id)))) as SavedVillage | undefined;
    const world = (await asked(store.get(worldKey(id)))) as World | undefined;
    if (!about || !world || openProblem(about)) return null;
    const village = { ...about, playedAt: now, holder: newId() };
    store.put(village, aboutKey(id));
    return { village, world };
  });
  if (!saved) return null;
  const { village, world } = saved;
  const changes = bringUpToDate(world);
  nameVillage(world, village);
  if (world.engineVersion !== village.engineVersion)
    village.rules = [...village.rules, { version: world.engineVersion, fromTick: world.tick }];
  return { village, world, changes };
}

/**
 * Saves a village and gives its new record, or null if it was opened again
 * somewhere else, which then has the say. A challenge's game replaces the one
 * before: they aren't villages to come back to.
 */
export function saveVillage(village: SavedVillage, world: World, now: number): Promise<SavedVillage | null> {
  return transaction('readwrite', async (store) => {
    const stored = (await asked(store.get(aboutKey(village.id)))) as SavedVillage | undefined;
    if (stored && stored.holder !== village.holder) return null;
    if (village.mode !== 'sandbox')
      for (const other of await readVillages(store))
        if (other.mode !== 'sandbox' && other.id !== village.id) remove(store, other.id);
    // The name may have been changed since: the stored one is right.
    const saved = { ...village, name: stored?.name ?? village.name, ...summaryOf(world), playedAt: now };
    nameVillage(world, saved);
    put(store, saved, world);
    return saved;
  });
}

export function renameVillage(id: string, name: string): Promise<void> {
  return transaction('readwrite', async (store) => {
    const village = (await asked(store.get(aboutKey(id)))) as SavedVillage | undefined;
    if (village) store.put({ ...village, name }, aboutKey(id));
  });
}

export function deleteVillage(id: string): Promise<void> {
  return transaction('readwrite', async (store) => remove(store, id));
}
