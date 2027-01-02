import { describe, expect, it } from 'vitest';
import { generationsOf, type Generation } from '../sim';
import { createWorld } from '../sim/world';
import { changeText, movedText, tooFewText, verdictText } from './evolutionText';

const world = createWorld('riverbend');
const settlers = generationsOf(world.seed, world.villagers)[0]!;
const later = (number: number, more: number): Generation => ({
  ...settlers,
  number,
  chance: 0.05,
  traits: {
    ...settlers.traits,
    strength: settlers.traits.strength + more,
    coldResistance: settlers.expected.coldResistance,
  },
});

describe('traits over the generations, in words', () => {
  it('say "no more than chance" whenever that is so', () => {
    const few = later(4, 0.1);
    expect(verdictText(few, 'strength')).toBe('no more than chance');
    expect(movedText([settlers, few], few)).toBe(
      'So far, in generation 4, no trait has gone further than chance alone could have taken it.',
    );
  });

  it('name what went further, and which way', () => {
    const [up, down] = [later(4, 0.2), later(5, -0.2)];
    expect(verdictText(up, 'strength')).toBe('more than chance');
    expect(movedText([settlers, up, down], up)).toMatch(
      /^In generation 4, strength has gone up by more than chance, from \d\.\d\d× to \d\.\d\d×\. The others have gone no further/,
    );
    expect(movedText([settlers, up, down], down)).toMatch(/^So far, in generation 5, strength has gone down by more/);
    // A narrower family tree explains more, so what was clear once may not stay so. It isn't forgotten.
    const after = later(5, 0.1);
    expect(movedText([settlers, up, after], after)).toMatch(
      /no trait has gone further .* Before that, strength had \(the last time in generation 4\)\.$/,
    );
    expect(movedText([settlers, after], after)).not.toContain('Before that');
    expect(movedText([settlers, up], settlers)).toContain('These are the settlers');
  });

  it('say why there is nothing to see yet', () => {
    expect(tooFewText(0)).toContain('Nobody has been born here yet');
    expect(tooFewText(1)).toBe('One child has been born here. A generation is shown once 10 of it have been born.');
    expect(tooFewText(12)).toContain('12 children have been born here');
  });

  it('write changes with their sign', () => {
    expect([0.123, -0.05, 0.001, -0.001].map((x) => changeText(x))).toEqual(['+0.12', '−0.05', '0', '0']);
  });
});
