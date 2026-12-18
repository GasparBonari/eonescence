import { describe, expect, it } from 'vitest';
import { MAP_HALF_SIZE, TICKS_PER_SECOND, VILLAGER_COUNT, createWorld, step, type World } from './index';

function run(world: World, ticks: number): World {
  for (let i = 0; i < ticks; i++) step(world);
  return world;
}

describe('headless simulation', () => {
  it('creates 50 villagers, with Mira in every seed', () => {
    for (const seed of ['riverbend', 'a', 'b', 'drought-42']) {
      const world = createWorld(seed);
      expect(world.villagers).toHaveLength(VILLAGER_COUNT);
      expect(world.villagers[0]?.name).toBe('Mira');
      expect(new Set(world.villagers.map((v) => v.id)).size).toBe(VILLAGER_COUNT);
    }
  });

  it('produces identical runs for the same seed', () => {
    const a = run(createWorld('riverbend'), 60 * TICKS_PER_SECOND);
    const b = run(createWorld('riverbend'), 60 * TICKS_PER_SECOND);
    expect(a).toEqual(b);
  });

  it('produces different runs for different seeds', () => {
    const a = run(createWorld('riverbend'), 100);
    const b = run(createWorld('elsewhere'), 100);
    expect(a.villagers.map((v) => v.x)).not.toEqual(b.villagers.map((v) => v.x));
  });

  it('continues identically after a save and restore mid-run', () => {
    const live = run(createWorld('riverbend'), 250);
    const restored = structuredClone(live);
    run(live, 250);
    run(restored, 250);
    expect(restored).toEqual(live);
  });

  it('keeps villagers moving and on the map', () => {
    const world = createWorld('riverbend');
    const start = world.villagers.map((v) => [v.x, v.z]);
    run(world, 30 * TICKS_PER_SECOND);
    expect(world.tick).toBe(300);
    const moved = world.villagers.filter((v, i) => v.x !== start[i]?.[0] || v.z !== start[i]?.[1]);
    expect(moved.length).toBeGreaterThan(VILLAGER_COUNT * 0.9);
    for (const v of world.villagers) {
      expect(Math.abs(v.x)).toBeLessThanOrEqual(MAP_HALF_SIZE);
      expect(Math.abs(v.z)).toBeLessThanOrEqual(MAP_HALF_SIZE);
    }
  });
});
