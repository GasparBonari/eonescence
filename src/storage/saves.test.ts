import { describe, expect, it } from 'vitest';
import { createWorld, ENGINE_VERSION, everyDeath, lifeOfAncestor, step, TICKS_PER_DAY, type World } from '../sim';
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

  it('turns the buried into records, from before they were kept apart', () => {
    const world = createWorld('riverbend');
    const people = [...world.villagers];
    while (world.ancestors.length === 0 && world.tick < 60 * TICKS_PER_DAY) step(world);
    const old: Partial<World> = { ...world, villagers: people, deaths: everyDeath(world) };
    delete old.ancestors;
    delete old.shapes;
    const opened = savedWorld({ engineVersion: ENGINE_VERSION, savedAt: 0, world: old as World })!;
    expect(opened.villagers).toEqual(world.villagers);
    expect(opened.deaths).toEqual(world.deaths);
    const [a] = opened.ancestors;
    expect(opened.ancestors).toHaveLength(1);
    expect(a!.id).toBe(world.ancestors[0]!.id);
    expect(lifeOfAncestor(opened, a!).diary).toEqual(lifeOfAncestor(world, world.ancestors[0]!).diary);
  });
});
