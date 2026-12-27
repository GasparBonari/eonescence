/**
 * Personal bests: the best result for each challenge and world played, kept
 * in this browser only. Nothing is sent anywhere; a best travels only as a
 * share link that replays it.
 */
import { isBetter, type RunResult } from '../ui/runs';
import { asked, transaction } from './saves';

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
    const stored: unknown = await transaction('readonly', (store) => asked(store.get(KEY)));
    if (!Array.isArray(stored)) return [];
    // Results from before there were two challenges are The Long Dry's.
    return stored
      .filter(isResult)
      .map((r) => ({ ...r, challenge: r.challenge ?? 'longDry' }))
      .sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}

/** Records a finished game and returns how it compares with the best for its world. */
export async function recordResult(result: RunResult): Promise<Recorded> {
  const bests = await loadBests();
  const sameWorld = (b: RunResult) => b.seed === result.seed && b.challenge === result.challenge;
  const previous = bests.find(sameWorld) ?? null;
  const best = previous && !isBetter(result, previous) ? { ...previous, at: result.at } : result;
  const kept = [best, ...bests.filter((b) => !sameWorld(b))].slice(0, MAX_WORLDS);
  try {
    await transaction('readwrite', (store) => asked(store.put(kept, KEY)));
  } catch {
    // Storage unavailable: the comparison still shows for this game.
  }
  return { result, best, previous };
}
