import { describe, expect, it } from 'vitest';
import { createRng, deriveRng, hashSeed, nextFloat, nextInt, nextUint32 } from './rng';

describe('seeded random streams', () => {
  it('repeats exactly for the same seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    const fromA = Array.from({ length: 100 }, () => nextUint32(a));
    const fromB = Array.from({ length: 100 }, () => nextUint32(b));
    expect(fromA).toEqual(fromB);
  });

  it('gives different streams for different names', () => {
    const agents = deriveRng('riverbend', 'agents');
    const weather = deriveRng('riverbend', 'weather');
    expect(nextUint32(agents)).not.toBe(nextUint32(weather));
  });

  it('resumes identically from a saved copy of its state', () => {
    const live = createRng(hashSeed('save-test'));
    for (let i = 0; i < 37; i++) nextUint32(live);
    const saved = structuredClone(live);
    const next = Array.from({ length: 20 }, () => nextUint32(live));
    expect(Array.from({ length: 20 }, () => nextUint32(saved))).toEqual(next);
  });

  it('stays within range', () => {
    const r = createRng(7);
    for (let i = 0; i < 10_000; i++) {
      const f = nextFloat(r);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      const n = nextInt(r, 5);
      expect(Number.isInteger(n) && n >= 0 && n < 5).toBe(true);
    }
  });
});
