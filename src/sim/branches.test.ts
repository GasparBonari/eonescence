import { describe, expect, it } from 'vitest';
import { forkBranch } from './branches';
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

  it('forks a challenge world into plain sandbox branches', () => {
    const source = createWorld('alpha', { challenge: true });
    const b = forkBranch(source, 'drought');
    expect(b.challenge).toBeNull();
    run(b, TICKS_PER_DAY);
    expect(b.weather).toBe('drought');
  });
});
