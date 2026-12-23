import { describe, expect, it } from 'vitest';
import { forkBranch, forkScenario } from './branches';
import { TICKS_PER_DAY } from './constants';
import { step } from './step';
import { createWorld } from './world';

function run(world: ReturnType<typeof createWorld>, ticks: number): void {
  for (let t = 0; t < ticks; t++) step(world);
}

describe('experiment branches', () => {
  it('gives identical results for identical branches', () => {
    const source = createWorld('alpha');
    run(source, 3 * TICKS_PER_DAY);
    const a = forkBranch(source, 'normal');
    const b = forkBranch(source, 'normal');
    run(a, 5 * TICKS_PER_DAY);
    run(b, 5 * TICKS_PER_DAY);
    expect(b).toEqual(a);
  });

  it('leaves one branch untouched by drought in the other, and leaves the source alone', () => {
    const source = createWorld('alpha');
    run(source, 3 * TICKS_PER_DAY);
    const before = structuredClone(source);
    const control = forkBranch(source, 'normal');
    const a = forkBranch(source, 'normal');
    const b = forkBranch(source, 'drought');
    for (let t = 0; t < 10 * TICKS_PER_DAY; t++) {
      step(a);
      step(b);
      step(control);
    }
    expect(a).toEqual(control);
    expect(b.weather).toBe('drought');
    expect(b).not.toEqual(a);
    expect(source).toEqual(before);
  });

  it('changes only one thing in branch B for each scenario', () => {
    const source = createWorld('alpha');
    run(source, 3 * TICKS_PER_DAY);
    const before = structuredClone(source);
    const learning = forkScenario(source, 'noLearning');
    expect(learning.a.policy).toBe('learning');
    expect({ ...learning.b, policy: 'learning' }).toEqual(learning.a);
    const neighbours = forkScenario(source, 'noNeighbours');
    expect(neighbours.a.socialLearning).toBe(true);
    expect({ ...neighbours.b, socialLearning: true, talk: true }).toEqual(neighbours.a);
    const dry = forkScenario(source, 'drought');
    expect([dry.a.weather, dry.b.weather]).toEqual(['normal', 'drought']);
    // B really behaves differently, and the source is left alone.
    run(learning.a, 5 * TICKS_PER_DAY);
    run(learning.b, 5 * TICKS_PER_DAY);
    const since = (w: typeof source) =>
      w.villagers.flatMap((v) => (v.learning.lastDecision && v.learning.lastDecision.tick >= source.tick ? [v] : []));
    expect(since(learning.b).length).toBeGreaterThan(10);
    expect(since(learning.b).every((v) => v.learning.lastDecision?.random)).toBe(true);
    expect(since(learning.a).some((v) => !v.learning.lastDecision?.random)).toBe(true);
    expect(learning.b).not.toEqual(learning.a);
    expect(source).toEqual(before);
  });

  it('forks a challenge world into plain sandbox branches', () => {
    const source = createWorld('alpha', { challenge: 'longDry' });
    const b = forkBranch(source, 'drought');
    expect(b.challenge).toBeNull();
    run(b, TICKS_PER_DAY);
    expect(b.weather).toBe('drought');
  });
});
