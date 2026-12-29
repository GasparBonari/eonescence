import { describe, expect, it } from 'vitest';
import { createWorld, ENGINE_VERSION, villageName } from '../sim';
import { OLDEST_VERSION } from './upgrade';
import { latest, newVillage, openProblem, type SavedVillage } from './villages';

const village = (over: Partial<SavedVillage>): SavedVillage => ({
  ...newVillage(createWorld('riverbend'), [], 0),
  ...over,
});

describe('village names', () => {
  it('come from the seed, and are the same for everyone', () => {
    expect(villageName('riverbend', [])).toBe('Riverbend');
    expect(villageName('willow-4821', [])).toMatch(/^Willow[a-z]+$/);
    expect(villageName('willow-4821', [])).toBe(villageName('willow-4821', []));
    expect(villageName('day-2026-12-27', [])).toMatch(/^[A-Z][a-z]+$/);
  });

  it('are never those of another saved village', () => {
    expect(villageName('riverbend', ['Riverbend'])).toBe('Riverbend II');
    const taken: string[] = [];
    for (let i = 0; i < 25; i++) taken.push(villageName('willow-4821', taken));
    expect(new Set(taken).size).toBe(25);
  });
});

describe('a saved village', () => {
  it('has a name if it is one to come back to, and says how it is', () => {
    expect(village({})).toMatchObject({ name: 'Riverbend', mode: 'sandbox', tick: 0, alive: 50 });
    const game = newVillage(createWorld('riverbend', { challenge: 'winter' }), [], 0);
    expect(game).toMatchObject({ name: '', mode: 'winter', rules: [{ version: ENGINE_VERSION, fromTick: 0 }] });
  });

  it('opens unless it is too old, too new, or a game under other rules', () => {
    expect(openProblem({ mode: 'sandbox', engineVersion: OLDEST_VERSION })).toBeNull();
    expect(openProblem({ mode: 'sandbox', engineVersion: OLDEST_VERSION - 1 })).toBe('older');
    expect(openProblem({ mode: 'sandbox', engineVersion: ENGINE_VERSION + 1 })).toBe('newer');
    expect(openProblem({ mode: 'longDry', engineVersion: ENGINE_VERSION })).toBeNull();
    expect(openProblem({ mode: 'longDry', engineVersion: ENGINE_VERSION - 1 })).toBe('older');
  });

  it('is the one to go on with if it was played last, in this mode and of this seed', () => {
    const saved = [
      village({ id: 'a', seed: 'riverbend', playedAt: 1 }),
      village({ id: 'b', seed: 'willow-1', playedAt: 3 }),
      village({ id: 'c', seed: 'riverbend', playedAt: 2 }),
      village({ id: 'd', seed: 'willow-1', playedAt: 4, engineVersion: 1 }),
      village({ id: 'e', seed: 'riverbend', playedAt: 5, mode: 'winter' }),
    ];
    expect(latest(saved, 'sandbox', 'riverbend')?.id).toBe('c');
    // Not the last one, which can't be opened.
    expect(latest(saved, 'sandbox', null)?.id).toBe('b');
    expect(latest(saved, 'winter', null)?.id).toBe('e');
    expect(latest(saved, 'longDry', null)).toBeNull();
    expect(latest(saved.slice(3, 4), 'sandbox', null)?.id).toBe('d');
  });
});
