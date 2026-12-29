import { describe, expect, it } from 'vitest';
import { Cell, cellX, cellZ, createWorld, isWalkableType } from '../sim';
import { bankHeight, BED_DEPTH, riversOf, shoreAt, SURFACE_Y } from './river';

describe('the drawn rivers', () => {
  it('cover the river cells and keep off the ground villagers walk on, in every world', () => {
    for (let k = 0; k < 40; k++) {
      const seed = `river-${k}`;
      const { terrain } = createWorld(seed, { land: k % 2 ? 'part' : 'wide' });
      const river = riversOf(terrain, seed);
      expect(river.courses).toHaveLength(k % 2 ? 1 : 2);
      for (let c = 0; c < terrain.cells.length; c++) {
        const type = terrain.cells[c] ?? Cell.Grass;
        const distance = river.distance(cellX(terrain, c), cellZ(terrain, c));
        if (type === Cell.Water) expect(distance, `${seed} water cell ${c}`).toBeLessThan(0.1);
        else if (type !== Cell.Bridge && isWalkableType(type))
          expect(distance, `${seed} walkable cell ${c}`).toBeGreaterThan(0.1);
      }
    }
  });

  it('meets the bank at the water surface, and narrows as the water sinks', () => {
    expect(bankHeight(0, 0)).toBeCloseTo(SURFACE_Y);
    expect(bankHeight(5, 0.03)).toBeCloseTo(0.03);
    expect(bankHeight(-5, 0)).toBeCloseTo(SURFACE_Y - BED_DEPTH);
    expect(shoreAt(0)).toBe(0);
    for (const drop of [0.05, 0.2, 0.3]) expect(bankHeight(-shoreAt(drop), 0)).toBeCloseTo(SURFACE_Y - drop);
  });
});
