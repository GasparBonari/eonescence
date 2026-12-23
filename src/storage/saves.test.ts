import { describe, expect, it } from 'vitest';
import { createWorld, ENGINE_VERSION, step } from '../sim';
import { savedWorld } from './saves';

describe('opening a saved village', () => {
  const save = (engineVersion: number, challenge = false) => ({
    engineVersion,
    savedAt: 0,
    world: { ...createWorld('riverbend', challenge ? { challenge: 'longDry' } : {}), engineVersion },
  });

  it('goes on with a sandbox from engine 23 on its own map, and saves it as today’s', () => {
    const old = save(23);
    const world = savedWorld(old)!;
    expect(world.engineVersion).toBe(ENGINE_VERSION);
    expect(world.terrain).toBe(old.world.terrain);
    step(world);
    expect(world.tick).toBe(1);
  });

  it('refuses a challenge from engine 23 and anything older', () => {
    expect(savedWorld(save(23, true))).toBeNull();
    expect(savedWorld(save(22))).toBeNull();
    expect(savedWorld(save(ENGINE_VERSION, true))).not.toBeNull();
  });
});
