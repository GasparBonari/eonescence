import { describe, expect, it } from 'vitest';
import { AVERAGE } from '../sim';
import { isCharacter, withNewTraits } from './characters';

const saved = {
  name: 'Ottilie',
  traits: { curiosity: 1.3, stamina: 0.7, sociability: 1, restfulness: 1.5 },
  looks: { clothing: 2, hair: 1 },
  savedAt: 1,
};

describe('saved villagers', () => {
  it('keeps villagers saved before some of the traits existed, at the norm', () => {
    expect(isCharacter(saved)).toBe(false);
    const upgraded = withNewTraits(saved);
    expect(isCharacter(upgraded)).toBe(true);
    expect(upgraded).toEqual({ ...saved, traits: { ...AVERAGE, ...saved.traits } });
  });

  it('keeps chosen values, and still refuses what is not a villager', () => {
    const chosen = { ...saved, traits: { ...AVERAGE, ...saved.traits, strength: 1.4, longevity: 0.6 } };
    expect(withNewTraits(chosen)).toEqual(chosen);
    for (const bad of [null, 'x', { name: 'x' }, { ...saved, traits: { strength: 9 } }])
      expect(isCharacter(withNewTraits(bad))).toBe(false);
  });
});
