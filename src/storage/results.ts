/**
 * Personal bests in The Long Dry: the best result for each world played, kept
 * in this browser only. Nothing is sent anywhere; a best travels only as a
 * share link that replays it.
 */
import { isBetter, type RunResult } from '../ui/runs';
import { transaction } from './saves';

const KEY = 'bests';
/** The most worlds kept; the least recently played is dropped first. */
const MAX_WORLDS = 200;

export interface Recorded {
  result: RunResult;
  /** The best for this world after recording, which may be `result`. */
  best: RunResult;
  /** The best before this result, if the world was played before. */
  previous: RunResult | null;
}

function isResult(x: unknown): x is RunResult {
  if (typeof x !== 'object' || x === null) return false;
  const r = x as Partial<RunResult>;
  return (
    typeof r.seed === 'string' &&
    typeof r.won === 'boolean' &&
    typeof r.alive === 'number' &&
    typeof r.endDay === 'number' &&
    typeof r.run === 'string' &&
    typeof r.version === 'number' &&
    typeof r.at === 'number'
  );
}

/** Best result per world, most recently played first. Empty if nothing is saved or storage is unavailable. */
export async function loadBests(): Promise<RunResult[]> {
  try {
    const stored: unknown = await transaction('readonly', (store) => store.get(KEY));
    return Array.isArray(stored) ? stored.filter(isResult).sort((a, b) => b.at - a.at) : [];
  } catch {
    return [];
  }
}

/** Records a finished game and returns how it compares with the best for its world. */
export async function recordResult(result: RunResult): Promise<Recorded> {
  const bests = await loadBests();
  const previous = bests.find((b) => b.seed === result.seed) ?? null;
  const best = previous && !isBetter(result, previous) ? { ...previous, at: result.at } : result;
  const kept = [best, ...bests.filter((b) => b.seed !== result.seed)].slice(0, MAX_WORLDS);
  try {
    await transaction('readwrite', (store) => store.put(kept, KEY));
  } catch {
    // Storage unavailable: the comparison still shows for this game.
  }
  return { result, best, previous };
}
