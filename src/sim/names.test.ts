import { describe, expect, it } from 'vitest';
import { VILLAGER_COUNT, VILLAGER_NAME_MAX_LENGTH } from './constants';
import { freshName, VILLAGER_NAMES } from './names';
import { deriveRng } from './rng';
import { createWorld } from './world';

const lower = (names: readonly string[]) => names.map((name) => name.toLowerCase());

describe('names', () => {
  it('has hundreds, all different, and short enough to be the second or the eighteenth of a name', () => {
    expect(VILLAGER_NAMES.length).toBeGreaterThanOrEqual(400);
    expect(new Set(lower(VILLAGER_NAMES)).size).toBe(VILLAGER_NAMES.length);
    for (const name of VILLAGER_NAMES)
      expect(`${name} XVIII`.length, name).toBeLessThanOrEqual(VILLAGER_NAME_MAX_LENGTH);
  });

  it('leaves the settlers of every world their names', () => {
    const names = createWorld('riverbend').villagers.map((v) => v.name);
    expect(names).toEqual(VILLAGER_NAMES.slice(0, VILLAGER_COUNT));
    expect([names[0], names[49]]).toEqual(['Mira', 'Wilda']);
  });

  it('gives two thousand people a name each, the same ones for the same seed', () => {
    const give = () => {
      const rng = deriveRng('riverbend', 'test');
      const names = ['mira', 'Ottilie'];
      while (names.length < 2000) names.push(freshName(names, rng));
      return names;
    };
    const names = give();
    expect(new Set(lower(names)).size).toBe(names.length);
    // Every name is given once before any comes round again.
    const firstSecond = names.findIndex((name) => name.endsWith(' II'));
    expect(firstSecond).toBe(VILLAGER_NAMES.length + 1);
    expect(names).toContain('Mira II');
    expect(names).not.toContain('Mira');
    expect(names.some((name) => name.endsWith(' IV'))).toBe(true);
    expect(give()).toEqual(names);
  });
});
