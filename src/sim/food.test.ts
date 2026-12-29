import { describe, expect, it } from 'vitest';
import { applyCommand } from './commands';
import { PATCH_REGROWTH_PER_DAY, TICKS_PER_DAY } from './constants';
import { regrowPatches } from './food';
import { cellX, cellZ } from './grid';
import type { BerryColour, Illness, World } from './types';
import { resolveClaims } from './villager';
import { createWorld } from './world';

const DAYS = 20;

/** Portions regrown by every patch of one colour from empty over DAYS days. */
function regrownOver(world: World, colour: BerryColour): number {
  const patches = world.patches.filter((p) => p.kind === colour);
  for (const p of patches) {
    p.portions = 0;
    p.regrowth = 0;
    (p as { capacity: number }).capacity = 1000; // measure the rate, not the cap
  }
  for (let t = 0; t < DAYS * TICKS_PER_DAY; t++) regrowPatches(world);
  return patches.reduce((sum, p) => sum + p.portions + p.regrowth, 0) / patches.length;
}

describe('food', () => {
  it('drought cuts actual regrowth to 20% for the nourishing berry and 80% for the hardy one', () => {
    const normal = createWorld('riverbend', { startSeason: 'summer' });
    const nourishing: BerryColour = normal.roles.amber === 'nourishing' ? 'amber' : 'violet';
    const hardy: BerryColour = nourishing === 'amber' ? 'violet' : 'amber';
    const expected = DAYS * PATCH_REGROWTH_PER_DAY;
    expect(regrownOver(normal, nourishing)).toBeCloseTo(expected, 0);

    const dry = createWorld('riverbend', { startSeason: 'summer' });
    applyCommand(dry, { type: 'setWeather', weather: 'drought' });
    expect(regrownOver(dry, nourishing)).toBeCloseTo(expected * 0.2, 0);
    const dry2 = createWorld('riverbend', { startSeason: 'summer' });
    applyCommand(dry2, { type: 'setWeather', weather: 'drought' });
    expect(regrownOver(dry2, hardy)).toBeCloseTo(expected * 0.8, 0);
  });

  it('lets each portion be eaten only once when villagers arrive together', () => {
    const world = createWorld('riverbend');
    const patch = world.patches[0]!;
    patch.portions = 2;
    const diners = world.villagers.slice(1, 4);
    for (const v of diners) {
      v.x = cellX(world.terrain, patch.cell);
      v.z = cellZ(world.terrain, patch.cell);
      v.hunger = 60;
      v.task = {
        kind: 'forage',
        patchId: patch.id,
        destination: patch.cell,
        secondHelping: false,
        seen: { portionsSeen: 1, tickSeen: 0 },
      };
      v.path = [];
      v.pathIndex = 0;
    }
    resolveClaims(world);
    expect(patch.portions).toBe(0);
    const ate = diners.filter((v) => v.task.kind === 'eat');
    const failed = diners.filter((v) => v.events.at(-1)?.kind === 'emptyPatch');
    expect(ate).toHaveLength(2);
    expect(failed).toHaveLength(1);
  });

  it('makes villagers ill from the hardy berry only', () => {
    const world = createWorld('beta');
    const hardy: BerryColour = world.roles.amber === 'hardy' ? 'amber' : 'violet';
    let caught = { hardy: 0, nourishing: 0 };
    for (const patch of world.patches.filter((p) => p.kind !== 'drop')) {
      const v = world.villagers[5]!;
      for (let k = 0; k < 10; k++) {
        v.sick = null;
        v.hunger = 80;
        patch.portions = 1;
        v.x = cellX(world.terrain, patch.cell);
        v.z = cellZ(world.terrain, patch.cell);
        v.task = {
          kind: 'forage',
          patchId: patch.id,
          destination: patch.cell,
          secondHelping: false,
          seen: { portionsSeen: 1, tickSeen: 0 },
        };
        v.path = [];
        resolveClaims(world);
        const key = patch.kind === hardy ? 'hardy' : 'nourishing';
        caught = { ...caught, [key]: caught[key] + ((v.sick as Illness | null)?.level ?? 0) };
      }
    }
    expect(caught.nourishing).toBe(0);
    expect(caught.hardy).toBeGreaterThan(0);
  });
});
