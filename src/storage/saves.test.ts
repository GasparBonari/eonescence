import { describe, expect, it } from 'vitest';
import { createWorld, ENGINE_VERSION } from '../sim';
import { savedWorld } from './saves';

describe('opening a saved village', () => {
  const save = (engineVersion: number, challenge = false) => ({
    engineVersion,
    savedAt: 0,
    world: { ...createWorld('riverbend', challenge ? { challenge: 'longDry' } : {}), engineVersion },
  });

  it('goes on with one from this engine, a challenge too, and refuses any other', () => {
    for (const challenge of [false, true]) {
      const today = save(ENGINE_VERSION, challenge);
      expect(savedWorld(today)).toBe(today.world);
      expect(savedWorld(save(ENGINE_VERSION - 1, challenge))).toBeNull();
    }
  });

  it('lets villagers saved before their recent work was kept start a record of it', () => {
    const old = save(ENGINE_VERSION);
    for (const v of old.world.villagers) delete (v as Partial<typeof v>).recentWork;
    expect(savedWorld(old)?.villagers.every((v) => v.recentWork.length === 0)).toBe(true);
  });
});
