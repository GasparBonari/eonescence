/**
 * Local saves in IndexedDB: one autosave slot holding the whole world (plain
 * data, so it stores as-is: learned values, pending choices, random streams and
 * challenge progress included). Works in the worker and on the main thread.
 */
import { ENGINE_VERSION, layToRest, type Villager, type World } from '../sim';

const DB_NAME = 'eonescence';
const STORE = 'saves';
const SLOT = 'autosave';

export interface SaveRecord {
  engineVersion: number;
  /** Wall-clock time of the save, for display only. */
  savedAt: number;
  world: World;
}

export type LoadResult =
  | { kind: 'loaded'; world: World }
  | { kind: 'none' }
  | { kind: 'incompatible'; engineVersion: number }
  | { kind: 'unavailable' };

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

export function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = run(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(request.result);
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          reject(tx.error ?? new Error('IndexedDB transaction failed'));
        };
      }),
  );
}

export async function saveWorld(world: World, now: number): Promise<boolean> {
  const record: SaveRecord = { engineVersion: ENGINE_VERSION, savedAt: now, world };
  try {
    await transaction('readwrite', (store) => store.put(record, SLOT));
    return true;
  } catch {
    return false;
  }
}

/** Removes the autosave, so the next start is a fresh world. Resolves false if storage failed. */
export async function deleteSave(): Promise<boolean> {
  try {
    await transaction('readwrite', (store) => store.delete(SLOT));
    return true;
  } catch {
    return false;
  }
}

export async function loadWorld(): Promise<LoadResult> {
  let record: SaveRecord | undefined;
  try {
    record = (await transaction('readonly', (store) => store.get(SLOT))) as SaveRecord | undefined;
  } catch {
    return { kind: 'unavailable' };
  }
  if (!record) return { kind: 'none' };
  const world = savedWorld(record);
  return world ? { kind: 'loaded', world } : { kind: 'incompatible', engineVersion: record.engineVersion };
}

/** The world in a save, or null if another engine version made it: its rules, or what it keeps, were different. */
export function savedWorld({ engineVersion, world }: SaveRecord): World | null {
  if (!world || engineVersion !== ENGINE_VERSION || world.engineVersion !== ENGINE_VERSION) return null;
  // Engine 35 first came without a record of recent work. It changes nothing villagers do, so such a village goes on and starts one.
  for (const v of world.villagers) (v as Partial<Villager>).recentWork ??= [];
  // Nor did it first keep the buried apart. Theirs become records now.
  (world as Partial<World>).ancestors ??= [];
  (world as Partial<World>).shapes ??= [];
  layToRest(world);
  return world;
}
