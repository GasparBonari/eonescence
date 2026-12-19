const WORDS = ['river', 'meadow', 'willow', 'ember', 'harvest', 'thistle', 'barley', 'heron', 'clover', 'hollow'];

/** A fresh, readable seed for "New world". UI only: the engine never draws its own randomness. */
export function randomSeed(): string {
  const word = WORDS[Math.floor(Math.random() * WORDS.length)] ?? 'river';
  return `${word}-${Math.floor(Math.random() * 9000 + 1000)}`;
}

export type { WorldMode } from '../worker/protocol';

/** Seed and mode from the URL (?seed=…&mode=challenge). */
export function worldFromUrl(defaultSeed: string): { seed: string; mode: 'sandbox' | 'challenge' } {
  const params = new URLSearchParams(window.location.search);
  return {
    seed: params.get('seed')?.trim() || defaultSeed,
    mode: params.get('mode') === 'challenge' ? 'challenge' : 'sandbox',
  };
}
